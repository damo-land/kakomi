'use client';

import { useRef, useEffect, useState } from 'react';
import { Plus, X } from 'react-feather';
import { VALID_BOARD_SIZES, PLAYER_COLORS, PLAYER_CONFIG, PlayerColor, Handicaps, AIDifficulty, PlayerType } from '@/lib/types';

interface NewGameDialogProps {
  open: boolean;
  onClose: () => void;
  onStart: (timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => void;
}

const TIME_PRESETS = [
  { label: '60s', value: 60 },
  { label: '90s', value: 90 },
  { label: '120s', value: 120 },
  { label: '\u221E', value: 0 },
];

function getPlayerTypeOptions(boardSize: number): { value: PlayerType; label: string; enabled: boolean }[] {
  return [
    { value: 'human', label: 'Human', enabled: true },
    { value: 'beginner', label: 'AI — beginner', enabled: true },
    { value: 'advanced', label: 'AI — advanced', enabled: true },
    { value: 'expert', label: 'AI — expert', enabled: boardSize === 7 },
  ];
}

const HANDICAP_OPTIONS = [0, 2, 4, 6, 8];

function SegmentedControl<T extends string | number>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const selectedIndex = options.findIndex(o => o.value === value);

  return (
    <div className="relative flex bg-surface-base rounded-lg p-1">
      {/* Sliding pill */}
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
  const [timeLimit, setTimeLimit] = useState(90);
  const [boardSize, setBoardSize] = useState<number>(7);
  const [players, setPlayers] = useState<PlayerColor[]>(['R', 'B']);
  const [playerTypes, setPlayerTypes] = useState<Partial<Record<PlayerColor, PlayerType>>>({ R: 'human', B: 'beginner' });
  const [handicaps, setHandicaps] = useState<Handicaps>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  // Reset expert selections when board size changes away from 7×7
  useEffect(() => {
    if (boardSize !== 7) {
      setPlayerTypes(prev => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(next)) {
          if (v === 'expert') next[k as PlayerColor] = 'advanced';
        }
        return next;
      });
    }
  }, [boardSize]);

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
    setPlayerTypes(prev => {
      const next = { ...prev };
      delete next[player];
      return next;
    });
    setHandicaps(prev => {
      const next = { ...prev };
      delete next[player];
      return next;
    });
  };

  const setPlayerType = (player: PlayerColor, type: PlayerType) => {
    setPlayerTypes(prev => ({ ...prev, [player]: type }));
  };

  const setHandicap = (player: PlayerColor, points: number) => {
    setHandicaps(prev => {
      const next = { ...prev };
      if (points === 0) delete next[player];
      else next[player] = points;
      return next;
    });
  };

  const handleStart = () => {
    const aiConfig: Partial<Record<PlayerColor, AIDifficulty>> = {};
    for (const p of players) {
      const type = playerTypes[p] ?? 'human';
      if (type !== 'human') {
        aiConfig[p] = type;
      }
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
        <h2 className="text-xl font-serif font-medium tracking-tight">New game</h2>

        {/* Board size */}
        <div className="flex flex-col gap-2">
          <span className="text-sm text-ink-3">Board</span>
          <SegmentedControl
            options={VALID_BOARD_SIZES.map(s => ({ value: s, label: `${s}×${s}` }))}
            value={boardSize}
            onChange={setBoardSize}
          />
        </div>

        {/* Time per move */}
        <div className="flex flex-col gap-2">
          <span className="text-sm text-ink-3">Time per move</span>
          <SegmentedControl
            options={TIME_PRESETS.map(p => ({ value: p.value, label: p.label }))}
            value={timeLimit}
            onChange={setTimeLimit}
          />
        </div>

        {/* Player list */}
        <div className="flex flex-col gap-2">
          <table className="w-full border-separate border-spacing-y-1">
            <thead>
              <tr>
                <th className="text-sm font-normal text-ink-3 text-left pl-1 pb-1">Players</th>
                <th className="text-xs font-normal text-ink-4 text-left pl-2 pb-1">Type</th>
                <th className="text-xs font-normal text-ink-4 text-center pb-1 w-20">Handicap</th>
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
                          onChange={e => setPlayerType(player, e.target.value as PlayerType)}
                          className={typeSelectClass(type)}
                        >
                          {getPlayerTypeOptions(boardSize).map(opt => (
                            <option key={opt.value} value={opt.value} disabled={!opt.enabled}>
                              {opt.label}{!opt.enabled ? ' (7×7 only)' : ''}
                            </option>
                          ))}
                        </select>
                        {chevron}
                      </div>
                    </td>
                    <td className="bg-surface-base/50 py-2.5 px-2 w-20">
                      <div className="relative">
                        <select
                          value={handicap}
                          onChange={e => setHandicap(player, Number(e.target.value))}
                          className={handicapSelectClass(handicap)}
                        >
                          {HANDICAP_OPTIONS.map(pts => (
                            <option key={pts} value={pts}>
                              {pts === 0 ? '—' : `+${pts}`}
                            </option>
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
              <Plus size={14} /> Add player
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3 justify-end mt-1">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-ink-3 hover:bg-surface-base hover:text-ink-1 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleStart}
            className="px-5 py-2 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-md shadow-accent/20 transition-all cursor-pointer"
          >
            Start game
          </button>
        </div>
      </div>
    </dialog>
  );
}
