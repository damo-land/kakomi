import { useReducer, useCallback, useMemo } from 'react';
import {
  AIDifficulty,
  GameState,
  GameSnapshot,
  Handicaps,
  MoveLogEntry,
  Phase,
  PlayerAction,
  PlayerColor,
  Pos,
  UserIdentity,
  WallAction,
  TURN_TIME_SECONDS,
} from '@/lib/types';
import { generateName, generateSeed } from '@/utils/names';
import { createEmptyBoard, cloneBoard, getInitialPlacements, getPlacementConfig, placingOrder, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { getTerritoryMap, calculateScores, floodRegions } from '@/utils/territory';
import { checkGameEnd, determineWinner, playerHasActions } from '@/utils/game';
import { analyzeRegions, computePlayerRegionalValue } from '@/lib/ai/influence';
import { classifyMove, deserializeAction } from '@/lib/multiplayer/serialization';
import type { SerializedMove } from '@/lib/supabase/types';

type Action =
  | { type: 'PLACE_STONE'; pos: Pos }
  | { type: 'SELECT_PIECE'; pos: Pos }
  | { type: 'MOVE_TO'; pos: Pos }
  | { type: 'BUILD_WALL'; wall: WallAction }
  | { type: 'DESELECT' }
  | { type: 'RESELECT_PIECE'; pos: Pos }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'RESET' }
  | { type: 'TICK_TIMER' }
  | { type: 'TIMEOUT' }
  | { type: 'NEW_GAME'; timeLimit: number; boardSize: number; players: PlayerColor[]; handicaps: Handicaps; aiConfig: Partial<Record<PlayerColor, AIDifficulty>> }
  | { type: 'AI_MOVE'; action: PlayerAction }
  | { type: 'AI_PLACE'; pos: Pos }
  | { type: 'SET_GAME_ID'; gameId: string }
  | { type: 'REMOTE_ACTION'; action: PlayerAction }
  | { type: 'REMOTE_PLACE'; pos: Pos }
  | { type: 'RESIGN'; player: PlayerColor }
  /** Replace the whole state with a saved local game (see LocalGameProvider). */
  | { type: 'HYDRATE'; state: GameState }
  | { type: 'SET_ONLINE_GAME'; gameId: string; localPlayer: PlayerColor; boardSize: number; timeLimit: number; players: PlayerColor[]; handicaps: Handicaps; identities?: Partial<Record<PlayerColor, UserIdentity>> };

/**
 * After the snake-draft placement phase ends, the player who placed last
 * had the placement advantage (consecutive picks). The other player
 * moves first to compensate.
 */
function firstMoverAfterPlacement(players: PlayerColor[], boardSize: number): PlayerColor {
  const order = placingOrder(players, boardSize);
  if (order.length === 0) return players[0];
  const lastPlacer = order[order.length - 1];
  const lastPlacerIdx = players.indexOf(lastPlacer);
  return players[(lastPlacerIdx + 1) % players.length];
}

function createSnapshot(state: GameState): GameSnapshot {
  return {
    board: cloneBoard(state.board),
    boardSize: state.boardSize,
    players: [...state.players],
    aiConfig: { ...state.aiConfig },
    phase: state.phase,
    currentPlayer: state.currentPlayer,
    stonesPlaced: state.stonesPlaced,
    scores: { ...state.scores },
    scoreHistoryLength: state.scoreHistory.length,
    influenceHistoryLength: state.influenceHistory.length,
    boardHistoryLength: state.boardHistory.length,
    moveLog: [...state.moveLog],
  };
}

// Fixed seeds for initial state to avoid SSR/client hydration mismatch
const INITIAL_SEEDS: Record<PlayerColor, number> = { R: 42, B: 137, G: 256, Y: 789 };

export function createInitialState(
  timeLimit: number = TURN_TIME_SECONDS,
  boardSize: number = 7,
  players: PlayerColor[] = ['R', 'B'],
  handicaps: Handicaps = {},
  aiConfig: Partial<Record<PlayerColor, AIDifficulty>> = { B: 'advanced' },
  randomizeIdentities: boolean = false,
): GameState {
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
    emptyScores[p] = handicaps[p] ?? 0;
    emptyTerritories[p] = new Set();
    const seed = randomizeIdentities ? generateSeed() : INITIAL_SEEDS[p];
    identities[p] = { name: generateName(seed), seed };
  }

  return {
    board,
    boardSize,
    players,
    aiConfig,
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
    handicaps,
    history: [],
    future: [],
    moveLog: [],
    userIdentities: identities,
    scoreHistory: [{ ...emptyScores }],
    influenceHistory: [{ ...emptyScores }],
    boardHistory: [board.map(row => row.map(c => ({ ...c })))],
    mode: 'local',
    gameId: null,
    localPlayer: null,
  };
}

