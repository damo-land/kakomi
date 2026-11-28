import { useParams } from 'react-router-dom';
import { JoinScreen } from '@/components/screens/JoinScreen';

export function JoinGame() {
  const { code } = useParams<{ code: string }>();
  return <JoinScreen code={code ?? ''} />;
}
