'use client';

import { GameState, PlayerColor, PLAYER_CONFIG } from '@/lib/types';
import { placingOrder, getPlacementConfig } from '@/utils/board';
import { Identicon } from './Identicon';

interface PlayerBarProps {
  state: GameState;
  isAIThinking?: boolean;
}

function phaseText(state: GameState): string {
  switch (state.phase) {
    case 'placing': return 'Placement phase';
    case 'selecting': return 'Select a stone';
    case 'moving': return 'Move piece';
    case 'walling': return 'Place wall';
    case 'finished':
      if (state.winner === 'draw') return 'Draw!';
      return `${state.userIdentities[state.winner as PlayerColor]?.name ?? PLAYER_CONFIG[state.winner as PlayerColor].name} wins!`;
  }
}

function placementHint(state: GameState): string | null {
  if (state.phase !== 'placing') return null;
  const order = placingOrder(state.players, state.boardSize);
  const { fixedPerPlayer } = getPlacementConfig(state.boardSize, state.players.length);
  const fixedStones = state.players.length * fixedPerPlayer;
  const placeIndex = state.stonesPlaced - fixedStones;
  if (placeIndex >= order.length) return null;
  const player = order[placeIndex];
  const name = state.userIdentities[player]?.name ?? PLAYER_CONFIG[player].name;
  return `${name}: place a stone`;
}

export function PlayerBar({ state, isAIThinking }: PlayerBarProps) {
  const isActionPhase = state.phase !== 'placing' && state.phase !== 'finished';

  const timerDisplay = isActionPhase && state.turnTimeLimit > 0
    ? `${state.turnTimeRemaining}s`
    : null;

  // Center text: AI thinking > placement hint > phase text
  let centerText: string;
  let centerPulse = false;
  if (isAIThinking) {
    const name = state.userIdentities[state.currentPlayer]?.name ?? PLAYER_CONFIG[state.currentPlayer].name;
    centerText = `${name} is thinking...`;
    centerPulse = true;
  } else {
    const hint = placementHint(state);
    centerText = hint ?? phaseText(state);
  }

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap w-full max-w-[600px]">
      {state.players.map((player, i) => {
        const config = PLAYER_CONFIG[player];
        const identity = state.userIdentities[player];
        const isActive = state.currentPlayer === player && isActionPhase;
        const score = state.scores[player] ?? 0;

        return (
          <div key={player} className="contents">
            {/* Player pill */}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all duration-300 ${
              isActive
                ? `bg-zinc-800 ${config.borderActive}`
                : 'bg-zinc-800/80 border-zinc-700/50'
            }`}>
              {identity && (
                <Identicon seed={identity.seed} color={config.rgba} size={16} />
              )}
              <span className={`text-sm ${isActive ? config.textBright : 'text-zinc-400'}`}>
                {identity?.name ?? config.name}
              </span>
              <span className={`font-mono font-bold text-sm ${config.text}`}>
                {state.handicap && state.handicap.player === player ? (
                  <>
                    {score - state.handicap.points}
                    <span className="text-zinc-500 text-xs">+{state.handicap.points}</span>
                  </>
                ) : (
                  score
                )}
              </span>
            </span>

            {/* Center section after first player */}
            {i === 0 && (
              <div className="flex items-center gap-2">
                <span className={`text-sm text-zinc-500 ${centerPulse ? 'animate-pulse' : ''}`}>
                  {centerText}
                </span>
                {timerDisplay && (
                  <span className={`font-mono text-sm font-bold tabular-nums ${
                    state.turnTimeRemaining <= 10
                      ? PLAYER_CONFIG[state.currentPlayer].textBright
                      : state.turnTimeRemaining <= 20
                      ? PLAYER_CONFIG[state.currentPlayer].text
                      : 'text-zinc-500'
                  }`}>
                    {timerDisplay}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
