#include "mcts.h"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <numeric>

MCTS::MCTS(const WallGoGame& game, PredictFn predict_fn,
           int num_sims, int top_k, float gumbel_scale,
           float maxvisit_init, float value_scale, uint64_t seed)
    : game_(game), predict_fn_(std::move(predict_fn)), batcher_(nullptr),
      rng_(seed), default_sims_(num_sims), top_k_(top_k),
      gumbel_scale_(gumbel_scale), maxvisit_init_(maxvisit_init),
      value_scale_(value_scale) {}

MCTS::MCTS(const WallGoGame& game, CppBatcher* batcher,
           int num_sims, int top_k, float gumbel_scale,
           float maxvisit_init, float value_scale, uint64_t seed)
    : game_(game), batcher_(batcher),
      rng_(seed), default_sims_(num_sims), top_k_(top_k),
      gumbel_scale_(gumbel_scale), maxvisit_init_(maxvisit_init),
      value_scale_(value_scale) {}

void MCTS::getActionProb(const Board& canonical_board, float temp,
                         int num_sims, float* out_probs) {
    int sims = (num_sims > 0) ? num_sims : default_sims_;
    uint64_t hash = game_.boardHash(canonical_board);

    // Ensure root is expanded
    if (tree_.find(hash) == tree_.end() || !tree_[hash].expanded) {
        search(canonical_board);
    }

    gumbelSearch(canonical_board, hash, sims, temp, out_probs);
}

// ---------------------------------------------------------------------------
// Sequential halving visit sequence (exact match of Python)
// ---------------------------------------------------------------------------

void MCTS::getConsideredVisitsSequence(int max_considered, int num_sims,
                                       std::vector<int>& out) {
    out.clear();
    out.reserve(num_sims);

    if (max_considered <= 1) {
        for (int i = 0; i < num_sims; ++i) out.push_back(i);
        return;
    }

    int log2max = static_cast<int>(std::ceil(std::log2(static_cast<double>(max_considered))));
    std::vector<int> visits(max_considered, 0);
    int num_considered = max_considered;

    while (static_cast<int>(out.size()) < num_sims) {
        int num_extra = std::max(1, num_sims / (log2max * num_considered));
        for (int e = 0; e < num_extra; ++e) {
            for (int i = 0; i < num_considered; ++i)
                out.push_back(visits[i]);
            for (int i = 0; i < num_considered; ++i)
                visits[i]++;
        }
        num_considered = std::max(2, num_considered / 2);
    }
    out.resize(num_sims);
}

// ---------------------------------------------------------------------------
// Completed Q-values with mixed value
// ---------------------------------------------------------------------------

void MCTS::computeCompletedQ(uint64_t hash, float raw_value, float* out_q) {
    auto it = tree_.find(hash);
    if (it == tree_.end()) {
        for (int a = 0; a < ACTION_SIZE; ++a) out_q[a] = -1e9f;
        return;
    }

    NodeData& node = it->second;
    int total_visits = node.Ns;

    // Prior-weighted average Q of visited children
    float weighted_q = 0.0f;
    float total_prior_visited = 0.0f;
    for (int a = 0; a < ACTION_SIZE; ++a) {
        if (node.valids[a] == 0.0f) continue;
        if (node.Nsa[a] > 0) {
            weighted_q += node.Ps[a] * node.Qsa[a];
            total_prior_visited += node.Ps[a];
        }
    }
    if (total_prior_visited > 0)
        weighted_q /= total_prior_visited;

    // Mixed value
    float mixed_value = (raw_value + total_visits * weighted_q) /
                        (total_visits + 1.0f);

    // Complete: actual Q for visited, mixed_value for unvisited
    for (int a = 0; a < ACTION_SIZE; ++a) {
        if (node.valids[a] == 0.0f) {
            out_q[a] = -1e9f;
        } else if (node.Nsa[a] > 0) {
            out_q[a] = node.Qsa[a];
        } else {
            out_q[a] = mixed_value;
        }
    }
}

