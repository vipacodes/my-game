-- WhatsApp number captured at sign-up so the platform owner can reach a
-- player directly. Displayed only in the owner-gated admin panel; never on
-- public player pages. Existing accounts keep '' until they add one at
-- registration of a new account (no backfill — no invented contacts).

alter table public.users
  add column if not exists whatsapp text not null default '';
