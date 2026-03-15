import { useReducer, useCallback } from 'react';
import {
  AIDifficulty,
  GameState,
  GameSnapshot,
  Handicap,
  Phase,
  PlayerAction,
  PlayerColor,
  Pos,
  UserIdentity,
  WallAction,
  PLAYER_COLORS,
  TURN_TIME_SECONDS,
} from '@/lib/types';
import { generateName, generateSeed } from '@/utils/names';
import { createEmptyBoard, cloneBoard, getInitialPlacements, getPlacementConfig, placingOrder, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { getTerritoryMap, calculateScores, floodRegions } from '@/utils/territory';
import { checkGameEnd, determineWinner, playerHasActions } from '@/utils/game';
import { computeInfluenceMap, countInfluence } from '@/lib/ai/influence';

type Action =
  | { type: 'PLACE_STONE'; pos: Pos }
  | { type: 'SELECT_PIECE'; pos: Pos }
  | { type: 'MOVE_TO'; pos: Pos }
  | { type: 'BUILD_WALL'; wall: WallAction }
  | { type: 'SKIP_MOVE' }
  | { type: 'DESELECT' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'RESET' }
  | { type: 'TICK_TIMER' }
  | { type: 'TIMEOUT' }
  | { type: 'NEW_GAME'; timeLimit: number; boardSize: number; playerCount: number; handicap: Handicap | null; aiPlayers: PlayerColor[]; aiDifficulty: AIDifficulty }
  | { type: 'AI_MOVE'; action: PlayerAction }
  | { type: 'AI_PLACE'; pos: Pos };

function createSnapshot(state: GameState): GameSnapshot {
  return {
    board: cloneBoard(state.board),
    boardSize: state.boardSize,
    players: [...state.players],
    aiPlayers: [...state.aiPlayers],
    aiDifficulty: state.aiDifficulty,
    phase: state.phase,
    currentPlayer: state.currentPlayer,
    stonesPlaced: state.stonesPlaced,
    scores: { ...state.scores },
    scoreHistoryLength: state.scoreHistory.length,
    influenceHistoryLength: state.influenceHistory.length,
  };
}

// Fixed seeds for initial state to avoid SSR/client hydration mismatch
const INITIAL_SEEDS: Record<PlayerColor, number> = { R: 42, B: 137, G: 256, Y: 789 };

function createInitialState(
  timeLimit: number = TURN_TIME_SECONDS,
  boardSize: number = 7,
  playerCount: number = 2,
  handicap: Handicap | null = null,
  aiPlayers: PlayerColor[] = ['B'],
  aiDifficulty: AIDifficulty = 'beginner',
  randomizeIdentities: boolean = false,
): GameState {
  const players = PLAYER_COLORS.slice(0, playerCount);
  const board = createEmptyBoard(boardSize);
  const initial = getInitialPlacements(boardSize, players);

  let stonesPlaced = 0;
  for (const player of players) {
    const positions = initial[player];
    if (positions) {
      for (const pos of positions) {
        board[pos.y][pos.x].stone = player;
        stonesPlaced++;
      }
    }
  }

  const emptyScores: Partial<Record<PlayerColor, number>> = {};
  const emptyTerritories: Partial<Record<PlayerColor, Set<string>>> = {};
  const identities: Partial<Record<PlayerColor, UserIdentity>> = {};
  for (const p of players) {
    emptyScores[p] = (handicap && handicap.player === p) ? handicap.points : 0;
    emptyTerritories[p] = new Set();
    const seed = randomizeIdentities ? generateSeed() : INITIAL_SEEDS[p];
    identities[p] = { name: generateName(seed), seed };
  }

  return {
    board,
    boardSize,
    players,
    aiPlayers,
    aiDifficulty,
    phase: 'placing',
    currentPlayer: 'R',
    selectedPiece: null,
    movedTo: null,
    stepsRemaining: 2,
    stonesPlaced,
    scores: emptyScores,
    territories: emptyTerritories,
    neutralLocked: new Set<string>(),
    winner: null,
    legalMoves: [],
    legalWalls: [],
    turnTimeLimit: timeLimit,
    turnTimeRemaining: timeLimit,
    handicap,
    history: [],
    future: [],
    userIdentities: identities,
    scoreHistory: [{ ...emptyScores }],
    influenceHistory: [{ ...emptyScores }],
  };
}

function updateTerritoryAndScores(state: GameState): void {
  state.territories = getTerritoryMap(state.board, state.players);
  state.scores = calculateScores(state.territories, state.players, state.handicap);

  // Compute neutral locked cells (regions with 0 border colors — walled off, no stones)
  const regions = floodRegions(state.board);
  const neutral = new Set<string>();
  for (const region of regions) {
    if (region.borderColors.size === 0) {
      for (const key of region.cells) {
        neutral.add(key);
      }
    }
  }
  state.neutralLocked = neutral;
}

function advanceTurn(state: GameState): void {
  const idx = state.players.indexOf(state.currentPlayer);
  const next = state.players[(idx + 1) % state.players.length];
  state.currentPlayer = next;
  state.selectedPiece = null;
  state.movedTo = null;
  state.stepsRemaining = 2;
  state.legalMoves = [];
  state.legalWalls = [];
  state.turnTimeRemaining = state.turnTimeLimit;

  // Record score snapshot for history chart
  state.scoreHistory = [...state.scoreHistory, { ...state.scores }];

  // Record influence-based territory estimate for chart
  const influenceMap = computeInfluenceMap(state.board, state.players);
  const influenceSnapshot: Partial<Record<PlayerColor, number>> = {};
  for (const p of state.players) {
    influenceSnapshot[p] = countInfluence(influenceMap, p);
  }
  state.influenceHistory = [...state.influenceHistory, influenceSnapshot];

  if (checkGameEnd(state.board, state.players)) {
    state.phase = 'finished';
    state.winner = determineWinner(state.board, state.players, state.handicap);
    updateTerritoryAndScores(state);
    return;
  }

  // Skip players who have no actions
  let checked = 0;
  while (!playerHasActions(state.board, state.currentPlayer) && checked < state.players.length) {
    const curIdx = state.players.indexOf(state.currentPlayer);
    state.currentPlayer = state.players[(curIdx + 1) % state.players.length];
    checked++;
  }

  if (checked >= state.players.length) {
    state.phase = 'finished';
    state.winner = determineWinner(state.board, state.players, state.handicap);
    updateTerritoryAndScores(state);
    return;
  }

  state.phase = 'selecting';
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function autoResolveTurn(state: GameState): GameState {
  const newState = {
    ...state,
    board: cloneBoard(state.board),
    history: [...state.history, createSnapshot(state)],
    future: [],
  };

  const player = newState.currentPlayer;

  if (newState.phase === 'selecting') {
    const stones = getPlayerStones(newState.board, player);
    const validStones: { stone: Pos; moves: Pos[]; }[] = [];

    for (const stone of stones) {
      const moves = getLegalMoves(newState.board, stone);
      const hasAction = moves.some(m => {
        if (m.x === stone.x && m.y === stone.y) {
          return getLegalWallActions(newState.board, stone).length > 0;
        }
        const tempBoard = cloneBoard(newState.board);
        tempBoard[stone.y][stone.x].stone = null;
        tempBoard[m.y][m.x].stone = player;
        return getLegalWallActions(tempBoard, m).length > 0;
      });
      if (hasAction) {
        validStones.push({ stone, moves });
      }
    }

    if (validStones.length === 0) {
      updateTerritoryAndScores(newState);
      advanceTurn(newState);
      return newState;
    }

    const chosen = pickRandom(validStones);
    const validMoves = chosen.moves.filter(m => {
      if (m.x === chosen.stone.x && m.y === chosen.stone.y) {
        return getLegalWallActions(newState.board, chosen.stone).length > 0;
      }
      const tempBoard = cloneBoard(newState.board);
      tempBoard[chosen.stone.y][chosen.stone.x].stone = null;
      tempBoard[m.y][m.x].stone = player;
      return getLegalWallActions(tempBoard, m).length > 0;
    });

    const move = pickRandom(validMoves);

    if (move.x !== chosen.stone.x || move.y !== chosen.stone.y) {
      newState.board[chosen.stone.y][chosen.stone.x].stone = null;
      newState.board[move.y][move.x].stone = player;
    }

    const walls = getLegalWallActions(newState.board, move);
    if (walls.length > 0) {
      placeWall(newState.board, pickRandom(walls), player);
    }

    updateTerritoryAndScores(newState);
    advanceTurn(newState);
  } else if (newState.phase === 'moving') {
    const pos = newState.selectedPiece!;
    const walls = getLegalWallActions(newState.board, pos);
    if (walls.length > 0) {
      placeWall(newState.board, pickRandom(walls), player);
    }

    newState.selectedPiece = null;
    newState.movedTo = null;
    updateTerritoryAndScores(newState);
    advanceTurn(newState);
  } else if (newState.phase === 'walling') {
    const walls = newState.legalWalls;
    if (walls.length > 0) {
      placeWall(newState.board, pickRandom(walls), player);
    }

    newState.legalWalls = [];
    updateTerritoryAndScores(newState);
    advanceTurn(newState);
  }

  return newState;
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'TICK_TIMER': {
      const activePhases: Phase[] = ['selecting', 'moving', 'walling'];
      if (!activePhases.includes(state.phase)) return state;
      if (state.turnTimeLimit === 0) return state;
      // Pause timer during AI turns
      if (state.aiPlayers.includes(state.currentPlayer)) return state;
      if (state.turnTimeRemaining <= 1) {
        return { ...state, turnTimeRemaining: 0 };
      }
      return { ...state, turnTimeRemaining: state.turnTimeRemaining - 1 };
    }

    case 'TIMEOUT': {
      const activePhases: Phase[] = ['selecting', 'moving', 'walling'];
      if (!activePhases.includes(state.phase)) return state;
      return autoResolveTurn(state);
    }

    case 'NEW_GAME': {
      return createInitialState(action.timeLimit, action.boardSize, action.playerCount, action.handicap, action.aiPlayers, action.aiDifficulty, true);
    }

    case 'PLACE_STONE': {
      const { pos } = action;
      if (state.phase !== 'placing') return state;
      if (state.board[pos.y][pos.x].stone !== null) return state;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
      };

      const order = placingOrder(newState.players, newState.boardSize);
      const { fixedPerPlayer } = getPlacementConfig(newState.boardSize, newState.players.length);
      const fixedStones = newState.players.length * fixedPerPlayer;
      const placeIndex = newState.stonesPlaced - fixedStones;
      if (placeIndex >= order.length) return state;

      const playerToPlace = order[placeIndex];
      if (playerToPlace !== state.currentPlayer) return state;

      newState.board[pos.y][pos.x].stone = playerToPlace;
      newState.stonesPlaced++;

      const nextPlaceIndex = newState.stonesPlaced - fixedStones;
      if (nextPlaceIndex >= order.length) {
        newState.phase = 'selecting';
        newState.currentPlayer = 'R';
        newState.turnTimeRemaining = newState.turnTimeLimit;
        updateTerritoryAndScores(newState);
      } else {
        newState.currentPlayer = order[nextPlaceIndex];
      }

      return newState;
    }

    case 'SELECT_PIECE': {
      const { pos } = action;
      if (state.phase !== 'selecting') return state;
      if (state.board[pos.y][pos.x].stone !== state.currentPlayer) return state;

      const moves = getLegalMoves(state.board, pos);
      const hasValidAction = moves.some(m => {
        if (m.x === pos.x && m.y === pos.y) {
          return getLegalWallActions(state.board, pos).length > 0;
        }
        const tempBoard = cloneBoard(state.board);
        tempBoard[pos.y][pos.x].stone = null;
        tempBoard[m.y][m.x].stone = state.currentPlayer;
        return getLegalWallActions(tempBoard, m).length > 0;
      });

      if (!hasValidAction) return state;

      return {
        ...state,
        phase: 'moving',
        selectedPiece: pos,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: moves,
        legalWalls: [],
      };
    }

    case 'MOVE_TO': {
      const { pos } = action;
      if (state.phase !== 'moving' || !state.selectedPiece) return state;

      const isLegal = state.legalMoves.some(m => m.x === pos.x && m.y === pos.y);
      if (!isLegal) return state;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
      };

      const from = newState.selectedPiece!;

      if (pos.x !== from.x || pos.y !== from.y) {
        newState.board[from.y][from.x].stone = null;
        newState.board[pos.y][pos.x].stone = state.currentPlayer;
      }

      newState.movedTo = pos;
      newState.phase = 'walling';
      newState.legalMoves = [];
      newState.legalWalls = getLegalWallActions(newState.board, pos);

      if (newState.legalWalls.length === 0) {
        updateTerritoryAndScores(newState);
        advanceTurn(newState);
      }

      return newState;
    }

    case 'BUILD_WALL': {
      const { wall } = action;
      if (state.phase !== 'walling') return state;

      const isLegal = state.legalWalls.some(
        w => w.pos.x === wall.pos.x && w.pos.y === wall.pos.y && w.side === wall.side
      );
      if (!isLegal) return state;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
      };

      placeWall(newState.board, wall, state.currentPlayer);
      newState.legalWalls = [];
      updateTerritoryAndScores(newState);
      advanceTurn(newState);

      return newState;
    }

    case 'SKIP_MOVE': {
      if (state.phase !== 'moving' || !state.selectedPiece) return state;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
      };

      newState.movedTo = newState.selectedPiece;
      newState.phase = 'walling';
      newState.legalMoves = [];
      newState.legalWalls = getLegalWallActions(newState.board, newState.selectedPiece!);

      return newState;
    }

    case 'DESELECT': {
      if (state.phase !== 'moving') return state;
      return {
        ...state,
        phase: 'selecting',
        selectedPiece: null,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: [],
        legalWalls: [],
      };
    }

    case 'UNDO': {
      if (state.history.length === 0) return state;
      const snapshot = state.history[state.history.length - 1];
      const newHistory = state.history.slice(0, -1);

      const emptyTerritories: Partial<Record<PlayerColor, Set<string>>> = {};
      for (const p of state.players) {
        emptyTerritories[p] = new Set();
      }

      const newState: GameState = {
        ...state,
        board: snapshot.board,
        boardSize: snapshot.boardSize,
        players: snapshot.players,
        aiPlayers: snapshot.aiPlayers,
        aiDifficulty: snapshot.aiDifficulty,
        phase: snapshot.phase,
        currentPlayer: snapshot.currentPlayer,
        stonesPlaced: snapshot.stonesPlaced,
        scores: snapshot.scores,
        selectedPiece: null,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: [],
        legalWalls: [],
        history: newHistory,
        future: [...state.future, createSnapshot(state)],
        winner: null,
        territories: emptyTerritories,
        neutralLocked: new Set<string>(),
        turnTimeRemaining: state.turnTimeLimit,
        scoreHistory: state.scoreHistory.slice(0, snapshot.scoreHistoryLength),
        influenceHistory: state.influenceHistory.slice(0, snapshot.influenceHistoryLength),
      };

      updateTerritoryAndScores(newState);
      return newState;
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const snapshot = state.future[state.future.length - 1];
      const newFuture = state.future.slice(0, -1);

      const emptyTerritories: Partial<Record<PlayerColor, Set<string>>> = {};
      for (const p of state.players) {
        emptyTerritories[p] = new Set();
      }

      const newState: GameState = {
        ...state,
        board: snapshot.board,
        boardSize: snapshot.boardSize,
        players: snapshot.players,
        aiPlayers: snapshot.aiPlayers,
        aiDifficulty: snapshot.aiDifficulty,
        phase: snapshot.phase,
        currentPlayer: snapshot.currentPlayer,
        stonesPlaced: snapshot.stonesPlaced,
        scores: snapshot.scores,
        selectedPiece: null,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: [],
        legalWalls: [],
        history: [...state.history, createSnapshot(state)],
        future: newFuture,
        winner: null,
        territories: emptyTerritories,
        neutralLocked: new Set<string>(),
        turnTimeRemaining: state.turnTimeLimit,
        scoreHistory: state.scoreHistory.slice(0, snapshot.scoreHistoryLength),
        influenceHistory: state.influenceHistory.slice(0, snapshot.influenceHistoryLength),
      };

      updateTerritoryAndScores(newState);
      return newState;
    }

    case 'AI_MOVE': {
      if (state.phase !== 'selecting') return state;
      if (!state.aiPlayers.includes(state.currentPlayer)) return state;

      const { from, to, wall } = action.action;
      const player = state.currentPlayer;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
      };

      // Apply move
      if (to.x !== from.x || to.y !== from.y) {
        newState.board[from.y][from.x].stone = null;
        newState.board[to.y][to.x].stone = player;
      }

      // Apply wall
      placeWall(newState.board, wall, player);

      updateTerritoryAndScores(newState);
      advanceTurn(newState);

      return newState;
    }

    case 'AI_PLACE': {
      if (state.phase !== 'placing') return state;
      if (!state.aiPlayers.includes(state.currentPlayer)) return state;

      const { pos } = action;
      if (state.board[pos.y][pos.x].stone !== null) return state;

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
      };

      const order = placingOrder(newState.players, newState.boardSize);
      const { fixedPerPlayer } = getPlacementConfig(newState.boardSize, newState.players.length);
      const fixedStones = newState.players.length * fixedPerPlayer;
      const placeIndex = newState.stonesPlaced - fixedStones;
      if (placeIndex >= order.length) return state;

      const playerToPlace = order[placeIndex];
      if (playerToPlace !== state.currentPlayer) return state;

      newState.board[pos.y][pos.x].stone = playerToPlace;
      newState.stonesPlaced++;

      const nextPlaceIndex = newState.stonesPlaced - fixedStones;
      if (nextPlaceIndex >= order.length) {
        newState.phase = 'selecting';
        newState.currentPlayer = 'R';
        newState.turnTimeRemaining = newState.turnTimeLimit;
        updateTerritoryAndScores(newState);
      } else {
        newState.currentPlayer = order[nextPlaceIndex];
      }

      return newState;
    }

    case 'RESET': {
      return createInitialState(state.turnTimeLimit, state.boardSize, state.players.length, state.handicap, state.aiPlayers, state.aiDifficulty, true);
    }

    default:
      return state;
  }
}

