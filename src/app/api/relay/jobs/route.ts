import { NextRequest, NextResponse } from "next/server";
import { createRelayJob, isSupabaseRelayConfigured } from "@/lib/relayStore";
import type {
  ExtractedCartItem,
  PlatformId,
  RawLiveListing,
} from "@/types/commerce";

const VALID_PLATFORMS = new Set<PlatformId>(["blinkit", "zepto", "instamart"]);
const DESKTOP_AUTO_PLATFORMS: PlatformId[] = ["blinkit", "zepto"];

interface CreateRelayJobBody {
  sourcePlatform?: PlatformId;
  pincode?: string;
  extractedItems?: ExtractedCartItem[];
  sourceListings?: RawLiveListing[];
}

export async function POST(request: NextRequest) {
  if (!isSupabaseRelayConfigured()) {
    return NextResponse.json(
      {
        error:
          "Supabase Home-Mac Relay is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as CreateRelayJobBody;
    const sourcePlatform: PlatformId =
      body.sourcePlatform && VALID_PLATFORMS.has(body.sourcePlatform)
        ? body.sourcePlatform
        : "instamart";

    const extractedItems = Array.isArray(body.extractedItems)
      ? body.extractedItems.slice(0, 6)
      : [];
    const sourceListings = Array.isArray(body.sourceListings)
      ? body.sourceListings
      : [];

    if (extractedItems.length === 0) {
      return NextResponse.json(
        { error: "No extracted cart items provided for relay lookup." },
        { status: 400 }
      );
    }

    // Target whichever desktop-reliable apps (Blinkit / Zepto) differ from the screenshot's source app
    const targetPlatforms = DESKTOP_AUTO_PLATFORMS.filter(
      (p) => p !== sourcePlatform
    );

    const job = await createRelayJob({
      sourcePlatform,
      targetPlatforms:
        targetPlatforms.length > 0 ? targetPlatforms : DESKTOP_AUTO_PLATFORMS,
      pincode:
        typeof body.pincode === "string" && body.pincode.trim()
          ? body.pincode.trim()
          : "560034",
      extractedItems,
      sourceListings,
    });

    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      targetPlatforms: job.target_platforms,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create relay job",
      },
      { status: 500 }
    );
  }
}
