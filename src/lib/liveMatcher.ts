import { buildPlatformSearchUrl } from "./platforms";
import { computeStandardUnitPrice, formatPackLabel } from "./units";
import type {
  ComparedProduct,
  PlatformId,
  PlatformListing,
  QuantityUnit,
  RawLiveListing,
  SortOption,
} from "../types/commerce";

export interface ParsedPack {
  quantityValue: number;
  quantityUnit: QuantityUnit;
  baseAmount: number;
  baseType: "weight" | "volume" | "count";
  packLabel: string;
}

const STOP_WORDS = new Set([
  "fresh",
  "pack",
  "pouch",
  "bottle",
  "jar",
  "carton",
  "tetra",
  "box",
  "bag",
  "tin",
  "can",
  "sachet",
  "tub",
  "tray",
  "homogenised",
  "homogenized",
  "pasteurised",
  "pasteurized",
  "vacuum",
  "evaporated",
  "natural",
  "pure",
  "original",
  "classic",
  "premium",
  "super",
  "best",
  "quality",
  "grade",
  "soft",
  "drink",
  "pet",
  "glass",
  "plastic",
  "refill",
  "combo",
  "value",
  "offer",
  "with",
  "and",
  "for",
  "the",
  "from",
  "of",
  "in",
  "by",
  "a",
  "an",
  "100",
]);

const KNOWN_MULTI_BRANDS = [
  "milky mist",
  "tata sampann",
  "brooke bond",
  "red label",
  "surf excel",
  "country delight",
  "mother dairy",
  "good day",
  "coca cola",
  "haldiram's",
  "india gate",
  "paper boat",
  "real aktiv",
  "dabur honey",
  "kissan",
];

/**
 * Extracts normalized weight/volume/count from messy Indian quick-commerce titles or pack strings.
 * Handles: "1 L", "1000 ml", "500 g", "2 x 500 g", "1.5 kg", "Pack of 12", "6 pcs", "1 dozen".
 */
export function parsePackQuantity(text: string): ParsedPack {
  const cleaned = text.toLowerCase().replace(/,/g, " ");

  // 1. Multi-pack pattern: "2 x 500 g", "4 x 70g"
  const multiMatch = cleaned.match(
    /(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|g|gm|gms|gram|grams|ml|l|ltr|ltrs|litre|litres|liter|liters|pc|pcs|piece|pieces|unit|units)\b/
  );
  if (multiMatch) {
    const multiplier = parseInt(multiMatch[1], 10);
    const perUnit = parseFloat(multiMatch[2]);
    const unit = normalizeUnitToken(multiMatch[3]);
    return buildParsedPack(round2(multiplier * perUnit), unit);
  }

  // 2. Standard single quantity: "1 L", "1000ml", "500 gm", "5 kg", "12 pcs"
  const singleMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|g|gm|gms|gram|grams|ml|l|ltr|ltrs|litre|litres|liter|liters|pc|pcs|piece|pieces|unit|units|egg|eggs|slice|slices)\b/
  );
  if (singleMatch) {
    const value = parseFloat(singleMatch[1]);
    const unit = normalizeUnitToken(singleMatch[2]);
    return buildParsedPack(value, unit);
  }

  // 3. "Pack of 6" / "Set of 4"
  const packOfMatch = cleaned.match(/(?:pack|set|box)\s+of\s+(\d+)\b/);
  if (packOfMatch) {
    return buildParsedPack(parseInt(packOfMatch[1], 10), "pcs");
  }

  // 4. "1 dozen" / "half dozen"
  if (/\bhalf\s+dozen\b/.test(cleaned)) {
    return buildParsedPack(6, "pcs");
  }
  const dozenMatch = cleaned.match(/(\d+)\s*dozen\b/);
  if (dozenMatch) {
    return buildParsedPack(parseInt(dozenMatch[1], 10) * 12, "pcs");
  }

  return buildParsedPack(1, "pcs");
}

