-- CartWise Home-Mac Phone Relay Schema
-- Paste this into Supabase Dashboard -> SQL Editor -> Run (takes ~2 seconds)

create table if not exists public.relay_jobs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending',
  source_platform text not null,
  target_platforms jsonb not null default '[]'::jsonb,
  pincode text not null default '560034',
  extracted_items jsonb not null default '[]'::jsonb,
  source_listings jsonb not null default '[]'::jsonb,
  fetched_listings jsonb not null default '[]'::jsonb,
  reports jsonb not null default '[]'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists relay_jobs_status_created_idx
  on public.relay_jobs (status, created_at desc);

create table if not exists public.relay_heartbeats (
  id text primary key,
  extension_version text,
  last_seen_at timestamptz not null default now()
);

-- Keep tables private from anonymous browser access (accessed only via server service role key)
alter table public.relay_jobs enable row level security;
alter table public.relay_heartbeats enable row level security;
