'use client';

import { useRef, useEffect, useState } from 'react';
import { VALID_BOARD_SIZES, VALID_PLAYER_COUNTS, PLAYER_COLORS, PLAYER_CONFIG, PlayerColor, Handicap, AIDifficulty } from '@/lib/types';

interface NewGameDialogProps {
  open: boolean;
  onClose: () => void;
  onStart: (timeLimit: number, boardSize: number, playerCount: number, handicap: Handicap | null, aiPlayers: PlayerColor[], aiDifficulty: AIDifficulty) => void;
}

const TIME_PRESETS = [
  { label: '60s', value: 60 },
  { label: '90s', value: 90 },
  { label: '120s', value: 120 },
  { label: '\u221E', value: 0 },
];

const DIFFICULTY_OPTIONS: { value: AIDifficulty; label: string; enabled: boolean }[] = [
  { value: 'beginner', label: 'Beginner', enabled: true },
  { value: 'advanced', label: 'Advanced', enabled: true },
  { value: 'expert', label: 'Expert', enabled: false },
];

export function NewGameDialog({ open, onClose, onStart }: NewGameDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [timeLimit, setTimeLimit] = useState(90);
  const [boardSize, setBoardSize] = useState<number>(7);
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [handicapPoints, setHandicapPoints] = useState(0);
  const [handicapPlayer, setHandicapPlayer] = useState<PlayerColor>('B');
  const [aiPlayerSet, setAiPlayerSet] = useState<Set<PlayerColor>>(new Set());
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('beginner');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      dialog.showModal();
    } else {
      dialog.close();
    }
  }, [open]);

  const handlePreset = (value: number) => {
    setTimeLimit(value);
  };

  const activePlayers = PLAYER_COLORS.slice(0, playerCount);

  // Reset handicap player and AI players when player count changes
  const handlePlayerCountChange = (count: number) => {
    setPlayerCount(count);
    const newActive = PLAYER_COLORS.slice(0, count);
    if (!newActive.includes(handicapPlayer)) {
      setHandicapPlayer(newActive[1] ?? newActive[0]);
    }
    setAiPlayerSet(prev => {
      const next = new Set<PlayerColor>();
      for (const p of prev) {
        if (newActive.includes(p)) next.add(p);
      }
      return next;
    });
  };

  const toggleAI = (player: PlayerColor) => {
    setAiPlayerSet(prev => {
      const next = new Set(prev);
      if (next.has(player)) {
        next.delete(player);
      } else {
        next.add(player);
      }
      return next;
    });
  };

  const hasAnyAI = aiPlayerSet.size > 0;

  const handleStart = () => {
    const handicap: Handicap | null = handicapPoints > 0
      ? { player: handicapPlayer, points: handicapPoints }
      : null;
    onStart(timeLimit, boardSize, playerCount, handicap, Array.from(aiPlayerSet), aiDifficulty);
    onClose();
  };

  const isPresetActive = (value: number) => timeLimit === value;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="m-auto rounded-2xl p-0 shadow-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 max-w-sm w-full animate-dialog-in"
    >
      <div className="p-6 flex flex-col gap-5">
        <h2 className="text-xl font-bold tracking-tight">New game</h2>

        {/* Board Size */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-zinc-400">Board size</label>
          <div className="grid grid-cols-3 gap-2">
            {VALID_BOARD_SIZES.map(size => (
              <button
                key={size}
                onClick={() => setBoardSize(size)}
                className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all cursor-pointer
                  ${boardSize === size
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-500/20'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100'
                  }`}
              >
                {size}×{size}
              </button>
            ))}
          </div>
        </div>

        {/* Players */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-zinc-400">Players</label>
          <div className="grid grid-cols-3 gap-2">
            {VALID_PLAYER_COUNTS.map(count => (
              <button
                key={count}
                onClick={() => handlePlayerCountChange(count)}
                className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all cursor-pointer
                  ${playerCount === count
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-500/20'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100'
                  }`}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        {/* Human / AI Toggle */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-zinc-400">Player type</label>
          <div className="flex flex-col gap-1.5">
            {activePlayers.map(player => {
              const config = PLAYER_CONFIG[player];
              const isAI = aiPlayerSet.has(player);
              return (
                <button
                  key={player}
                  onClick={() => toggleAI(player)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-800/80 hover:bg-zinc-700 transition-all cursor-pointer text-left"
                >
                  <span className={`inline-block w-4 h-4 rounded-full ${config.bg} shadow-sm ${config.shadow}`} />
                  <span className="text-sm font-medium text-zinc-200 flex-1">{config.name}</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full transition-colors ${
                    isAI
                      ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                      : 'bg-zinc-700/50 text-zinc-400 border border-zinc-600/30'
                  }`}>
                    {isAI ? 'AI' : 'Human'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* AI Difficulty */}
        {hasAnyAI && (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-zinc-400">AI difficulty</label>
            <div className="grid grid-cols-3 gap-2">
              {DIFFICULTY_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => opt.enabled && setAiDifficulty(opt.value)}
                  disabled={!opt.enabled}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all
                    ${!opt.enabled
                      ? 'bg-zinc-800/50 text-zinc-600 border-zinc-700/50 cursor-not-allowed'
                      : aiDifficulty === opt.value
                        ? 'bg-violet-500 text-white border-violet-400 shadow-md shadow-violet-500/20 cursor-pointer'
                        : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100 cursor-pointer'
                    }`}
                >
                  {opt.label}
                  {!opt.enabled && <span className="block text-[10px] text-zinc-600 font-normal">coming soon</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Handicap */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-zinc-400">Handicap</label>
          <div className="grid grid-cols-5 gap-2">
            {[0, 2, 4, 6, 8].map(pts => (
              <button
                key={pts}
                onClick={() => setHandicapPoints(pts)}
                className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all cursor-pointer
                  ${handicapPoints === pts
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-500/20'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100'
                  }`}
              >
                {pts === 0 ? 'None' : `+${pts}`}
              </button>
            ))}
          </div>
          {handicapPoints > 0 && (
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm text-zinc-400">For:</span>
              <div className="flex gap-2">
                {activePlayers.map(player => {
                  const config = PLAYER_CONFIG[player];
                  return (
                    <button
                      key={player}
                      onClick={() => setHandicapPlayer(player)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all cursor-pointer
                        ${handicapPlayer === player
                          ? 'bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-500/20'
                          : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100'
                        }`}
                    >
                      <span className={`inline-block w-3.5 h-3.5 rounded-full ${config.bg}`} />
                      {config.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Turn Timer */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-zinc-400">Time per move</label>
          <div className="grid grid-cols-4 gap-2">
            {TIME_PRESETS.map(p => (
              <button
                key={p.value}
                onClick={() => handlePreset(p.value)}
                className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all cursor-pointer
                  ${isPresetActive(p.value)
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-500/20'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100'
                  }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3 justify-end mt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-zinc-700 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleStart}
            className="px-5 py-2 rounded-lg text-sm font-bold bg-indigo-500 text-white hover:bg-indigo-400 shadow-md shadow-indigo-500/20 transition-all cursor-pointer"
          >
            Start game
          </button>
        </div>
      </div>
    </dialog>
  );
}