function normalizeUnitToken(token: string): QuantityUnit {
  if (token === "kg" || token === "kgs" || token === "kilo") return "kg";
  if (
    token === "g" ||
    token === "gm" ||
    token === "gms" ||
    token === "gram" ||
    token === "grams"
  ) {
    return "g";
  }
  if (token === "ml") return "ml";
  if (
    token === "l" ||
    token === "ltr" ||
    token === "ltrs" ||
    token === "litre" ||
    token === "litres" ||
    token === "liter" ||
    token === "liters"
  ) {
    return "l";
  }
  return "pcs";
}

function buildParsedPack(value: number, unit: QuantityUnit): ParsedPack {
  const safeVal = Number.isFinite(value) && value > 0 ? value : 1;
  switch (unit) {
    case "kg":
      return {
        quantityValue: safeVal,
        quantityUnit: "kg",
        baseAmount: safeVal * 1000,
        baseType: "weight",
        packLabel: formatPackLabel(safeVal, "kg"),
      };
    case "g":
      return {
        quantityValue: safeVal,
        quantityUnit: "g",
        baseAmount: safeVal,
        baseType: "weight",
        packLabel: formatPackLabel(safeVal, "g"),
      };
    case "l":
      return {
        quantityValue: safeVal,
        quantityUnit: "l",
        baseAmount: safeVal * 1000,
        baseType: "volume",
        packLabel: formatPackLabel(safeVal, "l"),
      };
    case "ml":
      return {
        quantityValue: safeVal,
        quantityUnit: "ml",
        baseAmount: safeVal,
        baseType: "volume",
        packLabel: formatPackLabel(safeVal, "ml"),
      };
    case "pcs":
    default:
      return {
        quantityValue: safeVal,
        quantityUnit: "pcs",
        baseAmount: safeVal,
        baseType: "count",
        packLabel: formatPackLabel(safeVal, "pcs"),
      };
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function extractBrand(rawTitle: string): string {
  const lower = rawTitle.toLowerCase();
  for (const brand of KNOWN_MULTI_BRANDS) {
    if (lower.startsWith(brand)) {
      return rawTitle.slice(0, brand.length).trim();
    }
  }
  const firstWord = rawTitle.trim().split(/[\s,-]+/)[0] ?? "Grocery";
  return firstWord.length > 1 ? firstWord : "Grocery";
}

function inferEmoji(text: string): string {
  const lower = text.toLowerCase();
  if (/\bmilk\b|\bcurd\b|\bdahi\b|\byogurt\b/.test(lower)) return "🥛";
  if (/\bbutter\b|\bghee\b/.test(lower)) return "🧈";
  if (/\bpaneer\b|\bcheese\b/.test(lower)) return "🧀";
  if (/\begg/.test(lower)) return "🥚";
  if (/\batta\b|\bflour\b|\bwheat\b|\bbread\b/.test(lower)) return "🌾";
  if (/\brice\b|\bbasmati\b/.test(lower)) return "🍚";
  if (/\boil\b/.test(lower)) return "🌻";
  if (/\bdal\b|\blentil/.test(lower)) return "🫘";
  if (/\bcoke\b|\bcola\b|\bpepsi\b|\bjuice\b|\bsoda\b|\bsprite\b/.test(lower)) return "🥤";
  if (/\bcoffee\b|\bnescafe\b|\bbru\b/.test(lower)) return "☕";
  if (/\btea\b|\bchai\b/.test(lower)) return "🫖";
  if (/\bnoodle|\bmaggi\b|\bpasta\b/.test(lower)) return "🍜";
  if (/\bchips\b|\blays\b|\bsnack|\bbiscuit|\bcookie/.test(lower)) return "🍪";
  if (/\bsalt\b|\bsugar\b|\bspice|\bmasala\b/.test(lower)) return "🧂";
  if (/\bonion\b|\bpyaz\b/.test(lower)) return "🧅";
  if (/\btomato\b|\btamatar\b/.test(lower)) return "🍅";
  if (/\bpotato\b|\baloo\b/.test(lower)) return "🥔";
  if (/\bbanana\b|\bapple\b|\bmango\b|\bgrapes?\b|\bavocado\b|\bdragon\b|\bfruit/.test(lower)) return "🍎";
  if (/\bdetergent\b|\bsurf\b|\bsoap\b|\bdishwash\b|\bvim\b/.test(lower)) return "🧺";
  return "🛒";
}

/**
 * Strips pack sizes, punctuation, and noise words to get core matching tokens.
 */
export function tokenizeTitle(rawTitle: string): string[] {
  const withoutSizes = rawTitle
    .toLowerCase()
    .replace(
      /\b\d+\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|gram|grams|ml|l|ltr|litre|litres|liter|liters|pc|pcs|piece|pieces)\b/g,
      " "
    )
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|gram|grams|ml|l|ltr|litre|litres|liter|liters|pc|pcs|piece|pieces)\b/g,
      " "
    )
    .replace(/(?:pack|set|box)\s+of\s+\d+\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ");

  const tokens = withoutSizes
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOP_WORDS.has(tok));

  return Array.from(new Set(tokens));
}

function tokenSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  let overlap = 0;
  for (const tok of a) {
    if (setB.has(tok)) overlap++;
  }
  // Blend Jaccard and Dice so partial descriptor differences still match well
  const jaccard = overlap / (a.length + b.length - overlap);
  const dice = (2 * overlap) / (a.length + b.length);
  return 0.45 * jaccard + 0.55 * dice;
}

const VARIANT_CONFLICT_GROUPS: string[][] = [
  // Dairy fat / milk variants — mutually exclusive!
  [
    "skimmed",
    "slim",
    "toned",
    "double",
    "full",
    "gold",
    "taaza",
    "shubham",
    "samruddhi",
    "special",
    "buffalo",
    "cow",
    "a2",
    "lactose",
    "badam",
    "chocolate",
    "strawberry",
    "vanilla",
    "buttermilk",
    "curd",
    "dahi",
  ],
  // Salted vs unsalted / garlic / herb
  ["salted", "unsalted", "garlic", "herb"],
  // Cooking oil bases
  ["sunflower", "mustard", "groundnut", "olive", "soyabean", "soya", "sesame", "gingelly", "coconut", "canola", "ricebran"],
  // Dal / lentil types
  ["toor", "arhar", "moong", "masoor", "urad", "chana", "rajma", "kabuli"],
  // Atta / flour variants
  ["multigrain", "chakki", "select", "sharbat", "sharbati", "besan", "maida", "sooji", "rava", "ragi", "jowar", "bajra"],
  // Egg / bread / rice color or variety
  ["brown", "white", "country", "kadaknath", "quail", "basmati", "sona", "kolam", "ponni", "idli"],
  // Sugar / diet variants
  ["zero", "diet", "unsweetened", "sweetened", "sugarfree"],
];

// Synonyms within the same product variant (e.g., "slim" and "skimmed" often appear together)
const EQUIVALENT_VARIANT_MAP: Record<string, string> = {
  slim: "skimmed",
  skim: "skimmed",
  arhar: "toor",
  soya: "soyabean",
  rava: "sooji",
};

function normalizeVariantToken(tok: string): string {
  return EQUIVALENT_VARIANT_MAP[tok] ?? tok;
}

/**
 * Returns true if two listings represent mutually exclusive product variants
 * (e.g., "Nandini Goodlife Toned Milk" vs "Nandini Goodlife Slim Skimmed Milk").
 */