// ---------------------------------------------------------------------------
// Gumbel root search with sequential halving
// ---------------------------------------------------------------------------

void MCTS::gumbelSearch(const Board& board, uint64_t root_hash,
                        int num_sims, float temp, float* out_probs) {
    auto& root = tree_[root_hash];

    // Collect valid actions
    std::vector<int> valid_indices;
    for (int a = 0; a < ACTION_SIZE; ++a)
        if (root.valids[a] > 0.0f)
            valid_indices.push_back(a);

    if (valid_indices.empty()) {
        std::memset(out_probs, 0, ACTION_SIZE * sizeof(float));
        return;
    }

    // Step 1: Gumbel-Top-k — sample noise ONCE
    float gumbel[ACTION_SIZE];
    if (gumbel_scale_ > 0) {
        for (int a = 0; a < ACTION_SIZE; ++a)
            gumbel[a] = sampleGumbel() * gumbel_scale_;
    } else {
        std::memset(gumbel, 0, sizeof(gumbel));
    }

    // Score for candidate selection: gumbel + log_prior
    float scores[ACTION_SIZE];
    std::fill(scores, scores + ACTION_SIZE, -1e9f);
    for (int a : valid_indices)
        scores[a] = gumbel[a] + root.log_prior[a];

    int k = std::min(top_k_, static_cast<int>(valid_indices.size()));

    // Top-k by score
    std::vector<int> sorted_actions(ACTION_SIZE);
    std::iota(sorted_actions.begin(), sorted_actions.end(), 0);
    std::partial_sort(sorted_actions.begin(), sorted_actions.begin() + k,
                      sorted_actions.end(),
                      [&](int a, int b) { return scores[a] > scores[b]; });

    std::vector<int> candidates(sorted_actions.begin(), sorted_actions.begin() + k);
    std::unordered_map<int, int> action_to_idx;
    for (int i = 0; i < k; ++i) action_to_idx[candidates[i]] = i;
    std::vector<int> candidate_visits(k, 0);

    // Step 2: Sequential halving with forced root actions
    std::vector<int> visit_sequence;
    getConsideredVisitsSequence(k, num_sims, visit_sequence);

    float completed_q[ACTION_SIZE];

    for (int sim = 0; sim < num_sims; ++sim) {
        int considered_visit = visit_sequence[sim];

        // Compute completed Q
        computeCompletedQ(root_hash, root.raw_v, completed_q);

        // Rescale Q to [0, 1] among candidates
        float q_min = 1e9f, q_max = -1e9f;
        for (int i = 0; i < k; ++i) {
            float q = completed_q[candidates[i]];
            q_min = std::min(q_min, q);
            q_max = std::max(q_max, q);
        }
        float q_range = std::max(q_max - q_min, MCTS_EPS);

        float rescaled_q[ACTION_SIZE];
        std::fill(rescaled_q, rescaled_q + ACTION_SIZE, 0.0f);
        for (int a : valid_indices)
            rescaled_q[a] = (completed_q[a] - q_min) / q_range;

        // Sigma
        int max_cv = *std::max_element(candidate_visits.begin(), candidate_visits.end());
        float sigma = (maxvisit_init_ + max_cv) * value_scale_;

        // Select candidate with penalty
        int best_action = candidates[0];
        float best_score = -1e30f;
        for (int idx = 0; idx < k; ++idx) {
            if (candidate_visits[idx] != considered_visit) continue;
            int a = candidates[idx];
            float score = gumbel[a] + root.log_prior[a] + sigma * rescaled_q[a];
            if (score > best_score) {
                best_score = score;
                best_action = a;
            }
        }

        // Force this action at root
        search(board, best_action);

        // Track
        auto it = action_to_idx.find(best_action);
        if (it != action_to_idx.end())
            candidate_visits[it->second]++;
    }

    // Step 3: Compute improved policy
    computeCompletedQ(root_hash, root.raw_v, completed_q);

    float q_min = 1e9f, q_max = -1e9f;
    for (int a : valid_indices) {
        q_min = std::min(q_min, completed_q[a]);
        q_max = std::max(q_max, completed_q[a]);
    }
    float q_range = std::max(q_max - q_min, MCTS_EPS);

    int max_cv = candidate_visits.empty() ? 0 :
                 *std::max_element(candidate_visits.begin(), candidate_visits.end());
    float sigma = (maxvisit_init_ + max_cv) * value_scale_;

    float logits[ACTION_SIZE];
    std::fill(logits, logits + ACTION_SIZE, -1e9f);
    for (int a : valid_indices) {
        float rescaled = (completed_q[a] - q_min) / q_range;
        logits[a] = root.log_prior[a] + sigma * rescaled;
    }

    if (temp == 0.0f) {
        std::memset(out_probs, 0, ACTION_SIZE * sizeof(float));
        int best = std::max_element(logits, logits + ACTION_SIZE) - logits;
        out_probs[best] = 1.0f;
        return;
    }

    // Softmax with temperature
    float max_logit = *std::max_element(logits, logits + ACTION_SIZE);
    float sum_exp = 0.0f;
    for (int a = 0; a < ACTION_SIZE; ++a) {
        float shifted = (logits[a] - max_logit) / std::max(temp, 1e-8f);
        out_probs[a] = std::exp(shifted);
        sum_exp += out_probs[a];
    }
    for (int a = 0; a < ACTION_SIZE; ++a)
        out_probs[a] /= sum_exp;
}

