import { NextRequest, NextResponse } from "next/server";
import {
  isSupabaseRelayConfigured,
  updateRelayJobResults,
  upsertMacHeartbeat,
  verifyRelaySecret,
} from "@/lib/relayStore";
import type {
  LivePlatformFetchReport,
  RawLiveListing,
} from "@/types/commerce";

interface CompleteRelayBody {
  jobId?: string;
  status?: "processing" | "completed" | "failed";
  fetchedListings?: RawLiveListing[];
  reports?: LivePlatformFetchReport[];
  errorMessage?: string | null;
  extensionVersion?: string;
}

export async function POST(request: NextRequest) {
  if (!isSupabaseRelayConfigured()) {
    return NextResponse.json(
      { error: "Supabase Relay is not configured." },
      { status: 503 }
    );
  }

  const secret = request.headers.get("x-relay-secret");
  if (!verifyRelaySecret(secret)) {
    return NextResponse.json({ error: "Invalid relay secret" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as CompleteRelayBody;
    if (!body.jobId) {
      return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
    }

    await upsertMacHeartbeat(body.extensionVersion || "2.0.0");

    const updated = await updateRelayJobResults({
      jobId: body.jobId,
      status: body.status ?? "completed",
      fetchedListings: Array.isArray(body.fetchedListings)
        ? body.fetchedListings
        : [],
      reports: Array.isArray(body.reports) ? body.reports : [],
      errorMessage: body.errorMessage ?? null,
    });

    return NextResponse.json({
      ok: Boolean(updated),
      status: updated?.status ?? body.status,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update relay job",
      },
      { status: 500 }
    );
  }
}
