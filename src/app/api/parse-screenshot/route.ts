import { NextRequest, NextResponse } from "next/server";
import { getPlatformAdapters } from "@/adapters";
import { matchLiveListings } from "@/lib/liveMatcher";
import { PLATFORM_ORDER, resolveLocation } from "@/lib/platforms";
import type {
  CompareResponse,
  ExtractedCartItem,
  PlatformId,
  PlatformStatus,
  RawLiveListing,
  SortOption,
} from "@/types/commerce";

const VALID_PLATFORMS = new Set<PlatformId>(["blinkit", "zepto", "instamart"]);
const VALID_SORTS = new Set<SortOption>([
  "relevance",
  "lowest-price",
  "highest-savings",
  "fastest-eta",
  "best-unit-price",
]);

export const maxDuration = 60;

// Fallback list if model discovery fails; dynamically discovered models take priority
const FALLBACK_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-2.5-flash",
];

let cachedDiscoveredModels: { models: string[]; expiresAt: number } | null =
  null;
let lastWorkingModel: string | null = null;

function extractGeminiVersion(modelName: string): number {
  const match = modelName.match(/gemini-(\d+(?:\.\d+)?)/i);
  return match ? parseFloat(match[1]) : 0;
}

/**
 * Queries the Gemini API for active Flash models available to this API key,
 * sorted strictly by newest Gemini version first (e.g., 3.8 -> 3.5 -> 3.0 -> 2.5).
 */
