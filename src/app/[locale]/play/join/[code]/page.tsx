'use client';

import { useParams } from 'next/navigation';
import { JoinScreen } from '@/components/screens/JoinScreen';

export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  return <JoinScreen code={code} />;
}