// ---------------------------------------------------------------------------
// Tree search (recursive)
// ---------------------------------------------------------------------------

// Returns the value of `board` from the perspective of the player to move
// at this node. Callers negate only when the player actually changes —
// Wall Go is NOT strictly alternating (placement order R,B,B,R has B moving
// twice, and a blocked opponent passes), so an unconditional negamax flip
// would invert values on those edges.
float MCTS::search(const Board& board, int forced_action) {
    uint64_t hash = game_.boardHash(board);

    auto it = tree_.find(hash);

    // Check terminal
    if (it != tree_.end() && it->second.game_ended != 0.0f) {
        return it->second.game_ended;
    }
    if (it == tree_.end()) {
        // First visit — check terminal
        float ended = game_.getGameEnded(board, 1);
        if (ended != 0.0f) {
            auto& node = tree_[hash];
            node.game_ended = ended;
            return ended;
        }
    }

    // Leaf — expand with neural network
    if (it == tree_.end() || !it->second.expanded) {
        float tensor[TENSOR_SIZE];
        game_.boardToTensor(board, 1, tensor);

        std::vector<float> pi_vec(ACTION_SIZE);
        float v;
        if (batcher_) {
            // C++ batch queue — no GIL needed, waits on condition variable
            v = batcher_->predict(tensor, pi_vec.data());
        } else {
            // Legacy per-call Python callback
            auto result = predict_fn_(tensor);
            pi_vec = std::move(result.first);
            v = result.second;
        }

        float valids[ACTION_SIZE];
        game_.getValidMoves(board, 1, valids);

        auto& node = tree_[hash];
        node.expanded = true;
        node.raw_v = v;
        node.game_ended = 0.0f;
        std::memcpy(node.valids, valids, sizeof(valids));

        // Store raw log-priors
        for (int a = 0; a < ACTION_SIZE; ++a) {
            if (valids[a] > 0.0f && pi_vec[a] > 1e-10f)
                node.log_prior[a] = std::log(pi_vec[a]);
            else
                node.log_prior[a] = -1e9f;
        }

        // Masked + normalized policy
        float sum_ps = 0.0f;
        for (int a = 0; a < ACTION_SIZE; ++a) {
            node.Ps[a] = pi_vec[a] * valids[a];
            sum_ps += node.Ps[a];
        }
        if (sum_ps > 0) {
            for (int a = 0; a < ACTION_SIZE; ++a) node.Ps[a] /= sum_ps;
        } else {
            float sum_v = 0.0f;
            for (int a = 0; a < ACTION_SIZE; ++a) sum_v += valids[a];
            for (int a = 0; a < ACTION_SIZE; ++a) node.Ps[a] = valids[a] / sum_v;
        }

        node.Ns = 0;
        return v;
    }

    // Pick action
    int a;
    if (forced_action >= 0)
        a = forced_action;
    else
        a = selectInterior(hash);

    auto [next_board, next_player] = game_.getNextState(board, 1, a);
    Board canonical = game_.getCanonicalForm(next_board, next_player);

    float v_child = search(canonical);
    // next_player == 1 means the same player moves again (double placement
    // or opponent pass) — child value is already from our perspective.
    float v = (next_player == 1) ? v_child : -v_child;

    // Update stats
    auto& node = tree_[hash];
    if (node.Nsa[a] > 0) {
        node.Qsa[a] = (node.Nsa[a] * node.Qsa[a] + v) / (node.Nsa[a] + 1);
    } else {
        node.Qsa[a] = v;
    }
    node.Nsa[a]++;
    node.Ns++;

    return v;
}

