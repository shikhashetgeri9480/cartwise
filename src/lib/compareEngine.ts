import { getPlatformAdapters } from "@/adapters";
import { MOCK_CATALOG } from "@/adapters/mockCatalog";
import { resolveLocation } from "@/lib/platforms";
import type {
  ComparedProduct,
  CompareResponse,
  PlatformAdapter,
  PlatformId,
  PlatformListing,
  PlatformStatus,
  SortOption,
} from "@/types/commerce";

const ADAPTER_TIMEOUT_MS = 2500;

export interface CompareOptions {
  query: string;
  pincode: string;
  platforms?: PlatformId[];
  category?: string;
  inStockOnly?: boolean;
  sort?: SortOption;
}

async function runAdapterWithTimeout(
  adapter: PlatformAdapter,
  query: string,
  pincode: string
): Promise<{ listings: PlatformListing[]; status: PlatformStatus }> {
  const location = resolveLocation(pincode);
  const feePolicy = adapter.getFeePolicy(location);
  const start = Date.now();

  try {
    const listings = await Promise.race<PlatformListing[]>([
      adapter.search(query, location),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Adapter timed out")), ADAPTER_TIMEOUT_MS)
      ),
    ]);

    return {
      listings,
      status: {
        platform: adapter.platform,
        status: "ok",
        latencyMs: Date.now() - start,
        resultCount: listings.length,
        feePolicy,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown adapter error";
    return {
      listings: [],
      status: {
        platform: adapter.platform,
        status: message.includes("timed out") ? "timeout" : "error",
        latencyMs: Date.now() - start,
        resultCount: 0,
        feePolicy,
        errorMessage: message,
      },
    };
  }
}

export async function compareProducts(options: CompareOptions): Promise<CompareResponse> {
  const location = resolveLocation(options.pincode);
  const adapters = getPlatformAdapters(options.platforms);

  // Fan out to all enabled platform adapters in parallel
  const settled = await Promise.all(
    adapters.map((adapter) => runAdapterWithTimeout(adapter, options.query, location.pincode))
  );

  const platformStatuses: PlatformStatus[] = settled.map((item) => item.status);
  const allListings: PlatformListing[] = settled.flatMap((item) => item.listings);

  // Group listings by canonicalId across platforms
  const grouped = new Map<string, Partial<Record<PlatformId, PlatformListing>>>();
  for (const listing of allListings) {
    const existing = grouped.get(listing.canonicalId) ?? {};
    existing[listing.platform] = listing;
    grouped.set(listing.canonicalId, existing);
  }

  const canonicalLookup = new Map(MOCK_CATALOG.map((item) => [item.canonicalId, item]));
  let products: ComparedProduct[] = [];

  for (const [canonicalId, listings] of grouped.entries()) {
    const availableListings = Object.values(listings).filter(
      (item): item is PlatformListing => Boolean(item)
    );
    if (availableListings.length === 0) continue;

    const first = availableListings[0];
    const seed = canonicalLookup.get(canonicalId);

    const inStockListings = availableListings.filter((item) => item.inStock);

    if (options.inStockOnly && inStockListings.length === 0) {
      continue;
    }

    const sortedByPrice = [...inStockListings].sort(
      (a, b) => a.sellingPrice - b.sellingPrice || a.etaMinutes - b.etaMinutes
    );
    const sortedByEta = [...inStockListings].sort(
      (a, b) => a.etaMinutes - b.etaMinutes || a.sellingPrice - b.sellingPrice
    );
    const sortedByUnitPrice = [...inStockListings].sort(
      (a, b) =>
        a.pricePerStandardUnit - b.pricePerStandardUnit || a.sellingPrice - b.sellingPrice
    );

    const best = sortedByPrice[0] ?? null;
    const highest = sortedByPrice[sortedByPrice.length - 1] ?? null;
    const fastest = sortedByEta[0] ?? null;
    const bestUnit = sortedByUnitPrice[0] ?? null;

    const savings =
      best && highest && highest.sellingPrice > best.sellingPrice
        ? highest.sellingPrice - best.sellingPrice
        : 0;

    products.push({
      canonicalId,
      name: seed?.name ?? first.rawTitle,
      brand: first.brand,
      category: first.category,
      emoji: first.emoji,
      packLabel: first.packLabel,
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

  if (options.category && options.category !== "All") {
    products = products.filter((p) => p.category === options.category);
  }

  const sortMode = options.sort ?? "lowest-price";
  products.sort((a, b) => {
    switch (sortMode) {
      case "highest-savings":
        return b.savings - a.savings || (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity);
      case "fastest-eta":
        return (
          (a.fastestEtaMinutes ?? Infinity) - (b.fastestEtaMinutes ?? Infinity) ||
          (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity)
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

  return {
    query: options.query,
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
    sourceMode: "mock",
  };
}
