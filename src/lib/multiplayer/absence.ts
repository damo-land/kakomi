import type { PlayerColor } from '@/lib/types';

/** How a player went missing. 'left': they left the match screen (closed the
 *  page, went back, switched screens). 'connection': their presence dropped
 *  without a goodbye, which is also what backgrounding the app looks like. */
export type AbsenceReason = 'left' | 'connection';

/** Return windows. Leaving on purpose gets 10 seconds; a dropped connection
 *  (or answering a text) gets a minute before it forfeits a rated game. */
export const RETURN_WINDOW_MS: Record<AbsenceReason, number> = {
  left: 10_000,
  connection: 60_000,
};

export interface AbsentEntry {
  deadline: number;
  reason: AbsenceReason;
}

export type Absences = Partial<Record<PlayerColor, AbsentEntry>>;

/** A player went missing. A later, stricter signal shortens the window (a
 *  dropped connection followed by an explicit 'left'); it never lengthens. */
export function markAbsent(abs: Absences, player: PlayerColor, reason: AbsenceReason, now: number): Absences {
  const deadline = now + RETURN_WINDOW_MS[reason];
  const current = abs[player];
  if (current && current.deadline <= deadline) return abs;
  return { ...abs, [player]: { deadline, reason } };
}

/** They're back: no forfeit. */
export function markReturned(abs: Absences, player: PlayerColor): Absences {
  if (!abs[player]) return abs;
  const next = { ...abs };
  delete next[player];
  return next;
}

/** Whether a window's deadline has passed and the forfeit may go out.
 *  We only act on what we can trust: we must be connected, have presence
 *  from after our latest (re)subscribe, and still not see the player. When
 *  we lose our own connection every window is cancelled instead (see
 *  OnlineGameScreen), because our view of who is online is stale then. */
export function dueForfeits(
  abs: Absences,
  now: number,
  ctx: { connected: boolean; presenceFresh: boolean; online: ReadonlySet<PlayerColor> },
): PlayerColor[] {
  if (!ctx.connected || !ctx.presenceFresh) return [];
  return (Object.keys(abs) as PlayerColor[]).filter(
    p => abs[p]!.deadline <= now && !ctx.online.has(p),
  );
}

/** Windows that ran out while the player is visibly online: they never really
 *  left (a 'left' with no presence drop, e.g. a second tab), so clear them
 *  rather than leave the countdown stuck at 0:00. Same trust rules as
 *  dueForfeits. */
export function returnedAtDeadline(
  abs: Absences,
  now: number,
  ctx: { connected: boolean; presenceFresh: boolean; online: ReadonlySet<PlayerColor> },
): PlayerColor[] {
  if (!ctx.connected || !ctx.presenceFresh) return [];
  return (Object.keys(abs) as PlayerColor[]).filter(
    p => abs[p]!.deadline <= now && ctx.online.has(p),
  );
}

/** Whole seconds left in a window, for the countdown. */
export function secondsLeft(entry: AbsentEntry, now: number): number {
  return Math.max(0, Math.ceil((entry.deadline - now) / 1000));
}
