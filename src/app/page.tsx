import { Suspense } from 'react';
import { GameStoreProvider } from '@/store/GameStoreProvider';
import { Game } from '@/components/Game';

export default function Home() {
  return (
    <Suspense>
      <GameStoreProvider>
        <Game />
      </GameStoreProvider>
    </Suspense>
  );
}
