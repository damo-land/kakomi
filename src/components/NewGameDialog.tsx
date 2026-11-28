'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PLAYER_COLORS, PLAYER_CONFIG, PlayerColor, Handicaps, AIDifficulty, PlayerType } from '@/lib/types';
import { trackEvent } from '@/lib/clarity';
import { apiFetch } from '@/lib/api';
import { shareOrigin } from '@/lib/shareOrigin';
import { Sheet } from './brand/Sheet';
import { withStop } from './brand/Stop';
import { PillButton, PillLink } from './brand/PillButton';
import { TextButton } from './brand/TextLink';

type Mode = 'local' | 'online';

interface NewGameDialogProps {
  open: boolean;
  onClose: () => void;
  onStart: (timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => void;
  /** Mode the sheet shows each time it opens. */
  initialMode?: Mode;
  /** Seat preset applied each time it opens. 'pvp': two humans. Default: you vs an advanced bot. */
  preset?: 'pvp';
  /** A local match is in progress; starting here replaces it, so say so. */
  replacesMatch?: boolean;
}

function presetTypes(preset?: 'pvp'): Partial<Record<PlayerColor, PlayerType>> {
  return preset === 'pvp' ? { R: 'human', B: 'human' } : { R: 'human', B: 'advanced' };
}

// `value` and the preset set are the source of truth (timer logic). Only the
// display label is i18n'd, keyed by `labelKey` into the newGame.timePreset namespace.
const TIME_PRESETS = [
  { labelKey: 'rapid', value: 15 },
  { labelKey: 'relaxed', value: 40 },
  { labelKey: 'unlimited', value: 0 },
] as const;

const HANDICAP_OPTIONS = [0, 2, 4, 6, 8];

/** Word choices with the travelling blue dot under the picked one. */
export function WordChoice<T extends string | number>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-baseline gap-5 flex-wrap">
      {options.map(opt => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            onClick={() => onChange(opt.value)}
            className={`relative pt-2.5 -mt-2.5 pb-2 text-base font-medium transition-colors cursor-pointer ${
              active ? 'text-ink' : 'text-faded hover:text-ink'
            }`}
          >
            {opt.label}
            {active && (
              <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
            )}
          </button>
        );
      })}
    </div>
  );
}

const selectClass =
  'appearance-none rounded-xl px-3 py-2 pr-7 text-base font-medium border border-hair bg-transparent text-ink cursor-pointer focus:outline-none focus:border-faded transition-colors w-full';

const chevron = (
  <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-faded">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
  </div>
);

