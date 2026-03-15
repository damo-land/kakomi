import { PlayerColor } from '@/lib/types';

export type AIDifficulty = 'beginner' | 'advanced' | 'expert';

export interface EvalWeights {
  territory: number;
  regionalControl: number;
  enclosureBonus: number;
  mobility: number;
  wallQuality: number;
  stoneSpreading: number;
}

export interface AIConfig {
  searchDepth: number;
  /** Number of top depth-1 candidates to re-evaluate at depth-2. 0 = depth-1 only. */
  topCandidatesForDeepSearch: number;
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
    searchDepth: 1,
    topCandidatesForDeepSearch: 0,
    noisePercent: 10,
    topNRandomSelection: 3,
    weights: {
      territory: 3.0,
      regionalControl: 1.5,
      enclosureBonus: 1.0,
      mobility: 2.0,
      wallQuality: 1.0,
      stoneSpreading: 0.5,
    },
  },
  advanced: {
    searchDepth: 2,
    topCandidatesForDeepSearch: 8,
    noisePercent: 0,
    topNRandomSelection: 1,
    weights: {
      territory: 5.0,
      regionalControl: 3.0,
      enclosureBonus: 2.0,
      mobility: 1.5,
      wallQuality: 1.5,
      stoneSpreading: 0.2,
    },
  },
  expert: {
    searchDepth: 2,
    topCandidatesForDeepSearch: 0,
    noisePercent: 0,
    topNRandomSelection: 1,
    weights: {
      territory: 5.0,
      regionalControl: 3.0,
      enclosureBonus: 2.0,
      mobility: 1.5,
      wallQuality: 1.5,
      stoneSpreading: 0.2,
    },
  },
};
