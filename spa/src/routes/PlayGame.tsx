import { useParams } from 'react-router-dom';
import { OnlineGameScreen } from '@/components/screens/OnlineGameScreen';

export function PlayGame() {
  const { gameId } = useParams<{ gameId: string }>();

  if (!gameId) {
    return (
      <div className="min-h-dvh bg-paper flex items-center justify-center pt-[var(--top-pad)]">
        <p className="type-body text-coral-deep">No game specified</p>
      </div>
    );
  }

  return <OnlineGameScreen gameId={gameId} />;
}
