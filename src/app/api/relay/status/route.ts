import { NextResponse } from "next/server";
import { getMacHeartbeat, isSupabaseRelayConfigured } from "@/lib/relayStore";
import type { RelayStatusResponse } from "@/types/commerce";

const MAC_ONLINE_WINDOW_SECONDS = 45;

export async function GET() {
  const configured = isSupabaseRelayConfigured();
  if (!configured) {
    const payload: RelayStatusResponse = {
      configured: false,
      macOnline: false,
      extensionVersion: null,
      lastSeenSecondsAgo: null,
    };
    return NextResponse.json(payload);
  }

  try {
    const heartbeat = await getMacHeartbeat();
    const lastSeenSecondsAgo = heartbeat.lastSeenAt
      ? Math.max(
          0,
          Math.round((Date.now() - new Date(heartbeat.lastSeenAt).getTime()) / 1000)
        )
      : null;
    const macOnline =
      lastSeenSecondsAgo !== null &&
      lastSeenSecondsAgo <= MAC_ONLINE_WINDOW_SECONDS;

    const payload: RelayStatusResponse = {
      configured: true,
      macOnline,
      extensionVersion: heartbeat.extensionVersion,
      lastSeenSecondsAgo,
    };
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        configured: true,
        macOnline: false,
        extensionVersion: null,
        lastSeenSecondsAgo: null,
        error: err instanceof Error ? err.message : "Failed to read relay status",
      },
      { status: 200 }
    );
  }
}