function updateTerritoryAndScores(state: GameState): void {
  state.territories = getTerritoryMap(state.board, state.players);
  state.scores = calculateScores(state.territories, state.players, state.handicaps);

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
  state.boardHistory = [...state.boardHistory, cloneBoard(state.board)];

  // Record regional-control-based territory estimate for chart
  const regionAnalyses = analyzeRegions(state.board, state.players);
  const influenceSnapshot: Partial<Record<PlayerColor, number>> = {};
  for (const p of state.players) {
    influenceSnapshot[p] = Math.round(computePlayerRegionalValue(regionAnalyses, p));
  }
  state.influenceHistory = [...state.influenceHistory, influenceSnapshot];

  if (checkGameEnd(state.board, state.players)) {
    state.phase = 'finished';
    state.winner = determineWinner(state.board, state.players, state.handicaps);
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
    state.winner = determineWinner(state.board, state.players, state.handicaps);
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

export function gameReducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'TICK_TIMER': {
      const activePhases: Phase[] = ['selecting', 'moving', 'walling'];
      if (!activePhases.includes(state.phase)) return state;
      if (state.turnTimeLimit === 0) return state;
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
      return createInitialState(action.timeLimit, action.boardSize, action.players, action.handicaps, action.aiConfig, true);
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
        newState.currentPlayer = firstMoverAfterPlacement(newState.players, newState.boardSize);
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
      // Only include destinations that actually have a legal wall to place after the move.
      // Filtering here prevents the player from clicking a destination with no walls,
      // which would auto-advance the turn without a broadcast (online desync) or log entry.
      const validMoves = moves.filter(m => {
        if (m.x === pos.x && m.y === pos.y) {
          return getLegalWallActions(state.board, pos).length > 0;
        }
        const tempBoard = cloneBoard(state.board);
        tempBoard[pos.y][pos.x].stone = null;
        tempBoard[m.y][m.x].stone = state.currentPlayer;
        return getLegalWallActions(tempBoard, m).length > 0;
      });

      if (validMoves.length === 0) return state;

      return {
        ...state,
        phase: 'moving',
        selectedPiece: pos,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: validMoves,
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

      // Record the completed move
      const logEntry: MoveLogEntry = {
        player: state.currentPlayer,
        from: state.selectedPiece!,
        to: state.movedTo!,
        wall,
      };

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        moveLog: [...state.moveLog, logEntry],
      };

      placeWall(newState.board, wall, state.currentPlayer);
      newState.legalWalls = [];
      updateTerritoryAndScores(newState);
      advanceTurn(newState);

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

    case 'RESELECT_PIECE': {
      const { pos } = action;
      if (state.phase !== 'moving') return state;
      if (state.board[pos.y][pos.x].stone !== state.currentPlayer) return state;

      const moves = getLegalMoves(state.board, pos);
      const validMoves = moves.filter(m => {
        if (m.x === pos.x && m.y === pos.y) {
          return getLegalWallActions(state.board, pos).length > 0;
        }
        const tempBoard = cloneBoard(state.board);
        tempBoard[pos.y][pos.x].stone = null;
        tempBoard[m.y][m.x].stone = state.currentPlayer;
        return getLegalWallActions(tempBoard, m).length > 0;
      });

      if (validMoves.length === 0) return state;

      return {
        ...state,
        phase: 'moving',
        selectedPiece: pos,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: validMoves,
        legalWalls: [],
      };
    }

    case 'UNDO': {
      if (state.history.length === 0) return state;

      // Push current state to future for redo. Carry full copies of the
      // analysis arrays: this undo truncates the live ones, and redo cannot
      // re-extend them from lengths alone.
      const future = [...state.future, {
        ...createSnapshot(state),
        scoreHistoryData: [...state.scoreHistory],
        influenceHistoryData: [...state.influenceHistory],
        boardHistoryData: [...state.boardHistory],
      }];

      // Pop snapshots, skipping consecutive AI turns (selecting or placing) at the end
      // of history. This ensures a single undo always lands on a human player's turn.
      let historyArr = state.history;
      let snapshot = historyArr[historyArr.length - 1];
      historyArr = historyArr.slice(0, -1);

      while (
        historyArr.length > 0 &&
        snapshot.aiConfig[snapshot.currentPlayer] !== undefined &&
        (snapshot.phase === 'selecting' || snapshot.phase === 'placing')
      ) {
        snapshot = historyArr[historyArr.length - 1];
        historyArr = historyArr.slice(0, -1);
      }

      // Mid-turn snapshots (phase 'moving') lack selectedPiece info; restore as 'selecting'
      // so the player can re-select their stone from a clean state.
      const restoredPhase = (snapshot.phase === 'moving' || snapshot.phase === 'walling')
        ? 'selecting'
        : snapshot.phase;

      const emptyTerritories: Partial<Record<PlayerColor, Set<string>>> = {};
      for (const p of state.players) {
        emptyTerritories[p] = new Set();
      }

      const newState: GameState = {
        ...state,
        board: snapshot.board,
        boardSize: snapshot.boardSize,
        players: snapshot.players,
        aiConfig: snapshot.aiConfig,
        phase: restoredPhase,
        currentPlayer: snapshot.currentPlayer,
        stonesPlaced: snapshot.stonesPlaced,
        scores: snapshot.scores,
        selectedPiece: null,
        movedTo: null,
        stepsRemaining: 2,
        legalMoves: [],
        legalWalls: [],
        history: historyArr,
        future,
        moveLog: snapshot.moveLog,
        winner: null,
        territories: emptyTerritories,
        neutralLocked: new Set<string>(),
        // Undoing within your own turn (moving/walling → back to selecting)
        // keeps the running clock; a refill there would be free thinking time.
        // Undoing a completed turn starts the turn over: full clock.
        turnTimeRemaining:
          snapshot.currentPlayer === state.currentPlayer &&
          (state.phase === 'moving' || state.phase === 'walling')
            ? state.turnTimeRemaining
            : state.turnTimeLimit,
        scoreHistory: state.scoreHistory.slice(0, snapshot.scoreHistoryLength),
        influenceHistory: state.influenceHistory.slice(0, snapshot.influenceHistoryLength),
        boardHistory: state.boardHistory.slice(0, snapshot.boardHistoryLength),
      };

      updateTerritoryAndScores(newState);
      return newState;
    }

    case 'REDO': {
      // Note: if the undo was pressed during a bot's turn, the redo snapshot
      // is the position with the bot to move — the bot re-thinks from there
      // and may choose a different reply. Snapshots store positions, not the
      // bot's (not-yet-made) choice; this is inherent and intended.
      if (state.future.length === 0) return state;
      const snapshot = state.future[state.future.length - 1];
      const newFuture = state.future.slice(0, -1);

      const emptyTerritories: Partial<Record<PlayerColor, Set<string>>> = {};
      for (const p of state.players) {
        emptyTerritories[p] = new Set();
      }

      // Mid-turn snapshots lack selectedPiece/legalWalls; restore as 'selecting'
      const restoredPhase = (snapshot.phase === 'moving' || snapshot.phase === 'walling')
        ? 'selecting'
        : snapshot.phase;

      const newState: GameState = {
        ...state,
        board: snapshot.board,
        boardSize: snapshot.boardSize,
        players: snapshot.players,
        aiConfig: snapshot.aiConfig,
        phase: restoredPhase,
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
        moveLog: snapshot.moveLog,
        winner: null,
        territories: emptyTerritories,
        neutralLocked: new Set<string>(),
        turnTimeRemaining: state.turnTimeLimit,
        // Prefer the full copies carried by the undo that created this
        // snapshot; the live arrays were truncated and can't be re-extended.
        scoreHistory: (snapshot.scoreHistoryData ?? state.scoreHistory).slice(0, snapshot.scoreHistoryLength),
        influenceHistory: (snapshot.influenceHistoryData ?? state.influenceHistory).slice(0, snapshot.influenceHistoryLength),
        boardHistory: (snapshot.boardHistoryData ?? state.boardHistory).slice(0, snapshot.boardHistoryLength),
      };

      updateTerritoryAndScores(newState);
      return newState;
    }

    case 'AI_MOVE': {
      if (state.phase !== 'selecting') return state;
      if (state.aiConfig[state.currentPlayer] === undefined) return state;

      const { from, to, wall } = action.action;
      const player = state.currentPlayer;

      const aiLogEntry: MoveLogEntry = { player, from, to, wall };

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
        moveLog: [...state.moveLog, aiLogEntry],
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
      if (state.aiConfig[state.currentPlayer] === undefined) return state;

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
        newState.currentPlayer = firstMoverAfterPlacement(newState.players, newState.boardSize);
        newState.turnTimeRemaining = newState.turnTimeLimit;
        updateTerritoryAndScores(newState);
      } else {
        newState.currentPlayer = order[nextPlaceIndex];
      }

      return newState;
    }

    case 'RESET': {
      return createInitialState(state.turnTimeLimit, state.boardSize, [...state.players], state.handicaps, { ...state.aiConfig }, true);
    }

    case 'SET_GAME_ID': {
      return { ...state, gameId: action.gameId };
    }

    case 'SET_ONLINE_GAME': {
      const newState = createInitialState(
        action.timeLimit,
        action.boardSize,
        action.players,
        action.handicaps,
        {},
        true,
      );
      newState.mode = 'online';
      newState.gameId = action.gameId;
      newState.localPlayer = action.localPlayer;
      if (action.identities) {
        newState.userIdentities = { ...newState.userIdentities, ...action.identities };
      }
      return newState;
    }

    case 'REMOTE_ACTION': {
      // Apply a remote player's complete action (same logic as AI_MOVE but for remote players)
      if (state.phase !== 'selecting') return state;

      const { from, to, wall } = action.action;
      const player = state.currentPlayer;

      const remoteLogEntry: MoveLogEntry = { player, from, to, wall };

      const newState = {
        ...state,
        board: cloneBoard(state.board),
        history: [...state.history, createSnapshot(state)],
        future: [],
        moveLog: [...state.moveLog, remoteLogEntry],
      };

      if (to.x !== from.x || to.y !== from.y) {
        newState.board[from.y][from.x].stone = null;
        newState.board[to.y][to.x].stone = player;
      }

      placeWall(newState.board, wall, player);
      updateTerritoryAndScores(newState);
      advanceTurn(newState);

      return newState;
    }

    case 'REMOTE_PLACE': {
      if (state.phase !== 'placing') return state;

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

      newState.board[pos.y][pos.x].stone = playerToPlace;
      newState.stonesPlaced++;

      const nextPlaceIndex = newState.stonesPlaced - fixedStones;
      if (nextPlaceIndex >= order.length) {
        newState.phase = 'selecting';
        newState.currentPlayer = firstMoverAfterPlacement(newState.players, newState.boardSize);
        newState.turnTimeRemaining = newState.turnTimeLimit;
        updateTerritoryAndScores(newState);
      } else {
        newState.currentPlayer = order[nextPlaceIndex];
      }

      return newState;
    }

    case 'HYDRATE': {
      return action.state;
    }

    case 'RESIGN': {
      if (state.phase === 'finished') return state;
      const remaining = state.players.filter(p => p !== action.player);
      return {
        ...state,
        phase: 'finished',
        winner: remaining.length === 1 ? remaining[0] : determineWinner(state.board, remaining, state.handicaps),
      };
    }

    default:
      return state;
  }
}

