#include "episode.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <random>

// Compute per-cell ownership from terminal board state.
// +1 = player 1 territory/stone, -1 = player 2, 0 = neutral
static void compute_final_ownership(const Board& board, float* ownership) {
    std::memset(ownership, 0, N * N * sizeof(float));

    uint64_t t1, t2;
    board.get_territory_map(t1, t2);

    for (int y = 0; y < N; ++y) {
        for (int x = 0; x < N; ++x) {
            int bit = bit_idx(y, x);
            if (t1 & (1ULL << bit)) ownership[y * N + x] = 1.0f;
            else if (t2 & (1ULL << bit)) ownership[y * N + x] = -1.0f;
            // Mark stone positions as owned by the stone's player
            if (board.stones[y][x] != 0)
                ownership[y * N + x] = static_cast<float>(board.stones[y][x]);
        }
    }
}

// Compute final score difference (P1 territory - P2 territory)
static int compute_final_score(const Board& board) {
    int s1, s2;
    board.get_scores(s1, s2);
    return s1 - s2;
}

// Transform ownership map with symmetry transform
static void transform_ownership(const float* src, float* dst, int sym_idx) {
    auto& t = SYMMETRY_TRANSFORMS[sym_idx];
    std::memset(dst, 0, N * N * sizeof(float));
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            int ny = t.map_y[y][x];
            int nx = t.map_x[y][x];
            dst[ny * N + nx] = src[y * N + x];
        }
}

// Intermediate data collected during self-play (before game outcome is known)
struct MoveRecord {
    float board_tensor[TENSOR_SIZE];
    float policy[ACTION_SIZE];
    bool has_policy;
    int player;    // +1 or -1
    int sym_idx;   // which symmetry was applied
};

// Internal: shared episode logic, takes a pre-constructed MCTS
static std::vector<TrainingExample> run_episode_impl(
    WallGoGame& game, MCTS& mcts,
    int num_mcts_sims,
    int temp_threshold,
    float playout_cap_prob,
    uint64_t seed
) {

    std::mt19937_64 rng(seed);
    std::uniform_real_distribution<float> uniform(0.0f, 1.0f);

    std::vector<MoveRecord> records;
    Board board = game.getInitBoard();
    int cur_player = 1;
    int episode_step = 0;

    int full_sims = num_mcts_sims;
    int fast_sims = std::max(full_sims / 4, 10);

    while (true) {
        episode_step++;
        if (episode_step > MAX_MOVES) return {};

        Board canonical = game.getCanonicalForm(board, cur_player);

        bool use_full = uniform(rng) < playout_cap_prob;
        int sims = use_full ? full_sims : fast_sims;

        // The training target is ALWAYS the full improved policy (temp=1).
        // Temperature only affects move SELECTION below — storing a temp=0
        // one-hot as the target would throw away the search's distribution
        // information for every move past temp_threshold.
        float pi[ACTION_SIZE];
        mcts.getActionProb(canonical, 1.0f, sims, pi);

        // Check valid
        float pi_sum = 0.0f;
        for (int a = 0; a < ACTION_SIZE; ++a) pi_sum += pi[a];
        if (pi_sum < 1e-8f) return {};

        // Get all 8 symmetries, pick one at random
        float all_tensors[8 * TENSOR_SIZE];
        float all_pis[8 * ACTION_SIZE];
        game.getSymmetries(canonical, pi, all_tensors, all_pis);

        std::uniform_int_distribution<int> sym_dist(0, 7);
        int sym_idx = sym_dist(rng);

        MoveRecord rec;
        std::memcpy(rec.board_tensor, all_tensors + sym_idx * TENSOR_SIZE,
                     TENSOR_SIZE * sizeof(float));
        if (use_full) {
            std::memcpy(rec.policy, all_pis + sym_idx * ACTION_SIZE,
                         ACTION_SIZE * sizeof(float));
            rec.has_policy = true;
        } else {
            std::memset(rec.policy, 0, ACTION_SIZE * sizeof(float));
            rec.has_policy = false;
        }
        rec.player = cur_player;
        rec.sym_idx = sym_idx;
        records.push_back(rec);

        // Select action: sample for exploration early, argmax after threshold
        int action = 0;
        if (episode_step < temp_threshold) {
            float r = uniform(rng) * pi_sum;  // scale by sum to absorb float rounding
            float cumsum = 0.0f;
            for (int a = 0; a < ACTION_SIZE; ++a) {
                cumsum += pi[a];
                if (cumsum >= r) { action = a; break; }
            }
        } else {
            float best = -1.0f;
            for (int a = 0; a < ACTION_SIZE; ++a) {
                if (pi[a] > best) { best = pi[a]; action = a; }
            }
        }

        auto [next_board, next_player] = game.getNextState(board, cur_player, action);
        board = next_board;
        cur_player = next_player;

        // Check game end
        float result = game.getGameEnded(board, cur_player);
        if (result != 0.0f) {
            // Game over — compute ownership and score
            float ownership[N * N];
            compute_final_ownership(board, ownership);
            int score_diff = compute_final_score(board);

            std::vector<TrainingExample> examples;
            examples.reserve(records.size());

            for (auto& rec : records) {
                TrainingExample ex;
                std::memcpy(ex.board_tensor, rec.board_tensor, sizeof(ex.board_tensor));
                if (rec.has_policy) {
                    std::memcpy(ex.policy, rec.policy, sizeof(ex.policy));
                    ex.has_policy = true;
                } else {
                    std::memset(ex.policy, 0, sizeof(ex.policy));
                    ex.has_policy = false;
                }

                int player_sign = (rec.player == 1) ? 1 : -1;

                // Transform ownership with same symmetry as board tensor
                float own_transformed[N * N];
                transform_ownership(ownership, own_transformed, rec.sym_idx);
                // Make player-relative
                for (int i = 0; i < N * N; ++i)
                    ex.ownership[i] = own_transformed[i] * player_sign;

                // Value target: pure game result (win probability signal).
                // Score margin lives in the dedicated score head — mixing it
                // into the value target makes the net maximize territory
                // instead of win probability.
                float binary_outcome = result;
                if (rec.player != cur_player) binary_outcome = -binary_outcome;
                ex.value = binary_outcome;

                ex.score = static_cast<float>(score_diff * player_sign);

                examples.push_back(ex);
            }
            return examples;
        }
    }
}

// Public API: PredictFn version (legacy, per-call Python callback)
std::vector<TrainingExample> run_episode(
    PredictFn predict_fn,
    int num_mcts_sims, int temp_threshold, float playout_cap_prob,
    int gumbel_top_k, float gumbel_scale,
    float maxvisit_init, float value_scale, uint64_t seed
) {
    WallGoGame game;
    MCTS mcts(game, predict_fn, num_mcts_sims, gumbel_top_k,
              gumbel_scale, maxvisit_init, value_scale, seed);
    return run_episode_impl(game, mcts, num_mcts_sims, temp_threshold,
                            playout_cap_prob, seed);
}

// Public API: CppBatcher version (no per-call GIL)
std::vector<TrainingExample> run_episode_batched(
    CppBatcher* batcher,
    int num_mcts_sims, int temp_threshold, float playout_cap_prob,
    int gumbel_top_k, float gumbel_scale,
    float maxvisit_init, float value_scale, uint64_t seed
) {
    WallGoGame game;
    MCTS mcts(game, batcher, num_mcts_sims, gumbel_top_k,
              gumbel_scale, maxvisit_init, value_scale, seed);
    return run_episode_impl(game, mcts, num_mcts_sims, temp_threshold,
                            playout_cap_prob, seed);
}
