-- Selectable mascot portraits for player profiles. Existing users keep a
-- stable deterministic fallback until they choose an avatar in /profile.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS avatar_key TEXT;
