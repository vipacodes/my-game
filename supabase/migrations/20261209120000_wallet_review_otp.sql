-- Wallet safety: credits held for fraud review (admin-only release),
-- avatar cosmetic ownership, and email-OTP password resets.

create table if not exists credit_reviews (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  source_type text not null default 'prize',
  source_id bigint,
  reference text,
  amount integer not null,
  reasons text not null default '[]',
  status text not null default 'in_review',
  reviewed_by bigint references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists credit_reviews_status_idx on credit_reviews(status, created_at);

alter table users add column if not exists owned_avatars text not null default '';

create table if not exists password_reset_codes (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_user_idx on password_reset_codes(user_id, created_at desc);