export function useGameStore() {
  const [state, dispatch] = useReducer(reducer, undefined, () => createInitialState());

  const placeStone = useCallback((pos: Pos) => dispatch({ type: 'PLACE_STONE', pos }), []);
  const selectPiece = useCallback((pos: Pos) => dispatch({ type: 'SELECT_PIECE', pos }), []);
  const moveTo = useCallback((pos: Pos) => dispatch({ type: 'MOVE_TO', pos }), []);
  const buildWall = useCallback((wall: WallAction) => dispatch({ type: 'BUILD_WALL', wall }), []);
  const skipMove = useCallback(() => dispatch({ type: 'SKIP_MOVE' }), []);
  const deselect = useCallback(() => dispatch({ type: 'DESELECT' }), []);
  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const redo = useCallback(() => dispatch({ type: 'REDO' }), []);
  const reset = useCallback(() => dispatch({ type: 'RESET' }), []);
  const tickTimer = useCallback(() => dispatch({ type: 'TICK_TIMER' }), []);
  const timeout = useCallback(() => dispatch({ type: 'TIMEOUT' }), []);
  const newGame = useCallback((timeLimit: number, boardSize: number, playerCount: number, handicap: Handicap | null, aiPlayers: PlayerColor[] = [], aiDifficulty: AIDifficulty = 'beginner') =>
    dispatch({ type: 'NEW_GAME', timeLimit, boardSize, playerCount, handicap, aiPlayers, aiDifficulty }), []);
  const aiMove = useCallback((action: import('@/lib/types').PlayerAction) =>
    dispatch({ type: 'AI_MOVE', action }), []);
  const aiPlace = useCallback((pos: Pos) =>
    dispatch({ type: 'AI_PLACE', pos }), []);

  return {
    state,
    placeStone,
    selectPiece,
    moveTo,
    buildWall,
    skipMove,
    deselect,
    undo,
    redo,
    reset,
    tickTimer,
    timeout,
    newGame,
    aiMove,
    aiPlace,
  };
}
