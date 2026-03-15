'use client';

import { useRef, useEffect } from 'react';

interface RulesPanelProps {
  open: boolean;
  onClose: () => void;
}

export function RulesPanel({ open, onClose }: RulesPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="m-auto rounded-2xl p-0 shadow-2xl bg-zinc-900 text-zinc-100 max-w-lg w-full animate-dialog-in border-none outline-none"
    >
      <div className="p-7 flex flex-col gap-5 max-h-[80dvh]">
        <h2 className="text-xl font-bold tracking-tight">Game rules</h2>

        <div className="flex-1 overflow-y-auto space-y-5 text-sm text-zinc-300 pr-2 scrollbar-subtle">
          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Objective</h3>
            <p>Move your pieces and build walls to carve out <strong>territory</strong> — enclosed areas containing only your pieces. The player with the most territory wins.</p>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Setup</h3>
            <ul className="list-disc ml-5 space-y-1">
              <li>Choose a board size (7×7, 9×9, or 13×13) and 2–4 players</li>
              <li>Each player starts with pieces in fixed positions</li>
              <li>Additional pieces are placed alternately in a snake draft</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Each turn</h3>
            <ol className="list-decimal ml-5 space-y-2">
              <li>
                <strong>Select</strong> one of your pieces
              </li>
              <li>
                <strong>Move</strong> 0, 1, or 2 steps
                <ul className="list-disc ml-5 mt-1 space-y-0.5 text-zinc-400">
                  <li>Each step: up, down, left, or right</li>
                  <li>Cannot cross walls or pass through other pieces</li>
                </ul>
              </li>
              <li>
                <strong>Build a wall</strong> on any open side of your piece&apos;s current square
              </li>
            </ol>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Walls</h3>
            <ul className="list-disc ml-5 space-y-1">
              <li>Walls are <strong>permanent</strong> once placed</li>
              <li>The board&apos;s outer edge counts as a wall</li>
              <li>Walls appear as <span className="text-rose-400 font-semibold">colored</span> borders on the board</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Game end</h3>
            <p>The game ends when all empty cells on the board belong to a single player&apos;s territory (enclosed by that player&apos;s pieces and walls).</p>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Scoring</h3>
            <ul className="list-disc ml-5 space-y-1">
              <li>Each territory square = <strong>1 point</strong></li>
              <li>Highest total score wins</li>
              <li>If tied: player with the <strong>largest single territory</strong> wins</li>
              <li>If still tied: draw</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Handicap</h3>
            <ul className="list-disc ml-5 space-y-1">
              <li>A <strong>territory bonus</strong> can be given to any player to balance skill differences</li>
              <li>The bonus points are added to that player&apos;s final score</li>
              <li>All players still have the same stones, moves, and walls</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">Time limit</h3>
            <p>Configurable per game. If time runs out, a random move and wall placement are made automatically.</p>
          </section>

          <section>
            <h3 className="font-semibold text-base text-zinc-100 mb-2">AI opponent</h3>
            <p>Any player can be set to AI in the new game dialog. The AI evaluates moves based on territory control, stone mobility, and board influence. The timer is paused during AI turns.</p>
          </section>
        </div>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg text-sm font-bold bg-indigo-500 text-white hover:bg-indigo-400 shadow-md shadow-indigo-500/20 transition-all cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </dialog>
  );
}
