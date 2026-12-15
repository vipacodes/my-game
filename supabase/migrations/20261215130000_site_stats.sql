-- Real platform visit counter. Player-host page loads increment the `visits`
-- row; the owner-only admin overview reads it alongside live presence and
-- registered player totals. Admin-host and prefetch requests do not count.

create table if not exists public.site_stats (
  key text primary key,
  value bigint not null default 0,
  updated_at timestamptz not null default now()
);
