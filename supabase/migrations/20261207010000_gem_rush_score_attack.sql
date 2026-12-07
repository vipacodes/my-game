-- Gem Rush score-attack upgrade (12×8 board, reference cascade scoring,
-- direct special swaps, 15s overtime on ties). Match state is stored as JSON
-- per room and hydrates legacy 8×8 target-race rooms automatically, so the
-- only persistent catalog change is the tournament "Game note".
UPDATE public.games
SET note = '8×12 match-3 score attack — highest score wins'
WHERE slug = 'match3';
