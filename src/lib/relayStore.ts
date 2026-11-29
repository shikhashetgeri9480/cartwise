import type {
  ExtractedCartItem,
  LivePlatformFetchReport,
  PlatformId,
  RawLiveListing,
  RelayJobRecord,
} from "@/types/commerce";

const SUPABASE_URL = () => {
  const raw = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  return raw.startsWith("http://") || raw.startsWith("https://")
    ? raw
    : `https://${raw}`;
};
const SUPABASE_KEY = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export function isSupabaseRelayConfigured(): boolean {
  return Boolean(SUPABASE_URL() && SUPABASE_KEY());
}

export function verifyRelaySecret(providedSecret: string | null): boolean {
  const configured = (process.env.CARTWISE_RELAY_SECRET || "").trim();
  if (!configured) return true;
  return Boolean(providedSecret && providedSecret.trim() === configured);
}

async function supabaseFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const url = `${SUPABASE_URL()}/rest/v1/${path}`;
  const key = SUPABASE_KEY();

  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  // New Supabase secret keys (sb_secret_...) must ONLY be sent in the `apikey` header;
  // legacy service_role JWT keys (eyJ...) also use `Authorization: Bearer`.
  if (!key.startsWith("sb_secret_")) {
    headers.set("Authorization", `Bearer ${key}`);
  }
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase REST error (${res.status}): ${text.slice(0, 220)}`);
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function upsertMacHeartbeat(extensionVersion: string): Promise<void> {
  if (!isSupabaseRelayConfigured()) return;
  await supabaseFetch("relay_heartbeats?on_conflict=id", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      id: "mac-extension",
      extension_version: extensionVersion,
      last_seen_at: new Date().toISOString(),
    }),
  });
}

export async function getMacHeartbeat(): Promise<{
  extensionVersion: string | null;
  lastSeenAt: string | null;
}> {
  if (!isSupabaseRelayConfigured()) {
    return { extensionVersion: null, lastSeenAt: null };
  }
  const rows = await supabaseFetch<
    Array<{ id: string; extension_version: string | null; last_seen_at: string }>
  >("relay_heartbeats?id=eq.mac-extension&select=id,extension_version,last_seen_at&limit=1");

  const row = rows?.[0];
  return {
    extensionVersion: row?.extension_version ?? null,
    lastSeenAt: row?.last_seen_at ?? null,
  };
}

export async function createRelayJob(params: {
  sourcePlatform: PlatformId;
  targetPlatforms: PlatformId[];
  pincode: string;
  extractedItems: ExtractedCartItem[];
  sourceListings: RawLiveListing[];
}): Promise<RelayJobRecord> {
  const rows = await supabaseFetch<RelayJobRecord[]>("relay_jobs", {
    method: "POST",
    headers: {
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      status: "pending",
      source_platform: params.sourcePlatform,
      target_platforms: params.targetPlatforms,
      pincode: params.pincode,
      extracted_items: params.extractedItems,
      source_listings: params.sourceListings,
      fetched_listings: [],
      reports: [],
    }),
  });

  if (!rows?.[0]) {
    throw new Error("Failed to create relay job in Supabase");
  }
  return rows[0];
}

export async function getRelayJob(jobId: string): Promise<RelayJobRecord | null> {
  const rows = await supabaseFetch<RelayJobRecord[]>(
    `relay_jobs?id=eq.${encodeURIComponent(jobId)}&select=*&limit=1`
  );
  return rows?.[0] ?? null;
}

/**
 * Claims the oldest pending relay job created within the last 5 minutes
 * and atomically transitions it to "processing".
 */
export async function claimNextPendingJob(): Promise<RelayJobRecord | null> {
  const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const candidates = await supabaseFetch<RelayJobRecord[]>(
    `relay_jobs?status=eq.pending&created_at=gte.${encodeURIComponent(fiveMinsAgo)}&order=created_at.asc&limit=1`
  );

  const job = candidates?.[0];
  if (!job) return null;

  const updated = await supabaseFetch<RelayJobRecord[]>(
    `relay_jobs?id=eq.${encodeURIComponent(job.id)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: {
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        status: "processing",
        updated_at: new Date().toISOString(),
      }),
    }
  );

  return updated?.[0] ?? null;
}

export async function updateRelayJobResults(params: {
  jobId: string;
  status: "processing" | "completed" | "failed";
  fetchedListings: RawLiveListing[];
  reports: LivePlatformFetchReport[];
  errorMessage?: string | null;
}): Promise<RelayJobRecord | null> {
  const rows = await supabaseFetch<RelayJobRecord[]>(
    `relay_jobs?id=eq.${encodeURIComponent(params.jobId)}`,
    {
      method: "PATCH",
      headers: {
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        status: params.status,
        fetched_listings: params.fetchedListings,
        reports: params.reports,
        error_message: params.errorMessage ?? null,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  return rows?.[0] ?? null;
}
