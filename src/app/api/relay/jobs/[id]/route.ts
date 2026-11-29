import { NextRequest, NextResponse } from "next/server";
import { getPlatformAdapters } from "@/adapters";
import { optimizeCart } from "@/lib/cartOptimizer";
import { matchLiveListings } from "@/lib/liveMatcher";
import { PLATFORM_ORDER, resolveLocation } from "@/lib/platforms";
import { getRelayJob, isSupabaseRelayConfigured } from "@/lib/relayStore";
import type {
  CartItemInput,
  CompareResponse,
  FeePolicy,
  PlatformId,
  PlatformStatus,
} from "@/types/commerce";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseRelayConfigured()) {
    return NextResponse.json(
      { error: "Supabase Relay is not configured." },
      { status: 503 }
    );
  }

  try {
    const { id } = await context.params;
    const job = await getRelayJob(id);
    if (!job) {
      return NextResponse.json({ error: "Relay job not found" }, { status: 404 });
    }

    const location = resolveLocation(job.pincode);
    const combinedRaw = [
      ...(Array.isArray(job.source_listings) ? job.source_listings : []),
      ...(Array.isArray(job.fetched_listings) ? job.fetched_listings : []),
    ];

    // Match the screenshot's cart items against the live Blinkit & Zepto listings returned by the Mac
    const allMatched = matchLiveListings(combinedRaw, "lowest-price", false, "");

    // Keep products that correspond to the user's screenshot cart items at the top!
    const sourceCartProducts = allMatched.filter((p) =>
      Boolean(p.listings[job.source_platform])
    );
    const orderedProducts =
      sourceCartProducts.length > 0 ? sourceCartProducts : allMatched;

    const adapters = getPlatformAdapters(PLATFORM_ORDER);
    const reportMap = new Map(
      (Array.isArray(job.reports) ? job.reports : []).map((r) => [
        r.platform,
        r,
      ])
    );
    const feePolicies = {} as Record<PlatformId, FeePolicy>;

    const platformStatuses: PlatformStatus[] = adapters.map((adapter) => {
      const feePolicy = adapter.getFeePolicy(location);
      feePolicies[adapter.platform] = feePolicy;

      if (adapter.platform === job.source_platform) {
        return {
          platform: adapter.platform,
          status: "ok",
          latencyMs: 0,
          resultCount: job.source_listings.length,
          feePolicy,
        };
      }

      const report = reportMap.get(adapter.platform);
      const count = job.fetched_listings.filter(
        (l) => l.platform === adapter.platform
      ).length;

      return {
        platform: adapter.platform,
        status:
          report?.status ??
          (count > 0
            ? "ok"
            : job.status === "completed"
              ? "error"
              : "needs-action"),
        latencyMs: report?.latencyMs ?? 0,
        resultCount: report?.resultCount ?? count,
        feePolicy,
        errorMessage: report?.errorMessage,
      };
    });

    const comparison: CompareResponse = {
      query: job.extracted_items.map((i) => i.rawTitle).join(", "),
      location: {
        pincode: location.pincode,
        area: location.area,
        city: location.city,
        lat: location.lat,
        lng: location.lng,
      },
      products: orderedProducts,
      platformStatuses,
      fetchedAt: job.updated_at,
      totalMatches: orderedProducts.length,
      sourceMode: "screenshot",
    };

    // Automatically run full landed-cost Cart Optimization using the exact quantities from the screenshot!
    const qtyByTitle = new Map(
      job.extracted_items.map((item) => [
        item.rawTitle.toLowerCase().trim(),
        Math.max(1, item.quantity || 1),
      ])
    );

    const autoCartItems: CartItemInput[] = orderedProducts.map((prod) => {
      const sourceListing = prod.listings[job.source_platform];
      const matchedQty =
        (sourceListing &&
          qtyByTitle.get(sourceListing.rawTitle.toLowerCase().trim())) ??
        1;
      return {
        canonicalId: prod.canonicalId,
        quantity: matchedQty,
      };
    });

    const cartOptimization = optimizeCart({
      items: autoCartItems,
      products: orderedProducts,
      feePolicies,
      location: comparison.location,
      enabledPlatforms: PLATFORM_ORDER,
    });

    return NextResponse.json({
      job: {
        id: job.id,
        status: job.status,
        sourcePlatform: job.source_platform,
        targetPlatforms: job.target_platforms,
        extractedCount: job.extracted_items.length,
        errorMessage: job.error_message,
        updatedAt: job.updated_at,
      },
      comparison,
      cartOptimization,
      autoCartItems,
      rawListings: combinedRaw,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load relay job",
      },
      { status: 500 }
    );
  }
}
