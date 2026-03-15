'use client';

import { GameState, PlayerColor, PLAYER_CONFIG } from '@/lib/types';
import { placingOrder, getPlacementConfig } from '@/utils/board';

interface GameInfoProps {
  state: GameState;
  onUndo: () => void;
  onRedo: () => void;
  onNewGame: () => void;
  isAIThinking?: boolean;
}

function phaseText(state: GameState): string {
  switch (state.phase) {
    case 'placing': return 'Placement phase';
    case 'selecting': return 'Action phase';
    case 'moving': return 'Move piece';
    case 'walling': return 'Place wall';
    case 'finished':
      if (state.winner === 'draw') return 'Draw!';
      return `${PLAYER_CONFIG[state.winner as PlayerColor].name} Wins!`;
  }
}

function placementInfo(state: GameState): string | null {
  if (state.phase !== 'placing') return null;
  const order = placingOrder(state.players, state.boardSize);
  const { fixedPerPlayer } = getPlacementConfig(state.boardSize, state.players.length);
  const fixedStones = state.players.length * fixedPerPlayer;
  const placeIndex = state.stonesPlaced - fixedStones;
  if (placeIndex >= order.length) return null;
  return `${PLAYER_CONFIG[order[placeIndex]].name}: place a stone on any empty cell`;
}

export function GameInfo({ state, onUndo, onRedo, onNewGame, isAIThinking }: GameInfoProps) {
  const phase = phaseText(state);
  const isActionPhase = state.phase !== 'placing' && state.phase !== 'finished';

  const timerDisplay = isActionPhase && state.turnTimeLimit > 0
    ? `${state.turnTimeRemaining}s`
    : null;

  const turnIndicator = isActionPhase
    ? PLAYER_CONFIG[state.currentPlayer].text
    : 'text-zinc-400';

  return (
    <>
      {/* Top bar */}
      <div className="w-full flex justify-between items-center">
        <div className="flex gap-1.5 items-center">
          <button
            onClick={onUndo}
            disabled={state.history.length === 0}
            className="px-3 py-1.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed bg-zinc-800/80 text-zinc-400 border-zinc-700/60 hover:bg-zinc-700 hover:text-zinc-200 active:scale-95"
          >
            Undo
          </button>
          <button
            onClick={onRedo}
            disabled={state.future.length === 0}
            className="px-3 py-1.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed bg-zinc-800/80 text-zinc-400 border-zinc-700/60 hover:bg-zinc-700 hover:text-zinc-200 active:scale-95"
          >
            Redo
          </button>
        </div>
        <button
          onClick={onNewGame}
          className="px-3 py-1.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-all duration-150 cursor-pointer bg-zinc-800/80 text-zinc-400 border-zinc-700/60 hover:bg-zinc-700 hover:text-zinc-200 active:scale-95"
        >
          New game
        </button>
      </div>

      {/* Title · Phase */}
      <h1 key={phase} className="text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-100 flex items-center gap-2 animate-fade-in">
        <span>Wall Go</span>
        <span className={`font-bold ${turnIndicator}`}>·</span>
        <span className={turnIndicator}>{phase}</span>
      </h1>

      {/* Scores — dynamic player pills */}
      <div className="flex gap-3 items-center flex-wrap justify-center">
        {state.players.map((player, i) => {
          const config = PLAYER_CONFIG[player];
          const isActive = state.currentPlayer === player && isActionPhase;

          return (
            <span key={player}>
              {/* Timer between first and second pill (or after first if only 2 players) */}
              {i === 1 && timerDisplay && (
                <span className={`font-mono text-lg font-bold tabular-nums mr-3 ${
                  state.turnTimeRemaining <= 10
                    ? PLAYER_CONFIG[state.currentPlayer].textBright
                    : state.turnTimeRemaining <= 20
                    ? PLAYER_CONFIG[state.currentPlayer].text
                    : 'text-zinc-500'
                }`}>
                  {timerDisplay}
                </span>
              )}
              <span className={`inline-flex items-center gap-2 font-mono text-lg px-4 py-1.5 rounded-full border transition-all duration-300 ${
                isActive
                  ? `bg-zinc-800 ${config.borderActive}`
                  : 'bg-zinc-800/80 border-zinc-700'
              } text-zinc-100`}>
                <span className={`inline-block w-5 h-5 rounded-full ${config.bg} shadow-sm ${config.shadow}`} />
                {state.handicap && state.handicap.player === player ? (
                  <>
                    {(state.scores[player] ?? 0) - state.handicap.points}
                    <span className="text-zinc-500">+{state.handicap.points}</span>
                  </>
                ) : (
                  state.scores[player] ?? 0
                )}
              </span>
            </span>
          );
        })}
      </div>

      {/* Contextual hint */}
      <div className="h-4 text-xs text-zinc-500 text-center">
        {isAIThinking && (
          <span key="ai-hint" className="animate-fade-in animate-pulse">
            <span className={PLAYER_CONFIG[state.currentPlayer].text}>{PLAYER_CONFIG[state.currentPlayer].name}</span> AI is thinking...
          </span>
        )}
        {!isAIThinking && state.phase === 'placing' && placementInfo(state) && (
          <span key="placing-hint" className="animate-fade-in">{placementInfo(state)}</span>
        )}
        {!isAIThinking && state.phase === 'moving' && (
          <span key="move-hint" className="animate-fade-in">Click your selected stone to stay in place</span>
        )}
        {!isAIThinking && !placementInfo(state) && state.phase !== 'moving' && state.handicap && (
          <span key="handicap-hint" className="animate-fade-in">
            <span className={PLAYER_CONFIG[state.handicap.player].text}>{PLAYER_CONFIG[state.handicap.player].name}</span> has a +{state.handicap.points} handicap
          </span>
        )}
      </div>
    </>
  );
}
