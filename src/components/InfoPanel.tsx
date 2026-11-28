'use client';

import { GameState, PlayerColor, PLAYER_CONFIG } from '@/lib/types';
import { placingOrder, getPlacementConfig } from '@/utils/board';
import { useAuth } from '@/contexts/AuthContext';
import { Identicon } from './Identicon';
import { withStop } from './brand/Stop';
import { Rule } from './brand/Rule';

interface InfoPanelProps {
  state: GameState;
  isAIThinking?: boolean;
}

/** Resolve a seat's display name: online identity, the signed-in user's own
 *  name for the sole local human, otherwise the seat word (blue/ink/...). */
function seatName(
  state: GameState,
  player: PlayerColor,
  profile?: { display_name?: string | null } | null,
  soloHumanColor?: PlayerColor | null
): string {
  const identity = state.userIdentities[player];
  if (state.mode === 'online' && identity?.name) return identity.name;
  if (state.mode === 'local' && player === soloHumanColor && profile?.display_name) {
    return profile.display_name;
  }
  return PLAYER_CONFIG[player].displayName;
}

function currentPlacer(state: GameState): PlayerColor | null {
  if (state.phase !== 'placing') return null;
  const order = placingOrder(state.players, state.boardSize);
  const { fixedPerPlayer } = getPlacementConfig(state.boardSize, state.players.length);
  const fixedStones = state.players.length * fixedPerPlayer;
  const placeIndex = state.stonesPlaced - fixedStones;
  return placeIndex >= 0 && placeIndex < order.length ? order[placeIndex] : null;
}

/** The screen's answer, as a sentence (A1): who acts, or who won. */
function headline(
  state: GameState,
  youColor: PlayerColor | null,
  isAIThinking: boolean,
  profile?: { display_name?: string | null } | null,
  soloHumanColor?: PlayerColor | null
): { text: string; punctuation: 'stop' | 'none' } {
  if (state.phase === 'finished') {
    if (state.winner === 'draw') return { text: 'A draw', punctuation: 'stop' };
    return { text: 'Surrounded', punctuation: 'stop' };
  }
  if (state.phase === 'placing') {
    const placer = currentPlacer(state);
    if (placer && placer === youColor) return { text: 'Place a stone', punctuation: 'stop' };
    if (placer) return { text: `${seatName(state, placer, profile, soloHumanColor)} places a stone`, punctuation: 'stop' };
    return { text: 'Placing stones', punctuation: 'stop' };
  }
  const active = state.currentPlayer;
  if (youColor && active === youColor) return { text: 'Your move', punctuation: 'stop' };
  if (isAIThinking || state.aiConfig[active] !== undefined) {
    return { text: 'The bot is thinking', punctuation: 'stop' };
  }
  return { text: `${seatName(state, active, profile, soloHumanColor)} to move`, punctuation: 'stop' };
}

/** One quiet line of guidance under the rule; never repeats the headline. */
function hintText(state: GameState, youColor: PlayerColor | null): string | null {
  if (!youColor || state.currentPlayer !== youColor) return null;
  switch (state.phase) {
    case 'selecting': return 'Select one of your stones.';
    case 'moving': return 'Move up to two cells, or tap the stone to stay.';
    case 'walling': return 'Place a wall to finish the move.';
    default: return null;
  }
}

function useYouColor(state: GameState) {
  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;
  return {
    soloHumanColor,
    youColor: state.mode === 'online' ? state.localPlayer : soloHumanColor,
  };
}

/** The eyebrow's first part, naming the match (A2): you vs one bot gives its
 *  level; any other local mix just says how many players. */
function matchName(state: GameState): string {
  if (state.mode === 'online') return 'Online match';
  const bots = state.players.filter(p => state.aiConfig[p] !== undefined);
  if (bots.length === 1 && state.players.length === 2) return `Vs the bot · ${state.aiConfig[bots[0]]}`;
  return `${state.players.length} players`;
}

/** Eyebrow, headline sentence with the stop, rule, one hint line (A5.8).
 *  The headline IS the game state; nothing repeats it below.
 *  `paused` mutes the clock (online, opponent's turn): the number stays visible
 *  so the player sees their banked time, but reads faded and never blinks so it
 *  can't be mistaken for a running countdown. */
