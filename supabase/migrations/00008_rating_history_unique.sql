-- Add unique constraint on (game_id, user_id) in rating_history so that the
-- /api/games/complete endpoint can use the INSERT as an atomic idempotency guard.
-- Without this, two clients completing the same game concurrently could both
-- pass the initial count-check and write duplicate rating updates.
ALTER TABLE public.rating_history
  ADD CONSTRAINT rating_history_game_user_unique UNIQUE (game_id, user_id);

-- Correct the ratings table column default from 1500 to 1000 to match the
-- defaultRating() function in code (which all insert paths use explicitly).
ALTER TABLE public.ratings
  ALTER COLUMN rating SET DEFAULT 1000;