/**
 * Rebuild an online match from its stored moves (every player's, ours too),
 * starting from the freshly set-up online state. Used when a player opens a
 * match that is already under way: before this, a returning player started
 * from an empty board and lost their own moves.
 *
 * Moves are stored per player with a per-player `turn`, not in global order,
 * so the replay follows the game itself: it always takes the next move of
 * whoever must act now (the placer during placement, otherwise the current
 * player). A resign can come from anyone at any time; it is applied when the
 * player to act has nothing further, which is the only way it can appear.
 *
 * Returns the rebuilt state and, per player, the highest `turn` actually
 * applied. Callers seed their receive counters from that, not from the
 * highest stored turn: if the replay stalls on a move that can't apply yet
 * (a late write), the moves after it must stay eligible for live recovery.
 */
export function replayMoves(
  start: GameState,
  moves: SerializedMove[],
): { state: GameState; applied: Partial<Record<PlayerColor, number>> } {
  const queues = new Map<PlayerColor, SerializedMove[]>();
  for (const m of moves) {
    const p = m.player as PlayerColor;
    if (!start.players.includes(p)) continue;
    if (!queues.has(p)) queues.set(p, []);
    queues.get(p)!.push(m);
  }
  // Same turn: the real move first, a resign after it.
  const rank = (m: SerializedMove) => (classifyMove(m) === 'resign' ? 1 : 0);
  for (const q of queues.values()) q.sort((a, b) => a.turn - b.turn || rank(a) - rank(b));

  const applied: Partial<Record<PlayerColor, number>> = {};
  let state = start;

  const actor = (st: GameState): PlayerColor | null => {
    if (st.phase !== 'placing') return st.currentPlayer;
    const order = placingOrder(st.players, st.boardSize);
    const { fixedPerPlayer } = getPlacementConfig(st.boardSize, st.players.length);
    const index = st.stonesPlaced - st.players.length * fixedPerPlayer;
    return index >= 0 && index < order.length ? order[index] : null;
  };

  for (let step = 0; step <= moves.length; step++) {
    if (state.phase === 'finished') break;
    const p = actor(state);
    const q = p ? queues.get(p) : undefined;
    const next = q?.[0];

    if (next && classifyMove(next) !== 'resign') {
      // Each player's turns count up from 0 with no gaps. A gap means a move
      // never reached storage (yet): stop rather than apply a later move in
      // the wrong position.
      if (next.turn !== (applied[p!] ?? -1) + 1) break;
      const before = state;
      state = classifyMove(next) === 'placement'
        ? gameReducer(state, { type: 'REMOTE_PLACE', pos: { x: next.from[0], y: next.from[1] } })
        : gameReducer(state, { type: 'REMOTE_ACTION', action: deserializeAction(next) });
      if (state === before) break; // can't apply yet: leave the rest to live recovery
      q!.shift();
      applied[p!] = next.turn;
      continue;
    }

    const resigner = state.players.find(pl => {
      const head = queues.get(pl)?.[0];
      return head !== undefined && classifyMove(head) === 'resign';
    });
    if (!resigner) break;
    const entry = queues.get(resigner)!.shift()!;
    state = gameReducer(state, { type: 'RESIGN', player: resigner });
    applied[resigner] = entry.turn;
  }

  return { state, applied };
}

