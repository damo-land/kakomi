import { useParams } from 'react-router-dom';
import { PublicProfileScreen } from '@/components/screens/PublicProfileScreen';

export function ProfileUser() {
  const { username } = useParams<{ username: string }>();
  return <PublicProfileScreen username={username ?? ''} />;
}
