-- Presence heartbeat + tournament approval gate.
-- Additive only. Mirrored at runtime in lib/db.ts initBackend (idempotent).

-- Last time the player was seen on the platform (heartbeat from open tabs).
-- Rooms hosted by players unseen for >90s are hidden from open-match lists.
alter table users add column if not exists last_seen_at timestamptz;

-- Tournament lifecycle (state is free text):
--   user-hosted events start as 'pending_approval' and stay invisible
--   until a platform admin approves them (-> 'registration_open')
--   or rejects them (-> 'rejected'). Admin-hosted events open directly.
create index if not exists tournaments_state_idx on tournaments(state);
create index if not exists users_last_seen_idx on users(last_seen_at);
