import type { AIDifficulty } from '@/lib/types';

/** The bot level a new 1 vs 1 match uses: the player's last pick, remembered
 *  per device. Default advanced. */
const KEY = 'kakomi.botLevel';
const LEVELS: AIDifficulty[] = ['beginner', 'advanced', 'expert'];

export function readBotLevel(): AIDifficulty {
  try {
    const v = localStorage.getItem(KEY);
    if (v && (LEVELS as string[]).includes(v)) return v as AIDifficulty;
  } catch {
    // storage blocked
  }
  return 'advanced';
}

export function saveBotLevel(level: AIDifficulty): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // storage blocked: the pick still applies to this match
  }
}
