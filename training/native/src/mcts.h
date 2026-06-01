#pragma once
#include "game.h"
#include "cpp_batcher.h"

#include <cstdint>
#include <functional>
#include <random>
#include <unordered_map>
#include <vector>

constexpr float MCTS_EPS = 1e-8f;

struct NodeData {
    float Ps[ACTION_SIZE];        // normalized policy
    float log_prior[ACTION_SIZE]; // raw log-probs from NN
    float valids[ACTION_SIZE];    // valid move mask
    float Qsa[ACTION_SIZE];      // Q-values (0-init)
    uint16_t Nsa[ACTION_SIZE];   // visit counts per action
    uint32_t Ns;                 // total visits
    float raw_v;                 // raw NN value
    float game_ended;            // 0 if not ended, else +1/-1/1e-4
    bool expanded;               // true if NN evaluated

    NodeData() : Ns(0), raw_v(0), game_ended(0), expanded(false) {
        std::memset(Ps, 0, sizeof(Ps));
        std::memset(log_prior, 0, sizeof(log_prior));
        std::memset(valids, 0, sizeof(valids));
        std::memset(Qsa, 0, sizeof(Qsa));
        std::memset(Nsa, 0, sizeof(Nsa));
        // Fill log_prior with -1e9 (invalid default)
        for (int i = 0; i < ACTION_SIZE; ++i) log_prior[i] = -1e9f;
    }
};

// Predict callback: takes board tensor float[17*7*7], returns (pi[833], value)
using PredictFn = std::function<std::pair<std::vector<float>, float>(const float* tensor)>;

class MCTS {
public:
    MCTS(const WallGoGame& game, PredictFn predict_fn,
         int num_sims, int top_k, float gumbel_scale,
         float maxvisit_init, float value_scale, uint64_t seed);

    // Batcher-based constructor: uses CppBatcher instead of per-call Python callback
    MCTS(const WallGoGame& game, CppBatcher* batcher,
         int num_sims, int top_k, float gumbel_scale,
         float maxvisit_init, float value_scale, uint64_t seed);

    // Run MCTS and write action probabilities to out[ACTION_SIZE]
    void getActionProb(const Board& canonical_board, float temp,
                       int num_sims, float* out_probs);

    void clear() { tree_.clear(); }

private:
    const WallGoGame& game_;
    PredictFn predict_fn_;       // legacy per-call callback
    CppBatcher* batcher_;        // C++ batch queue (preferred)

    std::unordered_map<uint64_t, NodeData> tree_;

    // RNG
    std::mt19937_64 rng_;

    // Parameters
    int default_sims_;
    int top_k_;
    float gumbel_scale_;
    float maxvisit_init_;
    float value_scale_;

    // Gumbel search
    void gumbelSearch(const Board& board, uint64_t root_hash,
                      int num_sims, float temp, float* out_probs);

    // Recursive tree search. Returns value from perspective of player who just moved.
    float search(const Board& board, int forced_action = -1);

    // Interior action selection
    int selectInterior(uint64_t hash);

    // Completed Q computation
    void computeCompletedQ(uint64_t hash, float raw_value, float* out_q);

    // Sequential halving visit sequence
    static void getConsideredVisitsSequence(int max_considered, int num_sims,
                                            std::vector<int>& out);

    // Helper: sample Gumbel(0,1)
    float sampleGumbel() {
        std::uniform_real_distribution<float> u(0.0f, 1.0f);
        float r = u(rng_);
        // Clamp to avoid log(0)
        r = std::max(r, 1e-10f);
        r = std::max(1.0f - r, 1e-10f);
        return -std::log(-std::log(r));
    }
};
