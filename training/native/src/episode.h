#pragma once
#include "game.h"
#include "mcts.h"

#include <cstdint>
#include <optional>
#include <vector>

constexpr int MAX_MOVES = 200;

struct TrainingExample {
    float board_tensor[TENSOR_SIZE];    // 17*7*7 = 833 floats
    float policy[ACTION_SIZE];          // 833 floats (zeros if no policy)
    bool has_policy;                    // false for playout-cap fast-search moves
    float value;                        // mixed value target
    float ownership[N * N];             // 7*7 ownership map
    float score;                        // player-relative score
};

// Run one complete self-play episode.
// Returns vector of training examples, or empty vector if episode was discarded.
std::vector<TrainingExample> run_episode(
    PredictFn predict_fn,
    int num_mcts_sims,
    int temp_threshold,
    float playout_cap_prob,
    int gumbel_top_k,
    float gumbel_scale,
    float maxvisit_init,
    float value_scale,
    uint64_t seed
);

// Batcher-based version: uses CppBatcher for batched inference (no per-call GIL).
std::vector<TrainingExample> run_episode_batched(
    CppBatcher* batcher,
    int num_mcts_sims,
    int temp_threshold,
    float playout_cap_prob,
    int gumbel_top_k,
    float gumbel_scale,
    float maxvisit_init,
    float value_scale,
    uint64_t seed
);