export function NewGameDialog({ open, onClose, onStart, initialMode = 'local', preset, replacesMatch = false }: NewGameDialogProps) {
  const router = useRouter();
  const t = useTranslations('newGame');
  const tc = useTranslations('common');
  const { user, needsOnboarding } = useAuth();
  // Online play needs a profile row (games.player_* reference profiles.id).
  const needsUsername = !!user && needsOnboarding;
  const [mode, setMode] = useState<Mode>(initialMode);
  const boardSize = 7;
  const [timeLimit, setTimeLimit] = useState(40);
  const [players, setPlayers] = useState<PlayerColor[]>(['R', 'B']);
  const [playerTypes, setPlayerTypes] = useState<Partial<Record<PlayerColor, PlayerType>>>(() => presetTypes(preset));
  const [handicaps, setHandicaps] = useState<Handicaps>({});
  const [onlinePlayerCount, setOnlinePlayerCount] = useState(2);
  const [openGames, setOpenGames] = useState<{ id: string; invite_code: string; player_count: number; players_joined: number; creator: { display_name: string | null; username: string }; created_at: string }[]>([]);
  const [creatingMatch, setCreatingMatch] = useState(false);
  const [joiningGame, setJoiningGame] = useState<string | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Every open starts from the caller's mode and preset (adjusting state
  // during render, so the first painted frame is already reset).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMode(initialMode);
      setPlayers(['R', 'B']);
      setPlayerTypes(presetTypes(preset));
      setHandicaps({});
      setOnlineError(null);
    }
  }

  // showModal() (in Sheet's effect, which runs first) focuses the first
  // control, and desktop browsers draw a focus ring on it even after a
  // pointer open (A4b). Move focus to the unstyled content wrapper instead;
  // Tab still reaches the first control.
  useEffect(() => {
    if (open) contentRef.current?.focus();
  }, [open]);

  // Fetch open games when the sheet opens in online mode
  useEffect(() => {
    if (!open || mode !== 'online') return;
    setOnlineError(null);
    apiFetch('/api/games/open')
      .then(r => r.json())
      .then(d => setOpenGames(d.games ?? []))
      .catch(() => setOpenGames([]));
  }, [open, mode]);

  const handleCreateMatch = useCallback(async (copyLink: boolean) => {
    setCreatingMatch(true);
    setOnlineError(null);
    try {
      const res = await apiFetch('/api/games/invite', {
        method: 'POST',
        body: JSON.stringify({ board_size: boardSize, player_count: onlinePlayerCount }),
      });
      const data = await res.json();
      if (data.invite_code && data.gameId) {
        trackEvent('invite_created');
        if (copyLink) {
          const link = `${shareOrigin()}/play/join/${data.invite_code}`;
          navigator.clipboard.writeText(link).catch(() => {});
        }
        onClose();
        router.push(`/play/${data.gameId}`);
      } else {
        setOnlineError(data.error || t('failedCreate'));
      }
    } catch {
      setOnlineError(t('networkError'));
    } finally {
      setCreatingMatch(false);
    }
  }, [boardSize, onlinePlayerCount, onClose, router, t]);

  const handleJoinOpen = useCallback(async (code: string) => {
    setJoiningGame(code);
    setOnlineError(null);
    try {
      const res = await apiFetch('/api/games/invite/join', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (data.gameId) {
        trackEvent('invite_joined');
        onClose();
        router.push(`/play/${data.gameId}`);
      } else {
        setOnlineError(data.error || t('failedJoin'));
        // Refresh list so stale / full games disappear
        apiFetch('/api/games/open')
          .then(r => r.json())
          .then(d => setOpenGames(d.games ?? []))
          .catch(() => {});
      }
    } catch {
      setOnlineError(t('networkError'));
    } finally {
      setJoiningGame(null);
    }
  }, [onClose, router, t]);

  const canAddPlayer = players.length < 4;
  const canRemovePlayer = players.length > 2;

  const addPlayer = () => {
    if (!canAddPlayer) return;
    const next = PLAYER_COLORS.find(c => !players.includes(c));
    if (!next) return;
    setPlayers([...players, next]);
    setPlayerTypes(prev => ({ ...prev, [next]: 'human' }));
  };

  const removePlayer = (player: PlayerColor) => {
    if (!canRemovePlayer) return;
    setPlayers(prev => prev.filter(p => p !== player));
    setPlayerTypes(prev => { const n = { ...prev }; delete n[player]; return n; });
    setHandicaps(prev => { const n = { ...prev }; delete n[player]; return n; });
  };

  const handleStart = () => {
    const aiConfig: Partial<Record<PlayerColor, AIDifficulty>> = {};
    for (const p of players) {
      const type = playerTypes[p] ?? 'human';
      if (type !== 'human') aiConfig[p] = type;
    }
    onStart(timeLimit, boardSize, players, handicaps, aiConfig);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      ariaLabel={t('title')}
      title={withStop(t('title'))}
    >
      <div
        ref={contentRef}
        tabIndex={-1}
        className="flex flex-col gap-6 max-h-[70dvh] overflow-y-auto scrollbar-subtle pr-1 outline-none"
      >
        {/* Mode */}
        <WordChoice
          options={[
            { value: 'local' as Mode, label: t('modeLocal') },
            { value: 'online' as Mode, label: t('modeOnline') },
          ]}
          value={mode}
          onChange={setMode}
        />

        {mode === 'local' ? (
          <>
            {/* Time per turn */}
            <div className="flex flex-col gap-1.5">
              <span className="type-micro text-faded">{t('timePerTurn')}</span>
              <WordChoice
                options={TIME_PRESETS.map(p => ({ value: p.value, label: t(`timePreset.${p.labelKey}`) }))}
                value={timeLimit}
                onChange={setTimeLimit}
              />
            </div>

            {/* Players */}
            <div className="flex flex-col">
              {/* Phones stack the type select under the seat name, so the
                  name survives at 320px (A4). sm and up: one line per seat. */}
              <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_28px] gap-x-2 pb-1.5">
                <div className="flex justify-between gap-2">
                  <span className="type-micro text-faded">{t('players')}</span>
                  <span className="type-micro text-faded hidden sm:block w-44">{t('type')}</span>
                </div>
                <span className="type-micro text-faded text-center">{t('handicap')}</span>
                <span aria-hidden />
              </div>
              {players.map((player, index) => {
                const config = PLAYER_CONFIG[player];
                const type = playerTypes[player] ?? 'human';
                const handicap = handicaps[player] ?? 0;

                return (
                  <div key={player} className="grid grid-cols-[minmax(0,1fr)_4.5rem_28px] gap-x-2 items-end sm:items-center py-2 border-t border-hair">
                    <div className="flex flex-col gap-1.5 min-w-0 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`inline-block w-3.5 h-3.5 rounded-full shrink-0 ${config.bg}`} />
                        <span className="text-base font-medium text-ink truncate">{config.displayName}</span>
                      </div>
                      <div className="relative w-full sm:w-44 shrink-0">
                        <select
                          value={type}
                          onChange={e => setPlayerTypes(prev => ({ ...prev, [player]: e.target.value as PlayerType }))}
                          aria-label={`${config.displayName}, ${t('type')}`}
                          className={selectClass}
                        >
                          <option value="human">{t('typeHuman')}</option>
                          <option value="beginner">{t('typeBeginner')}</option>
                          <option value="advanced">{t('typeAdvanced')}</option>
                          <option value="expert">{t('typeExpert')}</option>
                        </select>
                        {chevron}
                      </div>
                    </div>
                    <div className="relative">
                      <select
                        value={handicap}
                        aria-label={`${config.displayName}, ${t('handicap')}`}
                        onChange={e => {
                          const pts = Number(e.target.value);
                          setHandicaps(prev => {
                            const n = { ...prev };
                            if (pts === 0) delete n[player]; else n[player] = pts;
                            return n;
                          });
                        }}
                        className={`${selectClass} text-center ${handicap === 0 ? 'text-faded' : ''}`}
                      >
                        {HANDICAP_OPTIONS.map(pts => (
                          <option key={pts} value={pts}>{pts === 0 ? '·' : `+${pts}`}</option>
                        ))}
                      </select>
                      {chevron}
                    </div>
                    <div>
                      {index >= 2 && (
                        <button
                          onClick={() => removePlayer(player)}
                          aria-label={`Remove ${config.displayName}`}
                          className="w-7 h-7 flex items-center justify-center font-display text-lg text-faded hover:text-ink transition-colors cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {canAddPlayer && (
                <div className="pt-3 border-t border-hair">
                  <TextButton onClick={addPlayer} className="text-faded hover:text-ink">
                    {t('addPlayer')}
                  </TextButton>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ── Online mode ── */
          <>
            {/* Player count */}
            <div className="flex flex-col gap-1.5">
              <span className="type-micro text-faded">{t('players')}</span>
              <WordChoice
                options={[
                  { value: 2, label: '2' },
                  { value: 3, label: '3' },
                  { value: 4, label: '4' },
                ]}
                value={onlinePlayerCount}
                onChange={setOnlinePlayerCount}
              />
            </div>

            {/* Open games list */}
            {openGames.length > 0 ? (
              <div className="flex flex-col">
                <span className="type-micro text-faded pb-1.5">{t('openMatches', { count: openGames.length })}</span>
                {openGames.map(game => (
                  <div key={game.id} className="flex items-center justify-between gap-3 py-3 border-t border-hair">
                    <div className="flex flex-col min-w-0">
                      <span className="text-base font-medium text-ink truncate">
                        {game.creator.display_name || game.creator.username}
                      </span>
                      <span className="type-label text-faded">
                        {t('matchSummary', { count: game.player_count, joined: game.players_joined })}
                      </span>
                    </div>
                    <TextButton
                      onClick={() => handleJoinOpen(game.invite_code)}
                      disabled={joiningGame === game.invite_code || needsUsername}
                      arrow="forward"
                      className="shrink-0 disabled:opacity-40"
                    >
                      {joiningGame === game.invite_code ? t('joining') : t('join')}
                    </TextButton>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border-t border-hair pt-3">
                <p className="type-body text-ink">{t('noOpenMatchesTitle')}</p>
                <p className="type-label text-faded mt-1">{t('noOpenMatchesBody')}</p>
              </div>
            )}

            {!user && (
              <p className="type-label text-faded">{t('signInRequired')}</p>
            )}
            {needsUsername && (
              <p className="type-label text-faded">Pick a username before playing online.</p>
            )}
          </>
        )}

        {onlineError && mode === 'online' && (
          <p className="type-label text-coral-deep">{onlineError}</p>
        )}
      </div>

      {/* Actions: one ink pill, everything else lowercase links */}
      <div className="flex flex-col items-start gap-3.5 pt-6">
        {mode === 'online' && !user ? (
          <PillLink href="/login?redirect=/">{tc('signIn')}</PillLink>
        ) : mode === 'online' && needsUsername ? (
          <PillLink href="/onboarding">Set up your profile</PillLink>
        ) : mode === 'online' ? (
          <>
            <PillButton onClick={() => handleCreateMatch(false)} disabled={creatingMatch}>
              {creatingMatch ? t('creating') : t('createMatch')}
            </PillButton>
            <TextButton onClick={() => handleCreateMatch(true)} disabled={creatingMatch} arrow="forward" className="disabled:opacity-40">
              {t('inviteFriend')}
            </TextButton>
          </>
        ) : (
          <>
            {replacesMatch && (
              <p className="type-label text-faded">This ends your current match.</p>
            )}
            <PillButton onClick={handleStart}>{t('startGame')}</PillButton>
          </>
        )}
        <TextButton onClick={onClose} className="text-faded hover:text-ink">
          {tc('cancel')}
        </TextButton>
      </div>
    </Sheet>
  );
}
