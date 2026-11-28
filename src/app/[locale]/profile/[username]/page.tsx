'use client';

import { useParams } from 'next/navigation';
import { PublicProfileScreen } from '@/components/screens/PublicProfileScreen';

export default function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  return <PublicProfileScreen username={username} />;
}