async function resolveCandidateModels(apiKey: string): Promise<string[]> {
  if (cachedDiscoveredModels && Date.now() < cachedDiscoveredModels.expiresAt) {
    return lastWorkingModel
      ? Array.from(new Set([lastWorkingModel, ...cachedDiscoveredModels.models]))
      : cachedDiscoveredModels.models;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (res.ok) {
      const json = (await res.json()) as {
        models?: Array<{
          name?: string;
          supportedGenerationMethods?: string[];
        }>;
      };

      const discovered = (json.models ?? [])
        .filter((m) => {
          const name = (m.name ?? "").toLowerCase();
          const methods = m.supportedGenerationMethods ?? [];
          return (
            methods.includes("generateContent") &&
            name.includes("gemini") &&
            name.includes("flash") &&
            !name.includes("tts") &&
            !name.includes("audio") &&
            !name.includes("image") &&
            !name.includes("live") &&
            !name.includes("embedding") &&
            !name.includes("1.5") &&
            !name.includes("2.0") &&
            !name.includes("2.5-flash-lite")
          );
        })
        .map((m) => (m.name ?? "").replace(/^models\//, ""))
        .filter(Boolean);

      if (discovered.length > 0) {
        // Prefer newest Gemini version AND flash-lite first (fastest ~1.5s vision OCR on Vercel Hobby)
        discovered.sort((a, b) => {
          const verDiff = extractGeminiVersion(b) - extractGeminiVersion(a);
          if (Math.abs(verDiff) > 0.001) return verDiff;
          const aLite = a.includes("lite") ? 0 : 1;
          const bLite = b.includes("lite") ? 0 : 1;
          if (aLite !== bLite) return aLite - bLite;
          const aPreview = a.includes("preview") || a.includes("exp") ? 1 : 0;
          const bPreview = b.includes("preview") || b.includes("exp") ? 1 : 0;
          if (aPreview !== bPreview) return aPreview - bPreview;
          return b.localeCompare(a);
        });

        const unique = Array.from(
          new Set([...discovered.slice(0, 6), ...FALLBACK_GEMINI_MODELS])
        );
        cachedDiscoveredModels = {
          models: unique,
          expiresAt: Date.now() + 10 * 60 * 1000,
        };
        return lastWorkingModel
          ? Array.from(new Set([lastWorkingModel, ...unique]))
          : unique;
      }
    }
  } catch {
    // fall through to static fallback list
  }

  return lastWorkingModel
    ? Array.from(new Set([lastWorkingModel, ...FALLBACK_GEMINI_MODELS]))
    : FALLBACK_GEMINI_MODELS;
}

interface UploadedScreenshot {
  dataUrl: string;
  platformHint?: PlatformId | "auto";
}

interface ParseScreenshotBody {
  images?: UploadedScreenshot[];
  query?: string;
  pincode?: string;
  sort?: SortOption;
  inStockOnly?: boolean;
}

interface GeminiExtractedItem {
  platform?: string;
  rawTitle?: string;
  searchQuery?: string;
  packText?: string;
  quantity?: number;
  sellingPrice?: number;
  mrp?: number;
  inStock?: boolean;
  etaMinutes?: number;
}

interface GeminiExtractionPayload {
  detectedPlatform?: string;
  items?: GeminiExtractedItem[];
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function normalizePlatform(value?: string): PlatformId | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  if (lower.includes("blinkit")) return "blinkit";
  if (lower.includes("zepto")) return "zepto";
  if (lower.includes("instamart") || lower.includes("swiggy")) return "instamart";
  return null;
}

async function extractFromImageWithGemini(
  image: { mimeType: string; data: string },
  platformHint: PlatformId | "auto",
  apiKey: string
): Promise<{
  platform: PlatformId | null;
  listings: RawLiveListing[];
  error?: string;
}> {
  const hintInstruction =
    platformHint && platformHint !== "auto"
      ? `The user indicated this screenshot is from "${platformHint}". Use "${platformHint}" as the platform.`
      : `Detect which Indian quick-commerce app this screenshot is from ("blinkit", "zepto", or "instamart") using visual branding, colors, layout, or UI clues (Blinkit = yellow/green ADD buttons, Zepto = purple/pink/violet branding, Swiggy Instamart = orange/blue Instamart branding).`;

  const prompt = [
    "You are a precision grocery & quick-commerce cart/product extractor.",
    hintInstruction,
    "Extract EVERY visible paid product card or cart line item shown in this screenshot (skip ₹0 freebies/samples, coupon banners, and delivery-fee rows).",
    "Rules:",
    "- rawTitle: exact full product name (include brand and variant like 'Slim Skimmed', 'Toned', 'Full Cream', 'Zero Sugar', 'Robusta', etc.).",
    "- searchQuery: clean concise 2-5 word search query to find this exact item on Blinkit or Zepto (e.g., 'Coca Cola Zero 300ml', 'Robusta Banana', 'Bangalore Blue Grapes', 'Amul Taaza Milk 1L'). Strip marketing pipe symbols and truncated '...' fragments.",
    "- packText: exact pack weight/volume/count shown (e.g., '500 ml', '1 L', '200 g', '4 pcs', '300 ml').",
    "- quantity: integer quantity in the cart stepper (e.g., 1, 2, 3); default 1 if not shown.",
    "- sellingPrice: numeric selling price in Indian Rupees for the line item (e.g., 42). NEVER use 'SAVE ₹5' or '₹10 OFF' discount amounts or unit prices like '₹8.40/100ml' as the sellingPrice.",
    "- mrp: numeric struck-through MRP if shown (otherwise same as sellingPrice).",
    "- inStock: false if marked 'Out of Stock', 'Sold Out', 'Notify Me', or 'Currently Unavailable'; otherwise true.",
    "- etaMinutes: delivery time in minutes if shown on the card or header (integer), otherwise omit.",
    "- Return ONLY valid JSON matching the schema: { \"detectedPlatform\": \"blinkit\" | \"zepto\" | \"instamart\", \"items\": [ { \"rawTitle\": string, \"searchQuery\": string, \"packText\": string, \"quantity\": number, \"sellingPrice\": number, \"mrp\": number, \"inStock\": boolean, \"etaMinutes\"?: number } ] }.",
  ].join("\n");

  let lastError = "Gemini API request failed";
  const candidateModels = await resolveCandidateModels(apiKey);

  for (const model of candidateModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const callModel = async (disableThinking: boolean) => {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        maxOutputTokens: 1200,
        responseMimeType: "application/json",
      };
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      return fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: image.mimeType,
                    data: image.data,
                  },
                },
              ],
            },
          ],
          generationConfig,
        }),
      });
    };

    let res: Response;
    try {
      // Disable thinking tokens first for ultra-fast (~1.5s) OCR extraction
      res = await callModel(true);
      if (res.status === 400) {
        // Some models reject thinkingConfig; retry cleanly without it
        res = await callModel(false);
      }
    } catch (err) {
      lastError =
        err instanceof Error
          ? `Gemini (${model}) timed out: ${err.message}`
          : `Gemini (${model}) request failed`;
      continue;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      lastError = `Gemini (${model}) returned ${res.status}: ${errText.slice(0, 180)}`;
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      return { platform: null, listings: [], error: lastError };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    // Remember this working model so subsequent screenshots succeed on attempt #1
    lastWorkingModel = model;

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) {
      return {
        platform: platformHint === "auto" ? null : platformHint,
        listings: [],
        error: "No product text could be extracted from this screenshot.",
      };
    }

    try {
      const cleanedJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      const parsed = JSON.parse(cleanedJson) as GeminiExtractionPayload;

      const resolvedPlatform =
        platformHint !== "auto"
          ? platformHint
          : normalizePlatform(parsed.detectedPlatform);

      const items = Array.isArray(parsed.items) ? parsed.items : [];
      const listings: RawLiveListing[] = [];

      for (const item of items) {
        const itemPlatform =
          resolvedPlatform ?? normalizePlatform(item.platform) ?? "blinkit";
        if (
          typeof item.rawTitle !== "string" ||
          item.rawTitle.trim().length < 2 ||
          typeof item.sellingPrice !== "number" ||
          !Number.isFinite(item.sellingPrice) ||
          item.sellingPrice <= 0
        ) {
          continue;
        }

        const qty =
          typeof item.quantity === "number" &&
          Number.isFinite(item.quantity) &&
          item.quantity >= 1
            ? Math.min(20, Math.round(item.quantity))
            : 1;

        const cleanTitle = item.rawTitle.trim();
        const cleanQuery =
          typeof item.searchQuery === "string" && item.searchQuery.trim().length >= 2
            ? item.searchQuery.trim()
            : cleanTitle.split("|")[0].trim().slice(0, 45);

        listings.push({
          platform: itemPlatform,
          rawTitle: cleanTitle,
          searchQuery: cleanQuery,
          packText: typeof item.packText === "string" ? item.packText.trim() : "",
          quantity: qty,
          sellingPrice: item.sellingPrice,
          mrp:
            typeof item.mrp === "number" && item.mrp >= item.sellingPrice
              ? item.mrp
              : item.sellingPrice,
          inStock: item.inStock !== false,
          etaMinutes:
            typeof item.etaMinutes === "number" &&
            item.etaMinutes >= 3 &&
            item.etaMinutes <= 120
              ? Math.round(item.etaMinutes)
              : undefined,
        });
      }

      return {
        platform: resolvedPlatform,
        listings,
      };
    } catch {
      return {
        platform: platformHint === "auto" ? null : platformHint,
        listings: [],
        error: "Could not parse structured prices from screenshot response.",
      };
    }
  }

  return { platform: null, listings: [], error: lastError };
}

