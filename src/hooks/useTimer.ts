import { useEffect, useRef } from 'react';
import { Phase } from '@/lib/types';

const ACTIVE_PHASES: Phase[] = ['selecting', 'moving', 'walling'];

export function useTimer(
  phase: Phase,
  turnTimeRemaining: number,
  turnTimeLimit: number,
  tickTimer: () => void,
  timeout: () => void,
  paused: boolean = false,
  /** Changes each turn to guarantee the timer effect re-fires. */
  turnKey: string = '',
) {
  const timeoutFiredRef = useRef(false);

  useEffect(() => {
    if (turnTimeRemaining === turnTimeLimit) {
      timeoutFiredRef.current = false;
    }
  }, [turnTimeRemaining, turnTimeLimit]);

  useEffect(() => {
    if (!ACTIVE_PHASES.includes(phase)) return;
    if (turnTimeLimit === 0) return;
    if (paused) return;

    if (turnTimeRemaining <= 0 && !timeoutFiredRef.current) {
      timeoutFiredRef.current = true;
      timeout();
      return;
    }

    const id = setInterval(() => {
      tickTimer();
    }, 1000);

    return () => clearInterval(id);
  }, [phase, turnTimeRemaining, turnTimeLimit, tickTimer, timeout, paused, turnKey]);
}