export function hasVariantConflict(tokensA: string[], tokensB: string[]): boolean {
  const normA = new Set(tokensA.map(normalizeVariantToken));
  const normB = new Set(tokensB.map(normalizeVariantToken));

  for (const group of VARIANT_CONFLICT_GROUPS) {
    const inA = new Set<string>();
    const inB = new Set<string>();

    for (const rawTerm of group) {
      const term = normalizeVariantToken(rawTerm);
      if (normA.has(term)) inA.add(term);
      if (normB.has(term)) inB.add(term);
    }

    // If either product specifies variant tags from this group, they must share at least one
    // AND must not introduce conflicting distinct tags (e.g., A has "toned", B has "skimmed").
    if (inA.size > 0 && inB.size > 0) {
      const sameSet =
        inA.size === inB.size && [...inA].every((t) => inB.has(t));
      if (!sameSet) return true;
    } else if (inA.size > 0 || inB.size > 0) {
      // One explicitly specifies a specialty variant (e.g., "skimmed" or "multigrain") and the other doesn't
      const present = inA.size > 0 ? inA : inB;
      if (
        present.has("skimmed") ||
        present.has("gold") ||
        present.has("double") ||
        present.has("buffalo") ||
        present.has("a2") ||
        present.has("lactose") ||
        present.has("unsalted") ||
        present.has("multigrain") ||
        present.has("zero") ||
        present.has("diet") ||
        present.has("brown")
      ) {
        return true;
      }
    }
  }

  return false;
}

function arePacksCompatible(a: ParsedPack, b: ParsedPack): boolean {
  if (a.baseType !== b.baseType) {
    // Allow matching when one side fell back to default 1 pc (missing size label)
    return (
      (a.baseType === "count" && a.baseAmount === 1) ||
      (b.baseType === "count" && b.baseAmount === 1)
    );
  }
  const max = Math.max(a.baseAmount, b.baseAmount);
  const min = Math.min(a.baseAmount, b.baseAmount);
  if (max === 0) return true;
  return min / max >= 0.85;
}

function makeSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

interface NormalizedCandidate {
  raw: RawLiveListing;
  pack: ParsedPack;
  tokens: string[];
  brand: string;
  listing: PlatformListing;
}

interface MatchCluster {
  canonicalId: string;
  representative: NormalizedCandidate;
  members: Map<PlatformId, NormalizedCandidate>;
}

function computeQueryRelevance(product: ComparedProduct, query: string): number {
  const trimmed = query.trim();
  if (!trimmed) return 0;

  const queryTokens = tokenizeTitle(trimmed);
  const queryPack = parsePackQuantity(trimmed);
  const hasExplicitQueryPack =
    queryPack.baseType !== "count" || /\b\d+\s*(?:pc|pcs|piece|pieces|pack|dozen)\b/i.test(trimmed);

  // Combine canonical name + all platform raw titles for matching
  const allTitles = [
    product.name,
    ...Object.values(product.listings)
      .filter((l): l is PlatformListing => Boolean(l))
      .map((l) => l.rawTitle),
  ].join(" ");
  const productTokens = new Set(tokenizeTitle(allTitles));
  const lowerTitle = allTitles.toLowerCase();

  let matchedTokens = 0;
  for (const tok of queryTokens) {
    if (productTokens.has(tok) || lowerTitle.includes(tok)) {
      matchedTokens++;
    }
  }

  const tokenCoverage =
    queryTokens.length > 0 ? matchedTokens / queryTokens.length : 0;

  // Check if pack size requested in query (e.g. "500ml") matches this product's pack
  let packBonus = 0;
  if (hasExplicitQueryPack) {
    const productPack = parsePackQuantity(product.packLabel);
    if (
      productPack.baseType === queryPack.baseType &&
      productPack.baseAmount === queryPack.baseAmount
    ) {
      packBonus = 0.35;
    } else if (productPack.baseType === queryPack.baseType) {
      packBonus = -0.1; // slightly penalize wrong size (e.g. 1L when user asked 500ml)
    }
  }

  const platformCount = Object.keys(product.listings).length;
  const multiAppBonus = platformCount >= 2 ? 0.15 * (platformCount - 1) : 0;

  return tokenCoverage + packBonus + multiAppBonus;
}

/**
 * Normalizes and fuzzily groups live raw listings from Blinkit, Zepto, and Swiggy Instamart
 * into unified ComparedProduct objects.
 */
