-- Player profile: bio + follows (friends graph).
alter table users add column if not exists bio text not null default '';

create table if not exists user_follows (
  follower_id bigint not null references users(id) on delete cascade,
  following_id bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index if not exists user_follows_following_idx on user_follows(following_id);