export async function GET() {
  return NextResponse.json({
    serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}

export async function POST(request: NextRequest) {
  try {
    const headerKey = request.headers.get("x-gemini-api-key")?.trim();
    const apiKey = process.env.GEMINI_API_KEY?.trim() || headerKey || "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing Gemini API key. Add GEMINI_API_KEY in .env.local (or Vercel Environment Variables), or paste your free Google AI Studio key in the Screenshot panel.",
        },
        { status: 400 }
      );
    }

    const body = (await request.json()) as ParseScreenshotBody;
    const images = Array.isArray(body.images) ? body.images.slice(0, 6) : [];

    if (images.length === 0) {
      return NextResponse.json(
        { error: "Please upload at least one screenshot to compare." },
        { status: 400 }
      );
    }

    const query = typeof body.query === "string" ? body.query.trim() : "";
    const location = resolveLocation(
      typeof body.pincode === "string" ? body.pincode : "560034"
    );
    const sort: SortOption =
      body.sort && VALID_SORTS.has(body.sort) ? body.sort : "relevance";
    const inStockOnly = Boolean(body.inStockOnly);

    const startAll = Date.now();
    const results = await Promise.all(
      images.map(async (img) => {
        const parsed = parseDataUrl(img.dataUrl || "");
        if (!parsed) {
          return {
            platform: null as PlatformId | null,
            listings: [] as RawLiveListing[],
            error: "Invalid image format (expected PNG/JPEG/WebP screenshot).",
          };
        }
        const hint: PlatformId | "auto" =
          img.platformHint &&
          (img.platformHint === "auto" || VALID_PLATFORMS.has(img.platformHint))
            ? img.platformHint
            : "auto";
        return extractFromImageWithGemini(parsed, hint, apiKey);
      })
    );
    const totalLatencyMs = Date.now() - startAll;

    const allRawListings = results.flatMap((r) => r.listings);
    const errors = results
      .map((r) => r.error)
      .filter((e): e is string => Boolean(e));

    if (allRawListings.length === 0 && errors.length > 0) {
      return NextResponse.json({ error: errors[0] }, { status: 422 });
    }

    const products = matchLiveListings(allRawListings, sort, inStockOnly, query);
    const adapters = getPlatformAdapters(PLATFORM_ORDER);

    const platformStatuses: PlatformStatus[] = adapters.map((adapter) => {
      const count = allRawListings.filter(
        (l) => l.platform === adapter.platform
      ).length;
      return {
        platform: adapter.platform,
        status: count > 0 ? "ok" : "needs-action",
        latencyMs: count > 0 ? totalLatencyMs : 0,
        resultCount: count,
        feePolicy: adapter.getFeePolicy(location),
        errorMessage:
          count === 0
            ? `No screenshot uploaded for ${adapter.platform} yet.`
            : undefined,
      };
    });

    const response: CompareResponse = {
      query,
      location: {
        pincode: location.pincode,
        area: location.area,
        city: location.city,
        lat: location.lat,
        lng: location.lng,
      },
      products,
      platformStatuses,
      fetchedAt: new Date().toISOString(),
      totalMatches: products.length,
      sourceMode: "screenshot",
    };

    const detectedPlatforms = Array.from(
      new Set(allRawListings.map((l) => l.platform))
    );
    const detectedSourcePlatform: PlatformId | null =
      detectedPlatforms.length === 1 ? detectedPlatforms[0] : null;

    const extractedItems: ExtractedCartItem[] = allRawListings.map((l) => ({
      rawTitle: l.rawTitle,
      searchQuery: l.searchQuery || l.rawTitle.slice(0, 45),
      packText: l.packText || "",
      quantity: l.quantity ?? 1,
      sellingPrice: l.sellingPrice,
      mrp: l.mrp ?? l.sellingPrice,
      inStock: l.inStock !== false,
      etaMinutes: l.etaMinutes,
    }));

    return NextResponse.json({
      ...response,
      rawListings: allRawListings,
      extractedItems,
      detectedSourcePlatform,
      warnings: errors,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to parse screenshots";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
