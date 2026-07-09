"""
Monte Carlo Tree Search — Gumbel AlphaZero implementation.

Based on DeepMind's mctx reference (google-deepmind/mctx):
- Gumbel-Top-k sampling at root with sequential halving
- Forced root action per simulation (penalty-based candidate selection)
- Interior nodes use deterministic proportional-visit selection
- Completed Q-values with mixed value for unvisited actions
- No Dirichlet noise (Gumbel noise provides exploration)
"""

import math
import numpy as np

EPS = 1e-8


class MCTS:
    """Gumbel AlphaZero MCTS with sequential halving."""

    def __init__(self, game, nnet, args, rng=None):
        self.game = game
        self.nnet = nnet
        self.args = args
        self.rng = rng if rng is not None else np.random.default_rng()

        # Tree state
        self.Qsa = {}       # Q values for (s, a)
        self.Nsa = {}       # visit counts for (s, a)
        self.Ns = {}        # visit counts for state s
        self.Ps = {}        # normalized policy for state s
        self.Es = {}        # game ended cache
        self.Vs = {}        # valid moves cache
        self.raw_v = {}     # raw neural net value per state
        self.log_prior = {} # raw log-probabilities per state

        # Gumbel parameters (from DeepMind mctx defaults)
        self.gumbel_scale = getattr(args, 'gumbel_scale', 1.0)
        self.gumbel_top_k = getattr(args, 'gumbel_top_k', 16)
        self.maxvisit_init = getattr(args, 'maxvisit_init', 50.0)
        self.value_scale = getattr(args, 'value_scale', 0.1)


    def getActionProb(self, canonicalBoard, temp=1, num_sims=None):
        """Run Gumbel MCTS and return action probabilities."""
        sims = num_sims or self.args.numMCTSSims
        s = self.game.stringRepresentation(canonicalBoard)

        # Ensure root is expanded
        if s not in self.Ps:
            self._search(canonicalBoard)

        return self._gumbel_search(canonicalBoard, s, sims, temp)

    # ------------------------------------------------------------------
    # Gumbel root search with sequential halving
    # ------------------------------------------------------------------

    def _gumbel_search(self, canonicalBoard, root_s, num_sims, temp):
        """Gumbel AlphaZero: top-k sampling + sequential halving + forced root actions."""
        valids = self.Vs[root_s]
        valid_indices = np.where(valids > 0)[0]
        action_size = self.game.getActionSize()

        if len(valid_indices) == 0:
            return np.zeros(action_size, dtype=np.float32)

        log_pi = self.log_prior[root_s]

        # Step 1: Gumbel-Top-k — sample noise ONCE, reuse throughout
        if self.gumbel_scale > 0:
            gumbel = self.rng.gumbel(size=action_size) * self.gumbel_scale
        else:
            gumbel = np.zeros(action_size)

        # Score for candidate selection: gumbel + log_prior
        scores = np.full(action_size, -1e9)
        for a in valid_indices:
            scores[a] = gumbel[a] + log_pi[a]

        k = min(self.gumbel_top_k, len(valid_indices))
        top_k_actions = np.argsort(scores)[-k:][::-1]

        candidates = list(top_k_actions)
        action_to_idx = {a: i for i, a in enumerate(candidates)}
        candidate_visits = [0] * k

        # Step 2: Sequential halving with forced root actions
        visit_sequence = self._get_considered_visits_sequence(k, num_sims)

        for sim_idx in range(num_sims):
            considered_visit = visit_sequence[sim_idx]

            # Compute completed Q-values for scoring
            raw_v = self.raw_v.get(root_s, 0.0)
            completed_q = self._compute_completed_q(root_s, raw_v)

            # Rescale Q to [0, 1]
            cand_q = np.array([completed_q[a] for a in candidates])
            q_min = cand_q.min()
            q_max = cand_q.max()
            q_range = max(q_max - q_min, EPS)
            rescaled_q = np.zeros(action_size)
            for a in valid_indices:
                rescaled_q[a] = (completed_q[a] - q_min) / q_range

            # Sigma scales with max visits (from mctx reference)
            max_cand_visits = max(candidate_visits) if candidate_visits else 0
            sigma = (self.maxvisit_init + max_cand_visits) * self.value_scale

            # Select candidate: penalty for wrong visit count
            best_action = candidates[0]
            best_score = -float('inf')
            for idx, a in enumerate(candidates):
                if candidate_visits[idx] != considered_visit:
                    continue  # -inf penalty
                score = gumbel[a] + log_pi[a] + sigma * rescaled_q[a]
                if score > best_score:
                    best_score = score
                    best_action = a

            # Force this action at root, then search normally
            self._search(canonicalBoard, forced_action=best_action)

            # Track candidate visits
            if best_action in action_to_idx:
                candidate_visits[action_to_idx[best_action]] += 1

        # Step 3: Compute improved policy (training target)
        raw_v = self.raw_v.get(root_s, 0.0)
        completed_q = self._compute_completed_q(root_s, raw_v)

        # Rescale for final policy
        valid_q = np.array([completed_q[a] for a in valid_indices])
        q_min = valid_q.min()
        q_max = valid_q.max()
        q_range = max(q_max - q_min, EPS)

        max_cand_visits = max(candidate_visits) if candidate_visits else 0
        sigma = (self.maxvisit_init + max_cand_visits) * self.value_scale

        logits = np.full(action_size, -1e9)
        for a in valid_indices:
            rescaled = (completed_q[a] - q_min) / q_range
            logits[a] = log_pi[a] + sigma * rescaled

        if temp == 0:
            best = np.argmax(logits)
            probs = np.zeros(action_size, dtype=np.float32)
            probs[best] = 1.0
            return probs

        # Softmax with temperature
        logits_shifted = logits - np.max(logits)
        exp_logits = np.exp(logits_shifted / max(temp, 1e-8))
        probs = exp_logits / exp_logits.sum()
        return probs.astype(np.float32)

    # ------------------------------------------------------------------
    # Sequential halving visit table
    # ------------------------------------------------------------------

    @staticmethod
    def _get_considered_visits_sequence(max_num_considered, num_sims):
        """Pre-compute which visit count each simulation targets.

        Returns a tuple of length num_sims. At simulation i, only candidates
        whose current visit count equals sequence[i] are eligible.
        Exact algorithm from mctx/_src/seq_halving.py.
        """
        if max_num_considered <= 1:
            return tuple(range(num_sims))

        log2max = int(math.ceil(math.log2(max_num_considered)))
        sequence = []
        visits = [0] * max_num_considered
        num_considered = max_num_considered

        while len(sequence) < num_sims:
            num_extra = max(1, int(num_sims / (log2max * num_considered)))
            for _ in range(num_extra):
                sequence.extend(visits[:num_considered])
                for i in range(num_considered):
                    visits[i] += 1
            num_considered = max(2, num_considered // 2)

        return tuple(sequence[:num_sims])

    # ------------------------------------------------------------------
    # Completed Q-values with mixed value
    # ------------------------------------------------------------------

    def _compute_completed_q(self, s, raw_value):
        """Compute completed Q-values: actual Q for visited, mixed value for unvisited."""
        action_size = self.game.getActionSize()
        valids = self.Vs[s]

        # Compute prior-weighted average Q of visited children
        total_visits = self.Ns.get(s, 0)
        weighted_q = 0.0
        total_prior_visited = 0.0
        for a in range(action_size):
            if not valids[a]:
                continue
            n_a = self.Nsa.get((s, a), 0)
            if n_a > 0:
                weighted_q += self.Ps[s][a] * self.Qsa[(s, a)]
                total_prior_visited += self.Ps[s][a]
        if total_prior_visited > 0:
            weighted_q /= total_prior_visited

        # Mixed value: interpolate raw value with empirical Q
        mixed_value = (raw_value + total_visits * weighted_q) / (total_visits + 1)

        # Complete: actual Q for visited, mixed_value for unvisited
        completed_q = np.full(action_size, -1e9, dtype=np.float64)
        for a in range(action_size):
            if not valids[a]:
                continue
            n_a = self.Nsa.get((s, a), 0)
            if n_a > 0:
                completed_q[a] = self.Qsa[(s, a)]
            else:
                completed_q[a] = mixed_value

        return completed_q

    # ------------------------------------------------------------------
    # Tree search
    # ------------------------------------------------------------------

    def _search(self, canonicalBoard, forced_action=None):
        """Recursive MCTS search.

        Returns the value of `canonicalBoard` from the perspective of the
        player to move at this node. Callers negate only when the player
        actually changes — Wall Go is NOT strictly alternating (the placement
        order R,B,B,R has B moving twice, and a blocked opponent passes),
        so an unconditional negamax flip would invert values on those edges.

        When forced_action is set, use that action at the current node
        (used by Gumbel root to force simulations to specific candidates).
        Interior nodes use proportional-visit selection.
        """
        s = self.game.stringRepresentation(canonicalBoard)

        # Check terminal
        if s not in self.Es:
            self.Es[s] = self.game.getGameEnded(canonicalBoard, 1)
        if self.Es[s] != 0:
            return self.Es[s]

        # Leaf — expand with neural network
        if s not in self.Ps:
            pi, v = self.nnet.predict(canonicalBoard)
            valids = self.game.getValidMoves(canonicalBoard, 1)

            # Store raw log-priors for Gumbel scoring
            log_pi = np.full(self.game.getActionSize(), -1e9)
            for a in range(self.game.getActionSize()):
                if valids[a] and pi[a] > 1e-10:
                    log_pi[a] = math.log(pi[a])
            self.log_prior[s] = log_pi

            # Masked + normalized policy
            pi = pi * valids
            sum_ps = np.sum(pi)
            if sum_ps > 0:
                pi /= sum_ps
            else:
                pi = valids / np.sum(valids)

            self.Ps[s] = pi
            self.Vs[s] = valids
            self.Ns[s] = 0
            self.raw_v[s] = float(v)
            return float(v)

        # Pick action
        if forced_action is not None:
            a = forced_action
        else:
            a = self._select_interior(s)

        next_board, next_player = self.game.getNextState(canonicalBoard, 1, a)
        next_board = self.game.getCanonicalForm(next_board, next_player)

        v_child = self._search(next_board)
        # next_player == 1 means the same player moves again (double placement
        # or opponent pass) — child value is already from our perspective.
        v = v_child if next_player == 1 else -v_child

        # Update stats
        if (s, a) in self.Qsa:
            self.Qsa[(s, a)] = (self.Nsa[(s, a)] * self.Qsa[(s, a)] + v) / \
                               (self.Nsa[(s, a)] + 1)
            self.Nsa[(s, a)] += 1
        else:
            self.Qsa[(s, a)] = v
            self.Nsa[(s, a)] = 1

        self.Ns[s] += 1
        return v

    # ------------------------------------------------------------------
    # Interior action selection — deterministic proportional visits
    # ------------------------------------------------------------------

    def _select_interior(self, s):
        """Select action at interior node using improved-policy proportional visits.

        From mctx: argmax(probs - visits / (1 + total_visits))
        where probs = softmax(log_prior + sigma * rescaled_q).
        Same Q-transform as root — ensures visit frequencies converge to
        the improved policy, not the raw prior.
        """
        valids = self.Vs[s]
        action_size = self.game.getActionSize()

        raw_v = self.raw_v.get(s, 0.0)
        completed_q = self._compute_completed_q(s, raw_v)
        log_pi = self.log_prior[s]

        # Rescale Q to [0, 1] (same transform as root)
        valid_q = []
        for a in range(action_size):
            if valids[a] and completed_q[a] > -1e8:
                valid_q.append(completed_q[a])
        if valid_q:
            q_min = min(valid_q)
            q_max = max(valid_q)
        else:
            q_min = q_max = 0.0
        q_range = max(q_max - q_min, EPS)

        # Sigma scales with max child visits
        max_child_v = 0
        for a in range(action_size):
            if valids[a]:
                n_a = self.Nsa.get((s, a), 0)
                if n_a > max_child_v:
                    max_child_v = n_a
        sigma = (self.maxvisit_init + max_child_v) * self.value_scale

        # Improved policy logits with sigma-scaled Q
        logits = np.full(action_size, -1e9)
        for a in range(action_size):
            if valids[a]:
                rescaled = (completed_q[a] - q_min) / q_range
                logits[a] = log_pi[a] + sigma * rescaled

        # Softmax → improved policy probs
        logits_shifted = logits - np.max(logits)
        probs = np.exp(logits_shifted)
        probs_sum = probs.sum()
        if probs_sum > 0:
            probs /= probs_sum
        else:
            probs = valids / np.sum(valids)

        # Proportional-visit selection
        total_n = self.Ns.get(s, 0)
        best_a = -1
        best_score = -float('inf')
        for a in range(action_size):
            if not valids[a]:
                continue
            n_a = self.Nsa.get((s, a), 0)
            score = probs[a] - n_a / (1 + total_n)
            if score > best_score:
                best_score = score
                best_a = a

        return best_a
