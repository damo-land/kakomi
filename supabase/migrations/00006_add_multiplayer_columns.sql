-- Add player slots for 3-4 player online games
ALTER TABLE public.games
  ADD COLUMN player_g uuid REFERENCES public.profiles(id),
  ADD COLUMN player_y uuid REFERENCES public.profiles(id);

CREATE INDEX idx_games_player_g ON public.games(player_g);
CREATE INDEX idx_games_player_y ON public.games(player_y);

-- Update RLS policy to allow G and Y players to update their games
DROP POLICY "Players can update games they are in" ON public.games;
CREATE POLICY "Players can update games they are in"
  ON public.games FOR UPDATE USING (
    auth.uid() = player_r OR auth.uid() = player_b
    OR auth.uid() = player_g OR auth.uid() = player_y
  );
