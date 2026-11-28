'use client';

import { useEffect } from 'react';
import { useLocalGame } from '@/store/LocalGameProvider';
import { readBotLevel } from '@/lib/botLevel';
import { Game } from '@/components/Game';

/**
 * `/`, the play tab: the board for the root local match. The board renders
 * straight away (also in the server HTML), showing the default setup. Once
 * the saved match has loaded it takes over; with nothing saved, a fresh match
 * starts against the remembered bot level. Input waits until then, so a tap
 * can't land on a board that's about to be replaced.
 */
export function LocalGameScreen() {
  const { ready, hasMatch, newGame } = useLocalGame();

  useEffect(() => {
    if (!ready || hasMatch) return;
    queueMicrotask(() => newGame(40, 7, ['R', 'B'], {}, { B: readBotLevel() }));
  }, [ready, hasMatch, newGame]);

  return (
    <div className={ready && hasMatch ? undefined : 'pointer-events-none'}>
      <Game />
    </div>
  );
}
