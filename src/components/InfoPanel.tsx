'use client';

import { GameState, PlayerColor, PLAYER_CONFIG } from '@/lib/types';
import { placingOrder, getPlacementConfig } from '@/utils/board';
import { useAuth } from '@/contexts/AuthContext';
import { Identicon } from './Identicon';

interface InfoPanelProps {
  state: GameState;
  isAIThinking?: boolean;
}

function phaseText(state: GameState, profile?: { display_name?: string | null } | null, soloHumanColor?: PlayerColor | null): string {
  switch (state.phase) {
    case 'placing': return 'Placement phase';
    case 'selecting': return 'Select a piece';
    case 'moving': return 'Move & build';
    case 'walling': return 'Place wall';
    case 'finished': {
      if (state.winner === 'draw') return 'Draw!';
      const winner = state.winner as PlayerColor;
      const identity = state.userIdentities[winner];
      let winnerName: string;
      if (state.mode === 'online' && identity?.name) {
        winnerName = identity.name;
      } else if (state.mode === 'local' && winner === soloHumanColor && profile?.display_name) {
        winnerName = profile.display_name;
      } else {
        winnerName = PLAYER_CONFIG[winner].displayName;
      }
      return `${winnerName} wins!`;
    }
  }
}

function placementHint(state: GameState, profile?: { display_name?: string | null } | null, soloHumanColor?: PlayerColor | null): string | null {
  if (state.phase !== 'placing') return null;
  const order = placingOrder(state.players, state.boardSize);
  const { fixedPerPlayer } = getPlacementConfig(state.boardSize, state.players.length);
  const fixedStones = state.players.length * fixedPerPlayer;
  const placeIndex = state.stonesPlaced - fixedStones;
  if (placeIndex >= order.length) return null;
  const placer = order[placeIndex];
  const identity = state.userIdentities[placer];
  let placerName: string;
  if (state.mode === 'online' && identity?.name) {
    placerName = identity.name;
  } else if (state.mode === 'local' && placer === soloHumanColor && profile?.display_name) {
    placerName = profile.display_name;
  } else {
    placerName = PLAYER_CONFIG[placer].displayName;
  }
  return `${placerName}: place a stone`;
}

export function InfoPanel({ state, isAIThinking }: InfoPanelProps) {
  const { profile } = useAuth();
  const isActionPhase = state.phase !== 'placing' && state.phase !== 'finished';
  // Highlight the active player row during all non-finished phases (including placement)
  const showActivePlayer = state.phase !== 'finished';
  const turnConfig = PLAYER_CONFIG[state.currentPlayer];

  // In local mode, show the signed-in user's name for the sole human player
  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;

  const timerDisplay = isActionPhase && state.turnTimeLimit > 0;

  // Compute hint content so we can conditionally render the divider + hint section
  const hint = (() => {
    if (isAIThinking) {
      return (
        <span className="animate-pulse">
          <span className={turnConfig.text}>{turnConfig.displayName}</span> is thinking...
        </span>
      );
    }
    const placingHint = placementHint(state, profile, soloHumanColor);
    if (state.phase === 'placing' && placingHint) {
      return <span>{placingHint}</span>;
    }
    if (state.phase === 'selecting') {
      return <span>Select one of your pieces to move</span>;
    }
    if (state.phase === 'moving') {
      return <span>Click your piece again to stay in place</span>;
    }
    // Only show handicap summary outside the active move phases (not during walling,
    // where it would conflict with the "place wall" instruction).
    if (state.phase !== 'walling' && !placingHint) {
      const handicappedPlayers = state.players.filter(p => (state.handicaps[p] ?? 0) > 0);
      if (handicappedPlayers.length > 0) {
        return (
          <span>
            {handicappedPlayers.map((p, i) => {
              const identity = state.userIdentities[p];
              const name = (state.mode === 'online' && identity?.name)
                ? identity.name
                : (state.mode === 'local' && p === soloHumanColor && profile?.display_name)
                  ? profile.display_name
                  : PLAYER_CONFIG[p].displayName;
              return (
                <span key={p}>
                  {i > 0 && ', '}
                  <span className={PLAYER_CONFIG[p].text}>{name}</span> +{state.handicaps[p]}
                </span>
              );
            })}
          </span>
        );
      }
    }
    return null;
  })();

  return (
    <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5 flex flex-col">
      {/* Turn info: phase + timer + hint */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className={`text-xl font-serif font-medium tracking-tight ${isActionPhase ? turnConfig.text : 'text-ink-3'}`}>
            {phaseText(state, profile, soloHumanColor)}
          </div>
          {timerDisplay && (() => {
            const pct = Math.max(0, state.turnTimeRemaining / state.turnTimeLimit);
            const r = 13;
            const circ = 2 * Math.PI * r;
            const offset = circ * (1 - pct);
            const colorClass = state.turnTimeRemaining <= 10
              ? turnConfig.textBright
              : state.turnTimeRemaining <= 20
              ? turnConfig.text
              : 'text-ink-4';
            return (
              <div className={`relative flex items-center justify-center w-9 h-9 shrink-0 ${colorClass}`}>
                <svg className="absolute inset-0 -rotate-90" width="36" height="36" viewBox="0 0 36 36" aria-hidden>
                  <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.15" />
                  <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="2.5"
                    strokeDasharray={circ} strokeDashoffset={offset}
                    strokeLinecap="round"
                    style={{ transition: 'stroke-dashoffset 1s linear' }}
                  />
                </svg>
                <span className="relative font-mono text-[11px] font-bold tabular-nums leading-none">
                  {state.turnTimeRemaining}
                </span>
              </div>
            );
          })()}
        </div>
        {hint && (
          <div className="text-sm text-ink-3">
            {hint}
          </div>
        )}
      </div>

      {/* Player scores */}
      <div className="flex flex-col gap-2.5 mt-5">
        {state.players.map(player => {
          const config = PLAYER_CONFIG[player];
          const identity = state.userIdentities[player];
          const isActive = state.currentPlayer === player && showActivePlayer;
          const score = state.scores[player] ?? 0;

          return (
            <div
              key={player}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-all duration-[240ms] ${
                isActive
                  ? 'bg-accent/8 border-accent-dim'
                  : 'bg-surface-base border-ink-rule'
              }`}
            >
              {identity && (
                <Identicon seed={identity.seed} color={config.rgba} size={28} />
              )}
              <span className={`text-base flex-1 ${isActive ? config.textBright : 'text-ink-3'}`}>
                {state.mode === 'online' && identity?.name
                  ? identity.name
                  : (state.mode === 'local' && player === soloHumanColor && profile?.display_name)
                    ? profile.display_name
                    : config.displayName}
                {state.aiConfig[player] !== undefined && (
                  <span className="text-xs text-ink-4 ml-1.5">Bot</span>
                )}
              </span>
              <span className={`font-mono font-bold text-xl tabular-nums ${config.text}`}>
                {(state.handicaps[player] ?? 0) > 0 ? (
                  <>
                    {score}
                    <span className="text-ink-4 text-sm font-normal ml-1">+{state.handicaps[player]}</span>
                  </>
                ) : (
                  score
                )}
              </span>
            </div>
          );
        })}
      </div>

    </div>
  );
}
