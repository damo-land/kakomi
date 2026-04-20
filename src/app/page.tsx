import { Suspense } from 'react';
import { Game } from '@/components/Game';

export default function Home() {
  return (
    <Suspense>
      <Game />
    </Suspense>
  );
}
