'use client';

import { DotLoader } from './brand/DotLoader';

interface SpinnerProps {
  className?: string;
}

/** Loading = the five-dot fill loader (A6). Never a system spinner. */
export function Spinner({ className }: SpinnerProps) {
  return (
    <div className={`flex items-center justify-center ${className ?? ''}`}>
      <DotLoader />
    </div>
  );
}
