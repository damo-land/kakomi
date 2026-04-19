-- Add last_move_at column to track game activity
alter table public.games add column last_move_at timestamptz;

-- Create index for efficient stale game queries
create index idx_games_last_move_at on public.games(last_move_at)
  where status = 'active';

-- Update append_game_move to also set last_move_at
create or replace function public.append_game_move(game_id uuid, move_data jsonb)
returns void as $$
begin
  update public.games
  set moves = moves || jsonb_build_array(move_data),
      last_move_at = now()
  where id = game_id;
end;
$$ language plpgsql security definer;

-- Cleanup function for stale/abandoned games
-- Called periodically via pg_cron.
--
-- Logic:
--   - Active games with no activity for 30+ minutes are considered stale
--   - Games with < 5 moves: mark as 'abandoned' (too early to determine a meaningful winner)
--   - Games with >= 5 moves: mark as 'timeout', winner = the player who made the last move
--     (the opponent is the one who failed to respond)
--
create or replace function public.cleanup_stale_games()
returns integer as $$
declare
  game record;
  move_count integer;
  last_mover text;
  stale_threshold interval := interval '30 minutes';
  cleaned integer := 0;
begin
  for game in
    select id, moves, created_at, last_move_at
    from public.games
    where status = 'active'
      and (
        -- Has moves but last activity is stale
        (last_move_at is not null and last_move_at < now() - stale_threshold)
        or
        -- No moves at all and created long ago
        (last_move_at is null and created_at < now() - stale_threshold)
      )
  loop
    move_count := jsonb_array_length(coalesce(game.moves, '[]'::jsonb));

    if move_count < 5 then
      -- Too few moves to determine a meaningful result — abandon
      update public.games
      set status = 'abandoned'
      where id = game.id;
    else
      -- Determine winner: the last player to move is still "alive";
      -- their opponent timed out / disconnected
      last_mover := game.moves->(move_count - 1)->>'player';

      update public.games
      set status = 'timeout',
          winner = last_mover,  -- last mover wins (opponent failed to respond)
          completed_at = now()
      where id = game.id;
    end if;

    cleaned := cleaned + 1;
  end loop;

  return cleaned;
end;
$$ language plpgsql security definer;

-- Also clean up stale matchmaking queue entries (older than 10 minutes)
create or replace function public.cleanup_stale_matchmaking()
returns integer as $$
declare
  cleaned integer;
begin
  delete from public.matchmaking_queue
  where status = 'waiting'
    and joined_at < now() - interval '10 minutes';

  get diagnostics cleaned = row_count;
  return cleaned;
end;
$$ language plpgsql security definer;

-- Schedule cleanup to run every 5 minutes via pg_cron
-- NOTE: pg_cron must be enabled in your Supabase project (Dashboard > Database > Extensions)
-- After enabling, run these in the SQL editor:
--
--   select cron.schedule('cleanup-stale-games', '*/5 * * * *', 'select public.cleanup_stale_games()');
--   select cron.schedule('cleanup-stale-matchmaking', '*/5 * * * *', 'select public.cleanup_stale_matchmaking()');
--
-- To verify schedules:
--   select * from cron.job;
--
-- To remove:
--   select cron.unschedule('cleanup-stale-games');
--   select cron.unschedule('cleanup-stale-matchmaking');
