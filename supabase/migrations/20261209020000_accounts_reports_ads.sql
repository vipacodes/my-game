-- Account safety + homepage advertisement slot.
-- Additive only. Mirrored at runtime in lib/db.ts initBackend (idempotent).

-- 1 = restricted by platform moderation (cannot host/join/register/chat).
alter table users add column if not exists is_restricted integer not null default 0;

create table if not exists user_reports (
  id bigserial primary key,
  reporter_id bigint not null references users(id) on delete cascade,
  reported_id bigint not null references users(id) on delete cascade,
  reason text not null,
  status text not null default 'open', -- open | actioned | dismissed
  action_taken text,
  reviewed_by bigint references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_reports_status_idx on user_reports(status, created_at);

-- Single-row homepage advertisement slot (admin-managed). Empty/inactive
-- renders the house "advertise here" placeholder strip.
create table if not exists platform_ads (
  id bigserial primary key,
  title text not null default '',
  body text not null default '',
  image_url text not null default '',
  cta_label text not null default '',
  cta_href text not null default '',
  is_active integer not null default 0,
  updated_at timestamptz not null default now()
);