export function matchLiveListings(
  rawListings: RawLiveListing[],
  sort: SortOption = "relevance",
  inStockOnly = false,
  query = ""
): ComparedProduct[] {
  const candidates: NormalizedCandidate[] = rawListings
    .filter(
      (item) =>
        item &&
        typeof item.rawTitle === "string" &&
        item.rawTitle.trim().length > 1 &&
        typeof item.sellingPrice === "number" &&
        Number.isFinite(item.sellingPrice) &&
        item.sellingPrice > 0
    )
    .map((raw, index) => {
      const title = raw.rawTitle.trim();
      const combinedPackSource = `${raw.packText ?? ""} ${title}`;
      const pack = parsePackQuantity(combinedPackSource);
      const brand = extractBrand(title);
      const sellingPrice = Math.round(raw.sellingPrice);
      const mrp =
        raw.mrp && raw.mrp >= sellingPrice ? Math.round(raw.mrp) : sellingPrice;
      const discountPercent =
        mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0;

      const { pricePerStandardUnit, standardUnitLabel } =
        computeStandardUnitPrice(
          sellingPrice,
          pack.quantityValue,
          pack.quantityUnit
        );

      const inStock = raw.inStock !== false;
      const etaMinutes =
        raw.etaMinutes && raw.etaMinutes > 0
          ? Math.round(raw.etaMinutes)
          : raw.platform === "zepto"
            ? 10
            : raw.platform === "blinkit"
              ? 12
              : 15;

      const emoji = inferEmoji(title);
      const tokens = tokenizeTitle(title);

      const listing: PlatformListing = {
        platform: raw.platform,
        platformProductId: `${raw.platform}_live_${index}_${makeSlug(title).slice(0, 24)}`,
        canonicalId: "", // assigned after clustering
        rawTitle: title,
        brand,
        category: "Live Results",
        emoji,
        packLabel: pack.packLabel,
        quantityValue: pack.quantityValue,
        quantityUnit: pack.quantityUnit,
        mrp,
        sellingPrice,
        discountPercent,
        pricePerStandardUnit,
        standardUnitLabel,
        inStock,
        etaMinutes,
        deepLink:
          raw.deepLink && raw.deepLink.startsWith("http")
            ? raw.deepLink
            : buildPlatformSearchUrl(raw.platform, title),
      };

      return { raw, pack, tokens, brand, listing };
    });

  // Greedy cross-platform clustering
  const clusters: MatchCluster[] = [];

  for (const candidate of candidates) {
    let bestCluster: MatchCluster | null = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      // Never merge two items from the same platform into one cluster
      if (cluster.members.has(candidate.raw.platform)) continue;

      // Compare against all members in the cluster and take strongest match
      for (const member of cluster.members.values()) {
        if (!arePacksCompatible(candidate.pack, member.pack)) continue;
        if (hasVariantConflict(candidate.tokens, member.tokens)) continue;

        let score = tokenSimilarity(candidate.tokens, member.tokens);
        const sameBrand =
          candidate.brand.toLowerCase() === member.brand.toLowerCase();
        const exactPack =
          candidate.pack.baseType === member.pack.baseType &&
          candidate.pack.baseAmount === member.pack.baseAmount;

        if (sameBrand) score += 0.1;
        if (exactPack && candidate.pack.baseType !== "count") score += 0.06;

        if (score >= 0.62 && score > bestScore) {
          bestScore = score;
          bestCluster = cluster;
        }
      }
    }

    if (bestCluster) {
      bestCluster.members.set(candidate.raw.platform, candidate);
    } else {
      const id = `live-${makeSlug(candidate.listing.rawTitle)}-${candidate.pack.baseAmount}${candidate.pack.baseType[0]}-${clusters.length + 1}`;
      clusters.push({
        canonicalId: id,
        representative: candidate,
        members: new Map([[candidate.raw.platform, candidate]]),
      });
    }
  }

  const products: ComparedProduct[] = [];

  for (const cluster of clusters) {
    const listings: Partial<Record<PlatformId, PlatformListing>> = {};
    const allMembers: PlatformListing[] = [];

    for (const [platform, member] of cluster.members.entries()) {
      const finalized: PlatformListing = {
        ...member.listing,
        canonicalId: cluster.canonicalId,
      };
      listings[platform] = finalized;
      allMembers.push(finalized);
    }

    const inStockListings = allMembers.filter((item) => item.inStock);
    if (inStockOnly && inStockListings.length === 0) continue;

    const sortedByPrice = [...inStockListings].sort(
      (a, b) => a.sellingPrice - b.sellingPrice || a.etaMinutes - b.etaMinutes
    );
    const sortedByEta = [...inStockListings].sort(
      (a, b) => a.etaMinutes - b.etaMinutes || a.sellingPrice - b.sellingPrice
    );
    const sortedByUnit = [...inStockListings].sort(
      (a, b) =>
        a.pricePerStandardUnit - b.pricePerStandardUnit ||
        a.sellingPrice - b.sellingPrice
    );

    const best = sortedByPrice[0] ?? null;
    const highest = sortedByPrice[sortedByPrice.length - 1] ?? null;
    const fastest = sortedByEta[0] ?? null;
    const bestUnit = sortedByUnit[0] ?? null;
    const savings =
      best && highest && highest.sellingPrice > best.sellingPrice
        ? highest.sellingPrice - best.sellingPrice
        : 0;

    // Prefer the title that best matches the user's query (falling back to cleanest length)
    const queryToks = tokenizeTitle(query);
    const cleanRep = [...allMembers].sort((a, b) => {
      if (queryToks.length > 0) {
        const aScore = tokenSimilarity(tokenizeTitle(a.rawTitle), queryToks);
        const bScore = tokenSimilarity(tokenizeTitle(b.rawTitle), queryToks);
        if (Math.abs(bScore - aScore) > 0.05) return bScore - aScore;
      }
      return a.rawTitle.length - b.rawTitle.length;
    })[0];

    products.push({
      canonicalId: cluster.canonicalId,
      name: cleanRep.rawTitle,
      brand: cleanRep.brand,
      category:
        allMembers.length >= 2
          ? `Matched on ${allMembers.length} apps`
          : "Single app listing",
      emoji: cleanRep.emoji,
      packLabel: cleanRep.packLabel,
      listings,
      bestPlatform: best?.platform ?? null,
      bestPrice: best?.sellingPrice ?? null,
      highestPrice: highest?.sellingPrice ?? null,
      savings,
      fastestPlatform: fastest?.platform ?? null,
      fastestEtaMinutes: fastest?.etaMinutes ?? null,
      bestUnitPricePlatform: bestUnit?.platform ?? null,
    });
  }

  const relevanceScores = new Map(
    products.map((p) => [p.canonicalId, computeQueryRelevance(p, query)])
  );

  products.sort((a, b) => {
    const aRel = relevanceScores.get(a.canonicalId) ?? 0;
    const bRel = relevanceScores.get(b.canonicalId) ?? 0;
    const aCount = Object.keys(a.listings).length;
    const bCount = Object.keys(b.listings).length;

    if (sort === "relevance") {
      if (Math.abs(bRel - aRel) > 0.05) return bRel - aRel;
      if (aCount !== bCount) return bCount - aCount;
      return (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity);
    }

    // For explicit price/ETA/savings sorts, still prioritize multi-platform matches first
    if (aCount !== bCount) return bCount - aCount;

    switch (sort) {
      case "highest-savings":
        return (
          b.savings - a.savings ||
          (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity)
        );
      case "fastest-eta":
        return (
          (a.fastestEtaMinutes ?? Infinity) - (b.fastestEtaMinutes ?? Infinity)
        );
      case "best-unit-price": {
        const aUnit = a.bestUnitPricePlatform
          ? a.listings[a.bestUnitPricePlatform]?.pricePerStandardUnit ?? Infinity
          : Infinity;
        const bUnit = b.bestUnitPricePlatform
          ? b.listings[b.bestUnitPricePlatform]?.pricePerStandardUnit ?? Infinity
          : Infinity;
        return aUnit - bUnit;
      }
      case "lowest-price":
      default:
        return (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity);
    }
  });

  return products;
}
