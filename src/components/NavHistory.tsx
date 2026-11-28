'use client';

import { useEffect } from 'react';
import { installNavHistory } from '@/lib/navHistory';

/**
 * Mounted once at each app root. Starts tracking in-app history depth so
 * `canGoBack()` (src/lib/navHistory.ts) can tell a back link whether there
 * is somewhere in the app to go back to. Renders nothing.
 */
export function NavHistory() {
  useEffect(() => {
    installNavHistory();
  }, []);
  return null;
}
