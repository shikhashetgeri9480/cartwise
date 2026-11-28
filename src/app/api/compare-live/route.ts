import { NextRequest, NextResponse } from "next/server";
import { getPlatformAdapters } from "@/adapters";
import { matchLiveListings } from "@/lib/liveMatcher";
import { PLATFORM_ORDER, resolveLocation } from "@/lib/platforms";
import type {
  CompareResponse,
  LivePlatformFetchReport,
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

interface LiveCompareBody {
  query?: string;
  pincode?: string;
  sort?: SortOption;
  inStockOnly?: boolean;
  rawListings?: RawLiveListing[];
  reports?: LivePlatformFetchReport[];
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as LiveCompareBody;
    const query = typeof body.query === "string" ? body.query.trim() : "";
    const location = resolveLocation(
      typeof body.pincode === "string" ? body.pincode : "560034"
    );
    const sort: SortOption =
      body.sort && VALID_SORTS.has(body.sort) ? body.sort : "relevance";
    const inStockOnly = Boolean(body.inStockOnly);

    const rawListings = Array.isArray(body.rawListings)
      ? body.rawListings.filter(
          (item): item is RawLiveListing =>
            Boolean(item) && VALID_PLATFORMS.has(item.platform)
        )
      : [];

    const products = matchLiveListings(rawListings, sort, inStockOnly, query);

    const adapters = getPlatformAdapters(PLATFORM_ORDER);
    const reportMap = new Map(
      (Array.isArray(body.reports) ? body.reports : []).map((r) => [
        r.platform,
        r,
      ])
    );

    const platformStatuses: PlatformStatus[] = adapters.map((adapter) => {
      const report = reportMap.get(adapter.platform);
      const countFromRaw = rawListings.filter(
        (r) => r.platform === adapter.platform
      ).length;

      return {
        platform: adapter.platform,
        status: report?.status ?? (countFromRaw > 0 ? "ok" : "error"),
        latencyMs: report?.latencyMs ?? 0,
        resultCount: report?.resultCount ?? countFromRaw,
        feePolicy: adapter.getFeePolicy(location),
        errorMessage: report?.errorMessage,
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
      sourceMode: "live",
    };

    return NextResponse.json(response);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process live listings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
