export const STONES_PER_PLAYER = 4;
export const MAX_STEPS = 2;
export const TURN_TIME_SECONDS = 40;

export const VALID_BOARD_SIZES = [7] as const;
export const VALID_PLAYER_COUNTS = [2, 3, 4] as const;

export type PlayerColor = 'R' | 'B' | 'G' | 'Y';

export const PLAYER_COLORS: PlayerColor[] = ['R', 'B', 'G', 'Y'];

export const PLAYER_CONFIG: Record<PlayerColor, {
  /** Seat word used in copy, lowercase: "blue plays first" */
  name: string;
  displayName: string;
  /** Swatch / picker dot */
  bg: string;
  /** Stone fill (flat, no gloss) */
  stoneClass: string;
  /** Placed wall fill */
  wallClass: string;
  /** Wall placement affordance */
  wallBtn: string;
  /** Seat-coloured text */
  text: string;
  /** Raw CSS colour for inline styles / SVG (theme-aware var) */
  cssVar: string;
}> = {
  // Seat order is R, B, G, Y. Seat 1 is Prime Blue: against the bot you are
  // always seat 1, so blue = you in the common case. Seat 2 is ink.
  R: {
    name: 'blue',
    displayName: 'blue',
    bg: 'bg-prime',
    stoneClass: 'bg-prime',
    wallClass: 'bg-prime',
    wallBtn: 'bg-prime/70',
    text: 'text-prime',
    cssVar: 'var(--blue)',
  },
  B: {
    name: 'ink',
    displayName: 'ink',
    bg: 'bg-ink',
    stoneClass: 'bg-ink',
    wallClass: 'bg-ink',
    wallBtn: 'bg-ink/70',
    text: 'text-ink',
    cssVar: 'var(--ink)',
  },
  G: {
    name: 'salmon',
    displayName: 'salmon',
    bg: 'bg-seat-salmon',
    stoneClass: 'bg-seat-salmon',
    wallClass: 'bg-seat-salmon',
    wallBtn: 'bg-seat-salmon/70',
    text: 'text-seat-salmon',
    cssVar: 'var(--seat-salmon)',
  },
  Y: {
    name: 'forest',
    displayName: 'forest',
    bg: 'bg-seat-forest',
    stoneClass: 'bg-seat-forest',
    wallClass: 'bg-seat-forest',
    wallBtn: 'bg-seat-forest/70',
    text: 'text-seat-forest',
    cssVar: 'var(--seat-forest)',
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
  /** Only on redo-stack snapshots (created by UNDO): full copies of the
   *  analysis arrays at that moment. UNDO truncates the live arrays, so a
   *  later REDO cannot rebuild them from lengths alone. */
  scoreHistoryData?: Array<Partial<Record<PlayerColor, number>>>;
  influenceHistoryData?: Array<Partial<Record<PlayerColor, number>>>;
  boardHistoryData?: Cell[][][];
}

export function posKey(p: Pos): string {
  return `${p.x},${p.y}`;
}

export function parseKey(k: string): Pos {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
}
