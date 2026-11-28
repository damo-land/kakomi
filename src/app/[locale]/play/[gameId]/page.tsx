'use client';

import { useParams } from 'next/navigation';
import { OnlineGameScreen } from '@/components/screens/OnlineGameScreen';

export default function OnlineGamePage() {
  const { gameId } = useParams<{ gameId: string }>();
  return <OnlineGameScreen gameId={gameId} />;
}
