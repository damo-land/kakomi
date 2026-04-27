-- Update cleanup function to also handle stale 'waiting' games
-- (created but never started — e.g., player closed tab without cancelling)
create or replace function public.cleanup_stale_games()
returns integer as $$
declare
  game record;
  move_count integer;
  last_mover text;
  stale_threshold interval := interval '30 minutes';
  cleaned integer := 0;
begin
  -- Clean up stale active games (existing logic)
  for game in
    select id, moves, created_at, last_move_at
    from public.games
    where status = 'active'
      and (
        (last_move_at is not null and last_move_at < now() - stale_threshold)
        or
        (last_move_at is null and created_at < now() - stale_threshold)
      )
  loop
    move_count := jsonb_array_length(coalesce(game.moves, '[]'::jsonb));

    if move_count < 5 then
      update public.games
      set status = 'abandoned'
      where id = game.id;
    else
      last_mover := game.moves->(move_count - 1)->>'player';

      update public.games
      set status = 'timeout',
          winner = last_mover,
          completed_at = now()
      where id = game.id;
    end if;

    cleaned := cleaned + 1;
  end loop;

  -- Clean up stale waiting games (never started)
  update public.games
  set status = 'abandoned'
  where status = 'waiting'
    and created_at < now() - stale_threshold;

  get diagnostics move_count = row_count;
  cleaned := cleaned + move_count;

  return cleaned;
end;
$$ language plpgsql security definer;