// ---------------------------------------------------------------------------
// Interior action selection
// ---------------------------------------------------------------------------

int MCTS::selectInterior(uint64_t hash) {
    auto& node = tree_[hash];

    float completed_q[ACTION_SIZE];
    computeCompletedQ(hash, node.raw_v, completed_q);

    // Rescale Q to [0, 1]
    float q_min = 1e9f, q_max = -1e9f;
    for (int a = 0; a < ACTION_SIZE; ++a) {
        if (node.valids[a] > 0.0f && completed_q[a] > -1e8f) {
            q_min = std::min(q_min, completed_q[a]);
            q_max = std::max(q_max, completed_q[a]);
        }
    }
    if (q_min > q_max) q_min = q_max = 0.0f;
    float q_range = std::max(q_max - q_min, MCTS_EPS);

    // Sigma scales with max child visits
    int max_child_v = 0;
    for (int a = 0; a < ACTION_SIZE; ++a)
        if (node.valids[a] > 0.0f && node.Nsa[a] > max_child_v)
            max_child_v = node.Nsa[a];
    float sigma = (maxvisit_init_ + max_child_v) * value_scale_;

    // Improved policy logits
    float logits[ACTION_SIZE];
    std::fill(logits, logits + ACTION_SIZE, -1e9f);
    for (int a = 0; a < ACTION_SIZE; ++a) {
        if (node.valids[a] > 0.0f) {
            float rescaled = (completed_q[a] - q_min) / q_range;
            logits[a] = node.log_prior[a] + sigma * rescaled;
        }
    }

    // Softmax → improved policy probs
    float max_logit = *std::max_element(logits, logits + ACTION_SIZE);
    float probs[ACTION_SIZE];
    float probs_sum = 0.0f;
    for (int a = 0; a < ACTION_SIZE; ++a) {
        probs[a] = std::exp(logits[a] - max_logit);
        probs_sum += probs[a];
    }
    if (probs_sum > 0) {
        for (int a = 0; a < ACTION_SIZE; ++a) probs[a] /= probs_sum;
    } else {
        float sum_v = 0.0f;
        for (int a = 0; a < ACTION_SIZE; ++a) sum_v += node.valids[a];
        for (int a = 0; a < ACTION_SIZE; ++a) probs[a] = node.valids[a] / sum_v;
    }

    // Proportional-visit selection: argmax(probs - visits / (1 + total_visits))
    int total_n = node.Ns;
    int best_a = -1;
    float best_score = -1e30f;
    for (int a = 0; a < ACTION_SIZE; ++a) {
        if (node.valids[a] == 0.0f) continue;
        float score = probs[a] - static_cast<float>(node.Nsa[a]) / (1.0f + total_n);
        if (score > best_score) {
            best_score = score;
            best_a = a;
        }
    }
    return best_a;
}
