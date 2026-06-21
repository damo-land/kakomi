'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import { Plus, X, Link as LinkIcon } from 'react-feather';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { VALID_BOARD_SIZES, PLAYER_COLORS, PLAYER_CONFIG, PlayerColor, Handicaps, AIDifficulty, PlayerType } from '@/lib/types';
import { trackEvent } from '@/lib/clarity';
import { apiFetch } from '@/lib/api';

type Mode = 'local' | 'online';

interface NewGameDialogProps {
  open: boolean;
  onClose: () => void;
  onStart: (timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => void;
}

// `value` and the preset set are the source of truth (timer logic). Only the
// display label is i18n'd, keyed by `labelKey` into the newGame.timePreset namespace.
const TIME_PRESETS = [
  { labelKey: 'rapid', value: 15 },
  { labelKey: 'relaxed', value: 40 },
  { labelKey: 'unlimited', value: 0 },
] as const;

const HANDICAP_OPTIONS = [0, 2, 4, 6, 8];

function SegmentedControl<T extends string | number>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const selectedIndex = options.findIndex(o => o.value === value);

  return (
    <div className="relative flex bg-surface-base rounded-lg p-1">
      <div
        className="absolute top-1 bottom-1 rounded-md bg-accent shadow-md shadow-accent/20 transition-all duration-[240ms] ease-out"
        style={{
          width: `calc(${100 / options.length}% - 0px)`,
          left: `calc(${(selectedIndex * 100) / options.length}% + 0px)`,
        }}
      />
      {options.map(opt => (
        <button
          key={String(opt.value)}
          onClick={() => onChange(opt.value)}
          className={`relative z-10 flex-1 px-3 py-1.5 rounded-md text-sm font-semibold transition-colors duration-[240ms] cursor-pointer ${
            opt.value === value ? 'text-surface-void' : 'text-ink-3 hover:text-ink-1'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function typeSelectClass(type: PlayerType): string {
  const base = 'appearance-none rounded-lg px-3 py-2 pr-7 text-sm font-semibold border cursor-pointer focus:outline-none transition-all w-full';
  if (type === 'human') {
    return `${base} bg-surface-base text-ink-2 border-ink-rule hover:border-ink-rule-strong`;
  }
  return `${base} bg-accent/15 text-accent border-accent-dim/30 hover:border-accent-dim/50`;
}

function handicapSelectClass(points: number): string {
  const base = 'appearance-none rounded-lg px-2 py-2 pr-7 text-sm font-semibold border cursor-pointer focus:outline-none transition-all w-full text-center';
  if (points === 0) {
    return `${base} bg-transparent text-ink-4 border-ink-rule/30 hover:border-ink-rule-strong`;
  }
  return `${base} bg-surface-base text-ink-2 border-ink-rule hover:border-ink-rule-strong`;
}

const chevron = (
  <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-ink-4">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
  </div>
);

export function NewGameDialog({ open, onClose, onStart }: NewGameDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const t = useTranslations('newGame');
  const tc = useTranslations('common');
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>('local');
  const boardSize = 7;
  const [timeLimit, setTimeLimit] = useState(40);
  const [players, setPlayers] = useState<PlayerColor[]>(['R', 'B']);
  const [playerTypes, setPlayerTypes] = useState<Partial<Record<PlayerColor, PlayerType>>>({ R: 'human', B: 'advanced' });
  const [handicaps, setHandicaps] = useState<Handicaps>({});
  const [onlinePlayerCount, setOnlinePlayerCount] = useState(2);
  const [openGames, setOpenGames] = useState<{ id: string; invite_code: string; player_count: number; players_joined: number; creator: { display_name: string | null; username: string }; created_at: string }[]>([]);
  const [creatingMatch, setCreatingMatch] = useState(false);
  const [joiningGame, setJoiningGame] = useState<string | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  // Fetch open games when dialog opens in online mode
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
          const link = `${window.location.origin}/play/join/${data.invite_code}`;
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
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="m-auto rounded-2xl p-0 shadow-2xl bg-surface-raised text-ink-1 max-w-lg w-full animate-dialog-in border-none outline-none"
    >
      <div className="p-7 flex flex-col gap-7">
        <h2 className="text-xl font-serif font-medium tracking-tight">{t('title')}</h2>

        {/* Mode toggle */}
        <SegmentedControl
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
            <div className="flex flex-col gap-2">
              <span className="text-sm text-ink-2">{t('timePerTurn')}</span>
              <SegmentedControl
                options={TIME_PRESETS.map(p => ({ value: p.value, label: t(`timePreset.${p.labelKey}`) }))}
                value={timeLimit}
                onChange={setTimeLimit}
              />
            </div>

            {/* Player table */}
            <div className="flex flex-col gap-2">
              <table className="w-full border-separate border-spacing-y-1">
                <thead>
                  <tr>
                    <th className="text-sm font-normal text-ink-2 text-left pl-1 pb-1">{t('players')}</th>
                    <th className="text-xs font-normal text-ink-3 text-left pl-2 pb-1">{t('type')}</th>
                    <th className="text-xs font-normal text-ink-3 text-center pb-1 w-20">{t('handicap')}</th>
                    <th className="w-[30px]" />
                  </tr>
                </thead>
                <tbody>
                  {players.map((player, index) => {
                    const config = PLAYER_CONFIG[player];
                    const type = playerTypes[player] ?? 'human';
                    const handicap = handicaps[player] ?? 0;

                    return (
                      <tr key={player} className="group">
                        <td className="rounded-l-lg bg-surface-base/50 py-2.5 pl-3 pr-2">
                          <div className="flex items-center gap-2.5">
                            <span className={`inline-block w-3.5 h-3.5 rounded-full shrink-0 ${config.bg}`} />
                            <span className="text-sm font-medium text-ink-1">{config.displayName}</span>
                          </div>
                        </td>
                        <td className="bg-surface-base/50 py-2.5 px-2">
                          <div className="relative">
                            <select
                              value={type}
                              onChange={e => setPlayerTypes(prev => ({ ...prev, [player]: e.target.value as PlayerType }))}
                              className={typeSelectClass(type)}
                            >
                              <option value="human">{t('typeHuman')}</option>
                              <option value="beginner">{t('typeBeginner')}</option>
                              <option value="advanced">{t('typeAdvanced')}</option>
                              <option value="expert">{t('typeExpert')}</option>
                            </select>
                            {chevron}
                          </div>
                        </td>
                        <td className="bg-surface-base/50 py-2.5 px-2 w-20">
                          <div className="relative">
                            <select
                              value={handicap}
                              onChange={e => {
                                const pts = Number(e.target.value);
                                setHandicaps(prev => {
                                  const n = { ...prev };
                                  if (pts === 0) delete n[player]; else n[player] = pts;
                                  return n;
                                });
                              }}
                              className={handicapSelectClass(handicap)}
                            >
                              {HANDICAP_OPTIONS.map(pts => (
                                <option key={pts} value={pts}>{pts === 0 ? '—' : `+${pts}`}</option>
                              ))}
                            </select>
                            {chevron}
                          </div>
                        </td>
                        <td className="rounded-r-lg bg-surface-base/50 py-2.5 pr-2 w-[30px]">
                          {index >= 2 ? (
                            <button
                              onClick={() => removePlayer(player)}
                              className="p-1 rounded-md text-ink-4 hover:text-ink-2 hover:bg-surface-overlay transition-colors cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {canAddPlayer && (
                <button
                  onClick={addPlayer}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-ink-rule text-sm text-ink-4 hover:text-ink-2 hover:border-ink-rule-strong transition-colors cursor-pointer"
                >
                  <Plus size={14} /> {t('addPlayer')}
                </button>
              )}
            </div>
          </>
        ) : (
          /* ── Online mode ── */
          <>
            {/* Player count */}
            <div className="flex flex-col gap-2">
              <span className="text-sm text-ink-2">{t('players')}</span>
              <SegmentedControl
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
              <div className="flex flex-col gap-2">
                <span className="text-sm text-ink-2">{t('openMatches', { count: openGames.length })}</span>
                {openGames.map(game => (
                  <div key={game.id} className="flex items-center justify-between px-4 py-3 rounded-xl bg-surface-base border border-ink-rule">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-ink-1">
                        {game.creator.display_name || game.creator.username}
                      </span>
                      <span className="text-xs text-ink-3">
                        {t('matchSummary', { count: game.player_count, joined: game.players_joined })}
                      </span>
                    </div>
                    <button
                      onClick={() => handleJoinOpen(game.invite_code)}
                      disabled={joiningGame === game.invite_code}
                      className="px-4 py-1.5 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-sm shadow-accent/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {joiningGame === game.invite_code ? t('joining') : t('join')}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2 p-4 rounded-xl bg-surface-base border border-ink-rule">
                <p className="text-[13px] leading-[20px] text-ink-1">
                  {t('noOpenMatchesTitle')}
                </p>
                <p className="text-[13px] leading-[20px] text-ink-3">
                  {t('noOpenMatchesBody')}
                </p>
              </div>
            )}

            {!user && (
              <p className="text-[13px] leading-[20px] text-ink-3 text-center">
                {t('signInRequired')}
              </p>
            )}
          </>
        )}

        {onlineError && mode === 'online' && (
          <p className="text-sm text-sem-error text-center">{onlineError}</p>
        )}

        {/* Actions */}
        <div className="flex gap-3 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-ink-3 hover:bg-surface-base hover:text-ink-1 transition-colors cursor-pointer"
          >
            {tc('cancel')}
          </button>
          {mode === 'online' && !user ? (
            <Link
              href="/login?redirect=/"
              className="px-5 py-2 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-md shadow-accent/20 transition-all"
            >
              {tc('signIn')}
            </Link>
          ) : mode === 'online' ? (
            <>
              <button
                onClick={() => handleCreateMatch(true)}
                disabled={creatingMatch}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-surface-raised border border-ink-rule text-ink-1 hover:bg-surface-overlay transition-colors cursor-pointer disabled:opacity-50"
              >
                <LinkIcon size={14} /> {t('inviteFriend')}
              </button>
              <button
                onClick={() => handleCreateMatch(false)}
                disabled={creatingMatch}
                className="px-5 py-2 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-md shadow-accent/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {creatingMatch ? t('creating') : t('createMatch')}
              </button>
            </>
          ) : (
            <button
              onClick={handleStart}
              className="px-5 py-2 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-md shadow-accent/20 transition-all cursor-pointer"
            >
              {t('startGame')}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
