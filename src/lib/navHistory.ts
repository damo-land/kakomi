/**
 * In-app history depth, so a back link knows whether `history.back()` stays
 * inside the app. At the first entry (cold start, deep link, push tap,
 * reload of a shared URL) going back would do nothing in the native shell,
 * so callers use a fallback route instead.
 *
 * How it works: `installNavHistory()` wraps `history.pushState` and
 * `history.replaceState` once and stamps every entry with its index
 * (`__kIdx`). A push adds one, a replace keeps the current index, and
 * `popstate` (back or forward) reads the index of the entry it lands on.
 * Both routers (Next app router and react-router) navigate through
 * `window.history.pushState/replaceState`, so this sees every navigation,
 * and replace navigations never count as a step.
 *
 * In the SPA, react-router already stamps entries with `idx`, which wins
 * when present.
 */

const KEY = '__kIdx';

let installed = false;
let currentIdx = 0;

function readIdx(state: unknown): number | null {
  if (state && typeof state === 'object' && KEY in state) {
    const v = (state as Record<string, unknown>)[KEY];
    if (typeof v === 'number') return v;
  }
  return null;
}

function stamp(data: unknown, idx: number): unknown {
  if (data === null || data === undefined) return { [KEY]: idx };
  if (typeof data === 'object') return { ...(data as Record<string, unknown>), [KEY]: idx };
  return data;
}

/** Wrap the History API once. Safe to call repeatedly (StrictMode). Never restored. */
export function installNavHistory(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const h = window.history;
  // A reload keeps history.state, so the index survives it.
  currentIdx = readIdx(h.state) ?? 0;

  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);

  h.pushState = function pushState(data: unknown, unused: string, url?: string | URL | null) {
    currentIdx += 1;
    return push(stamp(data, currentIdx), unused, url);
  };
  h.replaceState = function replaceState(data: unknown, unused: string, url?: string | URL | null) {
    return replace(stamp(data, currentIdx), unused, url);
  };

  window.addEventListener('popstate', (e: PopStateEvent) => {
    currentIdx = readIdx(e.state) ?? 0;
  });

  // Stamp the entry we started on, so coming back to it reads 0.
  if (readIdx(h.state) === null) replace(stamp(h.state, currentIdx), '');
}

/** True when there is an in-app entry behind the current one. */
export function canGoBack(): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: unknown } | null;
  if (state && typeof state.idx === 'number') return state.idx > 0;
  return currentIdx > 0;
}
