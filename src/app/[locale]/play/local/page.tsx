'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';

/** The local board now lives at `/` (the play tab). Old links land there. */
export default function LocalGamePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/');
  }, [router]);
  return null;
}
