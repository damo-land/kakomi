-- Games table
create table public.games (
  id uuid primary key default gen_random_uuid(),
  board_size integer not null check (board_size in (7, 9, 13)),
  player_count integer not null default 2,
  status text not null default 'waiting'
    check (status in ('waiting', 'active', 'completed', 'abandoned', 'timeout')),
  winner text, -- PlayerColor or 'draw'
  player_r uuid references public.profiles(id),
  player_b uuid references public.profiles(id),
  color_r text not null default 'R',
  color_b text not null default 'B',
  handicaps jsonb not null default '{}',
  time_limit integer not null default 90,
  final_scores jsonb,
  moves jsonb not null default '[]',
  rated boolean not null default true,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index idx_games_player_r on public.games(player_r);
create index idx_games_player_b on public.games(player_b);
create index idx_games_status on public.games(status);
create index idx_games_completed_at on public.games(completed_at desc);

alter table public.games enable row level security;

create policy "Games are viewable by everyone"
  on public.games for select using (true);

create policy "Authenticated users can insert games"
  on public.games for insert with check (auth.uid() is not null);

create policy "Players can update games they are in"
  on public.games for update using (
    auth.uid() = player_r or auth.uid() = player_b
  );

-- Matchmaking queue
create table public.matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_size integer not null check (board_size in (7, 9, 13)),
  rating real not null default 1500,
  joined_at timestamptz not null default now(),
  status text not null default 'waiting'
    check (status in ('waiting', 'matched')),
  matched_game_id uuid references public.games(id),
  unique(user_id, status) -- one active queue entry per user
);

alter table public.matchmaking_queue enable row level security;

create policy "Users can view own queue entries"
  on public.matchmaking_queue for select using (auth.uid() = user_id);

create policy "Users can insert own queue entries"
  on public.matchmaking_queue for insert with check (auth.uid() = user_id);

create policy "Users can delete own queue entries"
  on public.matchmaking_queue for delete using (auth.uid() = user_id);

-- Allow server/service role to update queue entries (for matchmaking)
create policy "Service can update queue entries"
  on public.matchmaking_queue for update using (true);

-- RPC function to append a move to a game's moves array
create or replace function public.append_game_move(game_id uuid, move_data jsonb)
returns void as $$
begin
  update public.games
  set moves = moves || jsonb_build_array(move_data)
  where id = game_id;
end;
$$ language plpgsql security definer;
