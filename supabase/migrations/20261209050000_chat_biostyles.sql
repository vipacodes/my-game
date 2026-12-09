-- Direct messages (text only, pruned after 3 days by the app) + bio styles.
alter table users add column if not exists bio_style text not null default 'plain';
alter table users add column if not exists bio_styles text not null default 'plain';

create table if not exists messages (
  id bigserial primary key,
  sender_id bigint not null references users(id) on delete cascade,
  receiver_id bigint not null references users(id) on delete cascade,
  body text not null,
  is_read integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists messages_pair_idx on messages(sender_id, receiver_id, created_at desc);
create index if not exists messages_receiver_idx on messages(receiver_id, is_read, created_at desc);