export type GameStoreReturn = ReturnType<typeof useGameStoreLocal>;

export function useGameStoreLocal() {
  const [state, dispatch] = useReducer(gameReducer, undefined, () => createInitialState());

  const placeStone = useCallback((pos: Pos) => dispatch({ type: 'PLACE_STONE', pos }), []);
  const selectPiece = useCallback((pos: Pos) => dispatch({ type: 'SELECT_PIECE', pos }), []);
  const moveTo = useCallback((pos: Pos) => dispatch({ type: 'MOVE_TO', pos }), []);
  const buildWall = useCallback((wall: WallAction) => dispatch({ type: 'BUILD_WALL', wall }), []);
  const deselect = useCallback(() => dispatch({ type: 'DESELECT' }), []);
  const reselectPiece = useCallback((pos: Pos) => dispatch({ type: 'RESELECT_PIECE', pos }), []);
  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const redo = useCallback(() => dispatch({ type: 'REDO' }), []);
  const reset = useCallback(() => dispatch({ type: 'RESET' }), []);
  const tickTimer = useCallback(() => dispatch({ type: 'TICK_TIMER' }), []);
  const timeout = useCallback(() => dispatch({ type: 'TIMEOUT' }), []);
  const newGame = useCallback((timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) =>
    dispatch({ type: 'NEW_GAME', timeLimit, boardSize, players, handicaps, aiConfig }), []);
  const aiMove = useCallback((action: import('@/lib/types').PlayerAction) =>
    dispatch({ type: 'AI_MOVE', action }), []);
  const aiPlace = useCallback((pos: Pos) =>
    dispatch({ type: 'AI_PLACE', pos }), []);
  const setGameId = useCallback((gameId: string) =>
    dispatch({ type: 'SET_GAME_ID', gameId }), []);
  const setOnlineGame = useCallback((gameId: string, localPlayer: PlayerColor, boardSize: number, timeLimit: number, players: PlayerColor[], handicaps: Handicaps, identities?: Partial<Record<PlayerColor, UserIdentity>>) =>
    dispatch({ type: 'SET_ONLINE_GAME', gameId, localPlayer, boardSize, timeLimit, players, handicaps, identities }), []);
  const remoteAction = useCallback((action: PlayerAction) =>
    dispatch({ type: 'REMOTE_ACTION', action }), []);
  const remotePlace = useCallback((pos: Pos) =>
    dispatch({ type: 'REMOTE_PLACE', pos }), []);
  const resign = useCallback((player: PlayerColor) =>
    dispatch({ type: 'RESIGN', player }), []);

  // Memoised so context consumers only re-render when the state changes
  // (every callback above is stable).
  return useMemo(() => ({
    state,
    dispatch,
    placeStone,
    selectPiece,
    moveTo,
    buildWall,
    deselect,
    reselectPiece,
    undo,
    redo,
    reset,
    tickTimer,
    timeout,
    newGame,
    aiMove,
    aiPlace,
    setGameId,
    setOnlineGame,
    remoteAction,
    remotePlace,
    resign,
  }), [state, placeStone, selectPiece, moveTo, buildWall, deselect, reselectPiece, undo, redo, reset, tickTimer, timeout, newGame, aiMove, aiPlace, setGameId, setOnlineGame, remoteAction, remotePlace, resign]);
}
