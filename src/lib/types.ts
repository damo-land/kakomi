export const STONES_PER_PLAYER = 4;
export const MAX_STEPS = 2;
export const TURN_TIME_SECONDS = 90;

export const VALID_BOARD_SIZES = [7] as const;
export const VALID_PLAYER_COUNTS = [2, 3, 4] as const;

export type PlayerColor = 'R' | 'B' | 'G' | 'Y';

export const PLAYER_COLORS: PlayerColor[] = ['R', 'B', 'G', 'Y'];

export const PLAYER_CONFIG: Record<PlayerColor, {
  name: string;
  displayName: string;
  kanji: string;
  bg: string;
  stoneClass: string;
  wallClass: string;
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
    name: 'Vermilion',
    displayName: 'Vermilion',
    kanji: '朱',
    bg: 'bg-rose-400',
    stoneClass: 'bg-p-vermilion',
    wallClass: 'bg-p-vermilion',
    shadow: 'shadow-rose-500/30',
    text: 'text-p-vermilion',
    textBright: 'text-rose-300',
    borderActive: 'border-p-vermilion/50 ring-1 ring-p-vermilion/30',
    wallBg: 'bg-p-vermilion',
    wallBtn: 'bg-p-vermilion/80 hover:bg-p-vermilion border-p-vermilion/60',
    dotBg: 'bg-p-vermilion/50',
    rgba: 'oklch(0.64 0.175 25 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  B: {
    name: 'Indigo',
    displayName: 'Indigo',
    kanji: '藍',
    bg: 'bg-indigo-400',
    stoneClass: 'bg-p-indigo',
    wallClass: 'bg-p-indigo',
    shadow: 'shadow-indigo-500/30',
    text: 'text-p-indigo',
    textBright: 'text-indigo-300',
    borderActive: 'border-p-indigo/50 ring-1 ring-p-indigo/30',
    wallBg: 'bg-p-indigo',
    wallBtn: 'bg-p-indigo/80 hover:bg-p-indigo border-p-indigo/60',
    dotBg: 'bg-p-indigo/50',
    rgba: 'oklch(0.58 0.160 265 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  G: {
    name: 'Moss',
    displayName: 'Moss',
    kanji: '苔',
    bg: 'bg-emerald-400',
    stoneClass: 'bg-p-moss',
    wallClass: 'bg-p-moss',
    shadow: 'shadow-emerald-500/30',
    text: 'text-p-moss',
    textBright: 'text-emerald-300',
    borderActive: 'border-p-moss/50 ring-1 ring-p-moss/30',
    wallBg: 'bg-p-moss',
    wallBtn: 'bg-p-moss/80 hover:bg-p-moss border-p-moss/60',
    dotBg: 'bg-p-moss/50',
    rgba: 'oklch(0.62 0.120 155 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
  },
  Y: {
    name: 'Amber',
    displayName: 'Amber',
    kanji: '琥',
    bg: 'bg-amber-400',
    stoneClass: 'bg-p-amber',
    wallClass: 'bg-p-amber',
    shadow: 'shadow-amber-500/30',
    text: 'text-p-amber',
    textBright: 'text-amber-300',
    borderActive: 'border-p-amber/50 ring-1 ring-p-amber/30',
    wallBg: 'bg-p-amber',
    wallBtn: 'bg-p-amber/80 hover:bg-p-amber border-p-amber/60',
    dotBg: 'bg-p-amber/50',
    rgba: 'oklch(0.72 0.140 75 /',
    ringRgba: 'oklch(0.78 0.100 78 / 0.35)',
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

export interface MoveLogEntry {
  player: PlayerColor;
  from: Pos;
  to: Pos;
  wall: WallAction;
}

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
  moveLog: MoveLogEntry[];
  userIdentities: Partial<Record<PlayerColor, UserIdentity>>;
  scoreHistory: Array<Partial<Record<PlayerColor, number>>>;
  influenceHistory: Array<Partial<Record<PlayerColor, number>>>;
  boardHistory: Cell[][][];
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
  boardHistoryLength: number;
  moveLog: MoveLogEntry[];
}

export function posKey(p: Pos): string {
  return `${p.x},${p.y}`;
}

export function parseKey(k: string): Pos {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
}
