-- NUZEK homepage: admin-managed promo slides + auditable ranking adjustments.
-- Additive only. Mirrored at runtime in lib/db.ts initBackend (idempotent).

create table if not exists homepage_slides (
  id bigserial primary key,
  eyebrow text not null default '',
  title text not null,
  sub text not null default '',
  image_url text not null default '',
  cta_label text not null default '',
  cta_href text not null default '',
  tone text not null default 'emerald',
  sort_order integer not null default 0,
  is_active integer not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by bigint references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists homepage_slides_order_idx
  on homepage_slides(is_active, sort_order, id);

create table if not exists ranking_adjustments (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  game text,
  points_delta integer not null,
  reason text not null,
  created_by bigint references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ranking_adjustments_user_idx
  on ranking_adjustments(user_id, game, created_at);

-- Seed only when empty: mirrors the previous hardcoded real-game spotlights.
insert into homepage_slides (eyebrow, title, sub, image_url, cta_label, cta_href, tone, sort_order)
select v.eyebrow, v.title, v.sub, v.image_url, v.cta_label, v.cta_href, v.tone, v.sort_order
from (values
  ('Puzzle arena · game spotlight', 'Play Gem Rush your way', 'Join a rival, host a credit-staked room, or practice for free against the house bot.', '/games/match3.jpg', 'See Gem Rush options', '/?play=match3#game-card-match3', 'fuchsia', 10),
  ('Strategy arena · game spotlight', 'Play Chess your way', 'Join a rival, host a credit-staked room, or practice for free against the house bot.', '/games/chess.jpg', 'See Chess options', '/?play=chess#game-card-chess', 'amber', 20),
  ('Trivia arena · game spotlight', 'Play Quiz Duel your way', 'Join a rival, host a credit-staked room, or practice for free against the house bot.', '/games/quiz.jpg', 'See Quiz Duel options', '/?play=quiz#game-card-quiz', 'sky', 30),
  ('Billiards arena · game spotlight', 'Play 8 Ball Pool your way', 'Join a rival, host a credit-staked room, or practice for free against the house bot.', '/games/pool.jpg', 'See 8 Ball Pool options', '/?play=pool#game-card-pool', 'emerald', 40),
  ('Sports arena · game spotlight', 'Play Penalty Shootout your way', 'Join a rival, host a credit-staked room, or practice for free against the house bot.', '/games/penalty.jpg', 'See Penalty Shootout options', '/?play=penalty#game-card-penalty', 'emerald', 50),
  ('NUZEK highlight · always free', 'Warm up before you put credits in play', 'Practice every open game without choosing or spending an entry amount.', '/games/match3.jpg', 'Start free practice', '/practice', 'emerald', 60)
) as v(eyebrow, title, sub, image_url, cta_label, cta_href, tone, sort_order)
where not exists (select 1 from homepage_slides);
