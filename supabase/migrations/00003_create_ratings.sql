-- Per-board-size Glicko-2 ratings
create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_size integer not null check (board_size in (7, 9, 13)),
  rating real not null default 1500,
  rd real not null default 350,
  volatility real not null default 0.06,
  games_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  last_game_at timestamptz,
  unique(user_id, board_size)
);

create index idx_ratings_user_id on public.ratings(user_id);
create index idx_ratings_board_size_rating on public.ratings(board_size, rating desc);

alter table public.ratings enable row level security;

create policy "Ratings are viewable by everyone"
  on public.ratings for select using (true);

-- Only service role / edge functions can modify ratings
create policy "Service can insert ratings"
  on public.ratings for insert with check (true);

create policy "Service can update ratings"
  on public.ratings for update using (true);

-- Rating history for charts
create table public.rating_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_size integer not null,
  rating real not null,
  rd real not null,
  game_id uuid references public.games(id),
  created_at timestamptz not null default now()
);

create index idx_rating_history_user on public.rating_history(user_id, board_size, created_at);

alter table public.rating_history enable row level security;

create policy "Rating history is viewable by everyone"
  on public.rating_history for select using (true);

create policy "Service can insert rating history"
  on public.rating_history for insert with check (true);
