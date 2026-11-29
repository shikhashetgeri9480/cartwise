import { NextRequest, NextResponse } from "next/server";
import {
  claimNextPendingJob,
  isSupabaseRelayConfigured,
  upsertMacHeartbeat,
  verifyRelaySecret,
} from "@/lib/relayStore";

export async function POST(request: NextRequest) {
  if (!isSupabaseRelayConfigured()) {
    return NextResponse.json({ configured: false, job: null });
  }

  const secret = request.headers.get("x-relay-secret");
  if (!verifyRelaySecret(secret)) {
    return NextResponse.json({ error: "Invalid relay secret" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      extensionVersion?: string;
    };

    await upsertMacHeartbeat(body.extensionVersion || "2.0.0");
    const job = await claimNextPendingJob();

    return NextResponse.json({
      configured: true,
      job: job
        ? {
            id: job.id,
            sourcePlatform: job.source_platform,
            targetPlatforms: job.target_platforms,
            extractedItems: job.extracted_items,
            pincode: job.pincode,
          }
        : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Relay poll failed",
      },
      { status: 500 }
    );
  }
}