export function GameHead({ state, isAIThinking, paused = false }: InfoPanelProps & { paused?: boolean }) {
  const { profile } = useAuth();
  const isActionPhase = state.phase !== 'placing' && state.phase !== 'finished';
  const { soloHumanColor, youColor } = useYouColor(state);

  const showTimer = isActionPhase && state.turnTimeLimit > 0;
  const lowTime = !paused && state.turnTimeRemaining <= 10;
  const raw = headline(state, youColor, !!isAIThinking, profile, soloHumanColor);
  // Seat words are lowercase (blue, ink…), but a sentence still starts with a
  // capital: "Blue places a stone."
  const head = { ...raw, text: raw.text.charAt(0).toUpperCase() + raw.text.slice(1) };
  const hint = hintText(state, youColor);

  // Once finished, the same words GameOverPanel uses, so phones (which keep
  // GameHead at the top) don't show a stale "move N".
  const eyebrow = state.phase === 'finished'
    ? `Match complete${state.mode === 'online' ? ' · rated' : ''}`
    : `${matchName(state)} · ${state.phase === 'placing' ? 'placing' : `move ${state.moveLog.length + 1}`}`;

  return (
    <div className="flex flex-col w-full">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="type-micro text-faded mb-2">{eyebrow}</p>
          <h2 className="type-headline text-ink">
            {head.punctuation === 'stop' ? withStop(head.text) : head.text}
          </h2>
        </div>
        {showTimer && (
          <span
            className={`type-num text-[20px] leading-[26px] shrink-0 ${
              lowTime ? 'text-coral' : 'text-faded'
            } ${!paused && state.turnTimeRemaining === 6 ? 'animate-blink-twice' : ''}`}
          >
            0:{String(Math.max(0, state.turnTimeRemaining)).padStart(2, '0')}
          </span>
        )}
      </div>
      <div className="mt-3">
        <Rule draw={false} />
      </div>
      {/* Always rendered so the board doesn't jump when the hint comes and goes */}
      <p className="type-label text-faded mt-2.5">{hint ?? '\u00A0'}</p>
    </div>
  );
}

/** Player rows: hairline dividers, big tabular scores, and the travelling
 *  blue dot under whoever holds the turn (A5.7). */
export function PlayerRows({ state }: { state: GameState }) {
  const { profile } = useAuth();
  const showActivePlayer = state.phase !== 'finished';
  const { soloHumanColor, youColor } = useYouColor(state);

  return (
    <div className="flex flex-col w-full">
      {state.players.map(player => {
          const config = PLAYER_CONFIG[player];
          const identity = state.userIdentities[player];
          const isActive = state.currentPlayer === player && showActivePlayer;
          const score = state.scores[player] ?? 0;
          const isBot = state.aiConfig[player] !== undefined;
          const isYou = youColor === player;

          return (
            <div
              key={player}
              className="flex items-center gap-3 py-3 border-b border-hair last:border-b-0"
            >
              {identity ? (
                <Identicon seed={identity.seed} color={config.cssVar} size={24} />
              ) : (
                <span aria-hidden className={`w-6 h-6 rounded-full shrink-0 ${config.stoneClass}`} />
              )}
              <span className="relative min-w-0 pb-2">
                <span className={`type-body truncate block ${isActive ? 'text-ink font-medium' : 'text-faded'}`}>
                  {seatName(state, player, profile, soloHumanColor)}
                  {isYou && <span className="text-faded font-normal"> · you</span>}
                  {isBot && <span className="text-faded font-normal"> · bot</span>}
                </span>
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute left-0.5 bottom-0 w-1.5 h-1.5 rounded-full bg-prime"
                  />
                )}
              </span>
              <span className="ml-auto type-num text-[28px] leading-8 text-ink">
                {score}
                {(state.handicaps[player] ?? 0) > 0 && (
                  <span className="text-faded text-lg font-normal ml-1">+{state.handicaps[player]}</span>
                )}
              </span>
            </div>
          );
        })}
    </div>
  );
}

/** Desktop composition: head over rows. Mobile places the board between them. */
export function InfoPanel({ state, isAIThinking }: InfoPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <GameHead state={state} isAIThinking={isAIThinking} />
      <PlayerRows state={state} />
    </div>
  );
}
