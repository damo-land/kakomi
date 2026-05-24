import { Cell, PlayerColor, Handicaps, posKey } from '@/lib/types';
import { getPlayerStones, cloneBoard } from './board';
import { getLegalMoves } from './move';
import { getLegalWallActions } from './wall';
import { getTerritoryMap, getResolvedCells, calculateScores, getLargestTerritory } from './territory';

export function playerHasActions(board: Cell[][], player: PlayerColor): boolean {
  const stones = getPlayerStones(board, player);
  for (const stone of stones) {
    const moves = getLegalMoves(board, stone);
    for (const move of moves) {
      if (move.x === stone.x && move.y === stone.y) {
        if (getLegalWallActions(board, stone).length > 0) return true;
      } else {
        const tempBoard = cloneBoard(board);
        tempBoard[stone.y][stone.x].stone = null;
        tempBoard[move.y][move.x].stone = player;
        if (getLegalWallActions(tempBoard, move).length > 0) return true;
      }
    }
  }
  return false;
}

export function checkGameEnd(board: Cell[][], players: PlayerColor[]): boolean {
  const resolved = getResolvedCells(board);
  const size = board.length;

  // Every empty cell must be resolved (owned or sealed neutral)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone === null) {
        if (!resolved.has(posKey({ x, y }))) {
          return false;
        }
      }
    }
  }

  // Even if all cells are resolved, check if any player can still move
  // into territory that isn't their own (could change ownership)
  const anyCanAct = players.some(p => playerHasActions(board, p));
  if (anyCanAct) {
    const territories = getTerritoryMap(board, players);
    for (const player of players) {
      const stones = getPlayerStones(board, player);
      for (const stone of stones) {
        const moves = getLegalMoves(board, stone);
        for (const move of moves) {
          if (move.x === stone.x && move.y === stone.y) continue;
          const moveKey = posKey(move);
          if (!territories[player]?.has(moveKey)) {
            return false;
          }
        }
      }
    }
  }

  return true;
}

export function determineWinner(board: Cell[][], players: PlayerColor[], handicaps: Handicaps = {}): PlayerColor | 'draw' {
  const territories = getTerritoryMap(board, players);
  const scores = calculateScores(territories, players, handicaps);

  let maxScore = -1;
  let leaders: PlayerColor[] = [];

  for (const p of players) {
    const s = scores[p] ?? 0;
    if (s > maxScore) {
      maxScore = s;
      leaders = [p];
    } else if (s === maxScore) {
      leaders.push(p);
    }
  }

  if (leaders.length === 1) return leaders[0];

  // Tiebreak: largest single territory
  let maxLargest = -1;
  let tieLeaders: PlayerColor[] = [];

  for (const p of leaders) {
    const largest = getLargestTerritory(board, p);
    if (largest > maxLargest) {
      maxLargest = largest;
      tieLeaders = [p];
    } else if (largest === maxLargest) {
      tieLeaders.push(p);
    }
  }

  if (tieLeaders.length === 1) return tieLeaders[0];

  return 'draw';
}
