export const STONES_PER_PLAYER = 4;
export const MAX_STEPS = 2;
export const TURN_TIME_SECONDS = 90;

export const VALID_BOARD_SIZES = [7, 9, 13] as const;
export const VALID_PLAYER_COUNTS = [2, 3, 4] as const;

export type PlayerColor = 'R' | 'B' | 'G' | 'Y';

export const PLAYER_COLORS: PlayerColor[] = ['R', 'B', 'G', 'Y'];

export const PLAYER_CONFIG: Record<PlayerColor, {
  name: string;
  bg: string;
  shadow: string;
  text: string;
  textBright: string;
  borderActive: string;
  wallBg: string;
  wallBtn: string;
  dotBg: string;
  rgba: string;
  ringRgba: string;
}> = {
  R: {
    name: 'Red',
    bg: 'bg-rose-400',
    shadow: 'shadow-rose-500/30',
    text: 'text-rose-400',
    textBright: 'text-rose-300',
    borderActive: 'border-rose-500/50 ring-1 ring-rose-400/30',
    wallBg: 'bg-rose-400',
    wallBtn: 'bg-rose-400/80 hover:bg-rose-400 border-rose-500/60',
    dotBg: 'bg-rose-400/50',
    rgba: 'rgba(244, 63, 94,',
    ringRgba: 'rgba(251, 113, 133, 0.25)',
  },
  B: {
    name: 'Blue',
    bg: 'bg-indigo-400',
    shadow: 'shadow-indigo-500/30',
    text: 'text-indigo-400',
    textBright: 'text-indigo-300',
    borderActive: 'border-indigo-500/50 ring-1 ring-indigo-400/30',
    wallBg: 'bg-indigo-400',
    wallBtn: 'bg-indigo-400/80 hover:bg-indigo-400 border-indigo-500/60',
    dotBg: 'bg-indigo-400/50',
    rgba: 'rgba(99, 102, 241,',
    ringRgba: 'rgba(129, 140, 248, 0.25)',
  },
  G: {
    name: 'Green',
    bg: 'bg-emerald-400',
    shadow: 'shadow-emerald-500/30',
    text: 'text-emerald-400',
    textBright: 'text-emerald-300',
    borderActive: 'border-emerald-500/50 ring-1 ring-emerald-400/30',
    wallBg: 'bg-emerald-400',
    wallBtn: 'bg-emerald-400/80 hover:bg-emerald-400 border-emerald-500/60',
    dotBg: 'bg-emerald-400/50',
    rgba: 'rgba(52, 211, 153,',
    ringRgba: 'rgba(110, 231, 183, 0.25)',
  },
  Y: {
    name: 'Yellow',
    bg: 'bg-amber-400',
    shadow: 'shadow-amber-500/30',
    text: 'text-amber-400',
    textBright: 'text-amber-300',
    borderActive: 'border-amber-500/50 ring-1 ring-amber-400/30',
    wallBg: 'bg-amber-400',
    wallBtn: 'bg-amber-400/80 hover:bg-amber-400 border-amber-500/60',
    dotBg: 'bg-amber-400/50',
    rgba: 'rgba(245, 158, 11,',
    ringRgba: 'rgba(252, 191, 73, 0.25)',
  },
};

export interface Pos {
  x: number;
  y: number;
}

export interface Cell {
  stone: PlayerColor | null;
  wallTop: PlayerColor | null;
  wallLeft: PlayerColor | null;
}

export type Phase = 'placing' | 'selecting' | 'moving' | 'walling' | 'finished';

export type WallSide = 'top' | 'bottom' | 'left' | 'right';

export interface WallAction {
  pos: Pos;
  side: WallSide;
}

export interface PlayerAction {
  from: Pos;
  to: Pos;
  wall: WallAction;
}

export interface UserIdentity {
  name: string;
  seed: number;
}

export type Handicaps = Partial<Record<PlayerColor, number>>;

export type AIDifficulty = 'beginner' | 'advanced' | 'expert';

export type PlayerType = 'human' | AIDifficulty;

export type GameMode = 'local' | 'online';

export interface GameState {
  board: Cell[][];
  boardSize: number;
  players: PlayerColor[];
  aiConfig: Partial<Record<PlayerColor, AIDifficulty>>;
  phase: Phase;
  currentPlayer: PlayerColor;
  selectedPiece: Pos | null;
  movedTo: Pos | null;
  stepsRemaining: number;
  stonesPlaced: number;
  scores: Partial<Record<PlayerColor, number>>;
  territories: Partial<Record<PlayerColor, Set<string>>>;
  neutralLocked: Set<string>;
  winner: PlayerColor | 'draw' | null;
  legalMoves: Pos[];
  legalWalls: WallAction[];
  turnTimeLimit: number;
  turnTimeRemaining: number;
  handicaps: Handicaps;
  history: GameSnapshot[];
  future: GameSnapshot[];
  userIdentities: Partial<Record<PlayerColor, UserIdentity>>;
  scoreHistory: Array<Partial<Record<PlayerColor, number>>>;
  influenceHistory: Array<Partial<Record<PlayerColor, number>>>;
  // Multiplayer fields
  mode: GameMode;
  gameId: string | null;
  localPlayer: PlayerColor | null;
}

export interface GameSnapshot {
  board: Cell[][];
  boardSize: number;
  players: PlayerColor[];
  aiConfig: Partial<Record<PlayerColor, AIDifficulty>>;
  phase: Phase;
  currentPlayer: PlayerColor;
  stonesPlaced: number;
  scores: Partial<Record<PlayerColor, number>>;
  scoreHistoryLength: number;
  influenceHistoryLength: number;
}

export function posKey(p: Pos): string {
  return `${p.x},${p.y}`;
}

export function parseKey(k: string): Pos {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
}
