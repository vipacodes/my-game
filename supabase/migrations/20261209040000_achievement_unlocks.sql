-- Achievement unlock timestamps (first observed earning, recorded on profile view).
create table if not exists achievement_unlocks (
  user_id bigint not null references users(id) on delete cascade,
  achievement_id text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
