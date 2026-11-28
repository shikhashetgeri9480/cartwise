import { NextRequest, NextResponse } from "next/server";
import { compareProducts } from "@/lib/compareEngine";
import { optimizeCart } from "@/lib/cartOptimizer";
import type { CartItemInput, FeePolicy, PlatformId } from "@/types/commerce";

const VALID_PLATFORMS = new Set<PlatformId>(["blinkit", "zepto", "instamart"]);

interface OptimizeRequestBody {
  items?: CartItemInput[];
  pincode?: string;
  platforms?: PlatformId[];
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as OptimizeRequestBody;

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const sanitizedItems: CartItemInput[] = rawItems
      .filter(
        (item): item is CartItemInput =>
          Boolean(item) &&
          typeof item.canonicalId === "string" &&
          typeof item.quantity === "number" &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0
      )
      .map((item) => ({
        canonicalId: item.canonicalId,
        quantity: Math.min(99, Math.floor(item.quantity)),
      }));

    const pincode =
      typeof body.pincode === "string" && body.pincode.trim().length > 0
        ? body.pincode.trim()
        : "560034";

    const enabledPlatforms = Array.isArray(body.platforms)
      ? body.platforms.filter((p): p is PlatformId => VALID_PLATFORMS.has(p))
      : undefined;

    const comparison = await compareProducts({
      query: "",
      pincode,
      platforms: enabledPlatforms && enabledPlatforms.length > 0 ? enabledPlatforms : undefined,
      category: "All",
    });

    const feePolicies = comparison.platformStatuses.reduce(
      (acc, status) => {
        acc[status.platform] = status.feePolicy;
        return acc;
      },
      {} as Record<PlatformId, FeePolicy>
    );

    const optimization = optimizeCart({
      items: sanitizedItems,
      products: comparison.products,
      feePolicies,
      location: comparison.location,
      enabledPlatforms:
        enabledPlatforms && enabledPlatforms.length > 0
          ? enabledPlatforms
          : undefined,
    });

    return NextResponse.json(optimization);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid optimization request payload";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
