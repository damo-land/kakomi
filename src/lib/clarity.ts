declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clarity?: (...args: any[]) => void;
  }
}

export function trackEvent(name: string): void {
  if (typeof window !== 'undefined' && typeof window.clarity === 'function') {
    window.clarity('event', name);
  }
}
