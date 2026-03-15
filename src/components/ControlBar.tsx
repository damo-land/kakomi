'use client';

interface ControlBarProps {
  onUndo: () => void;
  onRedo: () => void;
  onNewGame: () => void;
  onRules: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const btnClass = 'px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-150 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed bg-zinc-800 text-zinc-400 border-zinc-700/60 hover:bg-zinc-700 hover:text-zinc-200 active:scale-95';

export function ControlBar({ onUndo, onRedo, onNewGame, onRules, canUndo, canRedo }: ControlBarProps) {
  return (
    <div className="flex items-center justify-center gap-2 mt-2">
      <button onClick={onUndo} disabled={!canUndo} className={btnClass}>
        ⟲ Undo
      </button>
      <button onClick={onRedo} disabled={!canRedo} className={btnClass}>
        ⟳ Redo
      </button>
      <button onClick={onNewGame} className={btnClass}>
        ⚙ New game
      </button>
      <button onClick={onRules} className={btnClass}>
        ? Rules
      </button>
    </div>
  );
}
