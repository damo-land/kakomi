import { PlayerColor } from '@/lib/types';

export type AIDifficulty = 'beginner' | 'advanced' | 'expert';

export interface EvalWeights {
  territory: number;
  regionalControl: number;
  enclosureBonus: number;
  mobility: number;
  wallQuality: number;
  stoneSpreading: number;
  territoryPreservation: number;
}

export interface AIConfig {
  /** Time limit in milliseconds for the search. Iterative deepening fills this budget. */
  timeLimitMs: number;
  /** Max candidates to evaluate at each deeper level. 0 = all. */
  pruneWidth: number;
  noisePercent: number;
  topNRandomSelection: number;
  weights: EvalWeights;
}

export interface AIPlayerConfig {
  player: PlayerColor;
  difficulty: AIDifficulty;
}

export const DIFFICULTY_CONFIGS: Record<AIDifficulty, AIConfig> = {
  beginner: {
    timeLimitMs: 1000,
    pruneWidth: 0,
    noisePercent: 10,
    topNRandomSelection: 3,
    weights: {
      territory: 3.0,
      regionalControl: 1.5,
      enclosureBonus: 1.0,
      mobility: 2.0,
      wallQuality: 1.0,
      stoneSpreading: 0.5,
      territoryPreservation: 1.5,
    },
  },
  advanced: {
    timeLimitMs: 2500,
    pruneWidth: 8,
    noisePercent: 0,
    topNRandomSelection: 1,
    weights: {
      territory: 5.0,
      regionalControl: 3.0,
      enclosureBonus: 2.0,
      mobility: 1.5,
      wallQuality: 1.5,
      stoneSpreading: 0.2,
      territoryPreservation: 2.5,
    },
  },
  expert: {
    timeLimitMs: 3000,
    pruneWidth: 0,
    noisePercent: 0,
    topNRandomSelection: 1,
    weights: {
      territory: 5.0,
      regionalControl: 3.0,
      enclosureBonus: 2.0,
      mobility: 1.5,
      wallQuality: 1.5,
      stoneSpreading: 0.2,
      territoryPreservation: 2.5,
    },
  },
};
