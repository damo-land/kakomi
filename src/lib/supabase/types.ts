export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_seed: number;
  created_at: string;
  updated_at: string;
}

export interface Rating {
  id: string;
  user_id: string;
  board_size: number;
  rating: number;
  rd: number;
  volatility: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  last_game_at: string | null;
}

export interface GameRecord {
  id: string;
  board_size: number;
  player_count: number;
  status: 'waiting' | 'active' | 'completed' | 'abandoned' | 'timeout';
  winner: string | null;
  player_r: string | null;
  player_b: string | null;
  player_g: string | null;
  player_y: string | null;
  handicaps: Record<string, number>;
  time_limit: number;
  final_scores: Record<string, number> | null;
  moves: SerializedMove[];
  rated: boolean;
  created_at: string;
  completed_at: string | null;
  last_move_at: string | null;
  invite_code: string | null;
}

export interface SerializedMove {
  turn: number;
  player: string;
  from: [number, number];
  to: [number, number];
  wall: { pos: [number, number]; side: string };
  timestamp: number;
}

export interface MatchmakingEntry {
  id: string;
  user_id: string;
  board_size: number;
  rating: number;
  joined_at: string;
  status: 'waiting' | 'matched';
  matched_game_id: string | null;
}
