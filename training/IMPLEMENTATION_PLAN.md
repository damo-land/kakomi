# Wall Go AI Training: Implementation Plan

Comprehensive plan synthesized from research in RESEARCH_FINDINGS.md,
OTHELLO_SHOGI_RESEARCH.md, and EXTERNAL_RESEARCH.md. May 2026.

---

## Current baseline

- **Architecture:** 6 ResBlocks, 128 channels, 10 input planes (7×7)
- **Heads:** Policy (833 actions) + Value (single scalar, tanh)
- **MCTS:** 100 simulations, PUCT with CPUCT=1.5, no Dirichlet noise
- **Training:** 100 self-play games/iteration, 40 arena games, equal loss weights
- **Performance:** v3 model beats advanced heuristic ~85% (at 200 sims server-side)
- **Known weaknesses:**
  - Value head is flat (80% of positions show zero value change)
  - No exploration noise → narrow self-play distribution
  - Equal loss weights → value head overfits
  - 10 input planes lack pre-computed spatial features
  - Temperature threshold too high for game length

---

## Phase 1: Training pipeline fixes

**Goal:** Fix known training issues without changing the network architecture.
All changes are in the training code only. Forward-compatible with Phase 2/3.

**Estimated effort:** 1 day
**Estimated impact:** 20-40% faster convergence, more diverse training data

### 1.1 Value loss weight rebalancing

**File:** `wallgo/pytorch/NNet.py`

**Change:** In the training loop, multiply value loss by 0.25 relative to
policy loss.

**Current code (approximate):**
```python
total_loss = loss_pi + loss_v
```

**New code:**
```python
total_loss = loss_pi + 0.25 * loss_v
```

**Rationale:** Policy head approximates MCTS distributions (hard to overfit).
Value head learns from single game outcomes (easy to overfit). Reducing value
weight prevents the value head from memorizing specific game results while
starving the policy head of gradient signal.

**Evidence:** Leela Chess Zero found this improved both value accuracy and
playing strength immediately. KataGo uses a similar relative weighting.

### 1.2 Dirichlet noise at MCTS root

**File:** `alpha_zero/MCTS.py`

**Change:** At the root node only, add Dirichlet noise to the policy prior
before PUCT selection.

**Parameters:**
- `alpha = 0.3` (Dirichlet concentration; lower = more uniform noise)
- `epsilon = 0.25` (blend factor: `prior = (1-ε) * network_prior + ε * noise`)

**Implementation:**
```python
# At root node, after getting network prior P(s,a):
if is_root:
    noise = np.random.dirichlet([alpha] * num_valid_actions)
    for i, a in enumerate(valid_actions):
        self.Ps[s][a] = (1 - epsilon) * self.Ps[s][a] + epsilon * noise[i]
```

**Rationale:** Without noise, MCTS only explores moves the policy network
already likes. Dirichlet noise ensures low-probability moves get some
exploration, discovering strategies the network hasn't learned yet. This is
standard in AlphaZero but missing from alpha-zero-general.

**Evidence:** AlphaZero paper uses this for all games. Without it, the policy
network can collapse to a narrow set of moves, causing strategy cycling.

### 1.3 Reduce temperature threshold

**File:** `main.py`

**Change:** `tempThreshold` from 15 to 8.

**Rationale:** Wall Go games average ~35 moves. Temperature=1 for 15 moves
means the first 43% of moves are partly random, contaminating the policy
training signal. Reducing to 8 means only the first ~23% are exploratory,
which is closer to AlphaZero's practice for shorter games.

### 1.4 Add Komi for second player

**File:** `wallgo/WallGoGame.py`

**Change:** When computing the game result, add 1.5 to P2's territory count
before comparing.

**Implementation:**
```python
# In getGameEnded or equivalent:
score_p1 = territory_count(player=1)
score_p2 = territory_count(player=-1) + 1.5  # Komi compensation
```

**Rationale:** External research (10,000-game Monte Carlo simulation) showed
P1 wins 55.4% of the time. Komi of +1.5 for P2 balances this, producing
more balanced self-play data. Without Komi, the model learns an asymmetric
strategy that favors P1.

**Note:** Komi is applied during training only. The game rules and UI are
unchanged. For inference/play, Komi can be configurable.

### 1.5 Increase MCTS simulations

**File:** `main.py`

**Change:** Default `numMCTSSims` from 100 to 200.

**Trade-off:** ~2x slower self-play per game, but stronger play quality
produces better training data. With 24 workers on a 32-vCPU pod, the wall
clock time increase is manageable.

**Rationale:** Our own benchmarks showed 200 sims beats 100 sims significantly.
KataGo recommends higher sims for games with large branching factors.

---

## Phase 2: Network architecture upgrades

**Goal:** Improve the neural network's ability to understand Wall Go positions.
Changes to the network architecture, input encoding, and loss function.

**Estimated effort:** 3-4 days
**Estimated impact:** 2-3x training speedup, +60-100 Elo

**Dependency:** Phase 1 should be validated first (run 20-30 iterations,
confirm improvement via pit.py). Phase 2 changes the model architecture,
so it starts a new training run (cannot continue from Phase 1 checkpoint).

### 2.1 Ownership auxiliary head

**File:** `wallgo/pytorch/WallGoNNet.py`

**Architecture:**
```python
# After trunk (shared ResBlocks):
self.ownership_conv = nn.Conv2d(num_channels, 1, 1)
# Output: (batch, 1, 7, 7) → sigmoid → per-cell ownership prediction
```

**Training target:** For each completed game, compute the final territory
map. For each cell:
- `+1` if owned by the current player at game end
- `-1` if owned by the opponent at game end
- `0` if neutral/contested at game end

This target is the same for ALL positions in the game — each training
example gets the final ownership map from the terminal state.

**Loss:** Binary cross-entropy per cell, averaged over the 7×7 grid.
Weight: `0.03` (= 1.5 / 49, following KataGo).

**Implementation steps:**
1. Add `ownership_conv` to WallGoNNet
2. In `forward()`, add ownership output branch after trunk
3. In `NNet.train()`, compute ownership loss and add to total
4. In Coach `_run_episode()`, record final ownership map per game
5. In training data, each example stores `(board_tensor, pi, v, ownership)`

**Critical detail:** The ownership target must be the FINAL game state
ownership, applied retroactively to all positions. This teaches the network
to predict where territory will end up, not where it is now. This avoids
the reward-shaping trap of incentivizing small immediate enclosures.

**Evidence:** KataGo's single biggest improvement — 1.65x training speedup.
Provides 49 gradient signals per example instead of 1.

### 2.2 Score prediction head

**File:** `wallgo/pytorch/WallGoNNet.py`

**Architecture:**
```python
# After trunk:
self.score_conv = nn.Conv2d(num_channels, 1, 1)
self.score_bn = nn.BatchNorm2d(1)
self.score_fc = nn.Linear(board_x * board_y, 51)  # 51 buckets: -25 to +25
# Output: softmax over score buckets
```

**Training target:** Actual final score difference (own - opponent territory).
Discretized into integer buckets from -25 to +25.

**Loss:** Cross-entropy over the 51 score buckets. Weight: `0.02`.

**Rationale:** The current value head predicts only win/loss (±1). Many Wall
Go games are decided by 1-3 cells, and the binary target gives no gradient
signal about HOW MUCH better/worse a position is. Score prediction forces
the network to understand territory magnitudes, not just direction.

**Evidence:** AlphaZero WDLP (win/draw/loss/ply) gave +33 Elo. For a
territory game where score IS the objective, this should be even more
impactful.

### 2.3 Domain-specific input features

**File:** `wallgo/WallGoGame.py` (board_to_tensor function)

Expand from 10 to 17 input planes:

**Existing planes (0-9):**
```
0: Own stones
1: Opponent stones
2: Own wallTop
3: Opponent wallTop
4: Own wallLeft
5: Opponent wallLeft
6: Board edges
7: Own territory
8: Opponent territory
9: Phase indicator (placement=1, movement=0)
```

**New planes (10-16):**

```
10: Own stone reachability
    - For each cell, BFS distance from nearest own stone (normalized 0-1)
    - 0 = stone is here, 1 = maximum distance, -1 = unreachable
    - Uses existing wall-aware pathfinding

11: Opponent stone reachability
    - Same computation for opponent stones

12: Sealed territory (own)
    - Binary: 1 if cell is in a fully enclosed region containing only own stones
    - "Fully enclosed" = flood fill cannot reach any cell with opponent stone
    - Analogous to Othello's stable discs

13: Sealed territory (opponent)
    - Same for opponent

14: Mobility (own)
    - For each cell containing own stone: legal move count / max_possible
    - 0 for cells without own stones

15: Mobility (opponent)
    - Same for opponent

16: Game progress
    - Every cell = turn_number / estimated_max_turns
    - Continuous value 0.0 to 1.0
    - Replaces binary phase indicator as the primary phase signal
    - (Keep plane 9 for backward compatibility)
```

**Implementation notes:**
- Reachability: BFS from each stone, respecting walls. O(stones × cells).
  Already have pathfinding code in getLegalMoves.
- Sealed territory: Run flood fill per region. Check if region borders
  contain only one player's stones. O(cells).
- Mobility: Count getLegalMoves per stone. O(stones × branching).
- Game progress: Simple counter. O(1).

**Total computation per position:** ~O(cells × stones) ≈ O(49 × 8) = O(392).
Negligible compared to MCTS simulation cost.

**Evidence:** Chess feature engineering gave +97 Elo with zero architecture
changes. KataGo domain features gave 1.55x speedup. Othello's strongest
AIs (Egaroucid) are built on pattern/feature-based evaluation.

### 2.4 Global pooling

**File:** `wallgo/pytorch/WallGoNNet.py`

**Change:** Add global pooling to each ResBlock.

**Implementation:**
```python
class ResBlockWithGlobalPool(nn.Module):
    def __init__(self, channels):
        super().__init__()
        self.conv1 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn1 = nn.BatchNorm2d(channels)
        self.conv2 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn2 = nn.BatchNorm2d(channels)
        # Global pooling branch
        self.pool_fc = nn.Linear(channels * 2, channels)  # mean + max

    def forward(self, x):
        residual = x
        out = F.relu(self.bn1(self.conv1(x)))
        out = self.bn2(self.conv2(out))
        # Global pooling: compute mean and max across spatial dims
        pool_mean = x.mean(dim=[2, 3])  # (batch, channels)
        pool_max = x.amax(dim=[2, 3])   # (batch, channels)
        pool = torch.cat([pool_mean, pool_max], dim=1)  # (batch, channels*2)
        bias = self.pool_fc(pool).unsqueeze(-1).unsqueeze(-1)  # (batch, channels, 1, 1)
        out = out + bias  # broadcast spatial bias from global context
        out += residual
        return F.relu(out)
```

**Rationale:** On a 7x7 board, a 6-block CNN with 3x3 kernels has a
receptive field of 13×13 — already covers the board. But global pooling
gives the network DIRECT access to board-wide statistics (total territory
balance, overall mobility ratio) without needing to propagate through
multiple layers.

**Evidence:** KataGo measured 1.60x training speedup from global pooling.

### 2.5 Increase model capacity

**File:** `wallgo/pytorch/WallGoNNet.py`, `main.py`

**Change:** Increase from 6 to 10 ResBlocks.

**Rationale:** The additional input planes (17 vs 10) and auxiliary heads
need more trunk capacity to be useful. 10 blocks with 128 channels is still
small by AlphaZero standards (AlphaZero Go uses 20 blocks, 256 channels)
but appropriate for 7×7.

**Trade-off:** ~1.7x slower inference per position. With 200 MCTS sims,
this means ~1.7x slower self-play. Offset by the training speedup from
better features and auxiliary heads.

**ONNX export size:** ~20MB (up from ~12MB). Still fine for server-side
inference.

### 2.6 Updated loss function

**Total loss:**
```python
loss = (
    1.0 * loss_policy          # Cross-entropy on MCTS policy
  + 0.25 * loss_value          # MSE on game outcome ±1
  + 0.03 * loss_ownership      # Cross-entropy on final cell ownership
  + 0.02 * loss_score          # Cross-entropy on score buckets
)
```

### 2.7 Updated network summary

```
Input: 17 planes × 7×7

Trunk:
  Conv2d(17, 128, 3, padding=1), BatchNorm, ReLU
  10 × ResBlockWithGlobalPool(128)

Policy head:
  Conv2d(128, 32, 1), BatchNorm, ReLU, Dropout(0.3)
  Linear(32×49, 833)
  LogSoftmax

Value head:
  Conv2d(128, 1, 1), BatchNorm, ReLU, Dropout(0.3)
  Linear(49, 64), ReLU
  Linear(64, 1), Tanh

Ownership head (training only):
  Conv2d(128, 1, 1)
  Sigmoid → (batch, 1, 7, 7)

Score head (training only):
  Conv2d(128, 1, 1), BatchNorm, ReLU
  Global average pool → Linear(1, 51)
  Softmax → 51 score buckets
```

**Parameters:** ~4.5M (up from ~2.5M)
**ONNX size:** ~18-20MB

---

## Phase 3: Search improvements

**Goal:** Make MCTS more efficient at exploring Wall Go's large action space.

**Estimated effort:** 3-4 days
**Estimated impact:** 2-4x more efficient search, +50-100 Elo

**Dependency:** Phase 2 model should be trained and validated. Phase 3
changes MCTS behavior, which affects self-play data quality.

### 3.1 Gumbel AlphaZero

**File:** `alpha_zero/MCTS.py` (major rewrite of selection logic)

**What changes:**
- Root action selection: replace PUCT with Gumbel-Top-k sampling
- Simulation allocation: replace uniform with sequential halving
- Policy target: derived from completed Q-values, not visit counts

**Algorithm (at root node):**
```
1. Get policy prior P(a) from network for all valid actions
2. Sample Gumbel noise g(a) for each action
3. Compute score(a) = log P(a) + g(a) for each action
4. Select top-k actions (k = 16 or number of sims / 4)
5. Sequential halving:
   a. Allocate sims/rounds simulations to each remaining action
   b. After simulations, eliminate bottom half by Q-value
   c. Repeat until 1 action remains
6. Policy target = softmax(completed Q-values + log P(a))
```

**Non-root nodes:** Use standard PUCT (simpler, less noise needed).

**Why this matters for Wall Go:**
- With ~200 legal moves and 200 sims, standard MCTS spreads too thin
- Gumbel focuses on top ~16 candidates, giving each ~12 meaningful visits
- Standard MCTS fails to learn with <16 sims; Gumbel learns with 2
- The policy improvement guarantee means each iteration reliably improves

**Evidence:** ICLR 2022 paper. Expected +50-100 Elo at same compute.

### 3.2 Playout cap randomization

**File:** `alpha_zero/Coach.py`

**What changes:**
```python
# In _run_episode, for each move:
use_full_search = random.random() < 0.25
num_sims = 200 if use_full_search else 50

pi = mcts.getActionProb(board, temp=temp, num_sims=num_sims)
action = select_action(pi)

# Record training example:
if use_full_search:
    # Record both policy and value targets
    examples.append((board_tensor, pi, None))  # value filled at game end
else:
    # Record value target only (pi is too noisy from 50 sims)
    examples.append((board_tensor, None, None))  # pi=None means skip policy loss
```

**Training loop change:** Skip policy loss for examples where pi is None.
Value loss is computed for ALL examples.

**Rationale:** 75% of moves use 50 sims (4x faster). These produce enough
data for value training but not policy training. 25% of moves use 200 sims,
producing high-quality policy targets. Net effect: ~3x more games per
iteration with equivalent policy quality.

**Evidence:** KataGo measured 1.37x training speedup.

### 3.3 Move groups for MCTS

**File:** `alpha_zero/MCTS.py`

**What changes:** Add a grouping layer to the MCTS tree where the first
decision at each node is "which stone to move" (4 choices), then the second
is "where to go + which wall" (within that stone's actions).

**Implementation sketch:**
```python
# At node expansion, instead of flat 833 actions:
# 1. Group valid actions by stone index
groups = {}  # stone_idx → list of (action_idx, prior)
for action_idx in valid_actions:
    stone_idx = action_idx // (49 * 4)  # decode stone from action
    groups.setdefault(stone_idx, []).append((action_idx, prior[action_idx]))

# 2. Compute group priors (sum of member priors)
group_priors = {k: sum(p for _, p in v) for k, v in groups.items()}

# 3. PUCT first selects a group (4 choices), then selects within group
selected_group = puct_select(group_priors, group_visits)
selected_action = puct_select(groups[selected_group], action_visits)
```

**Why this matters:**
- With 200 sims over ~200 actions: most actions get 0-1 visits (meaningless)
- With groups: 200 sims over 4 stone groups = ~50 visits per stone group
- Within each group: ~50 visits over ~50 actions = ~1 visit each
- The hierarchical structure means the "which stone" decision is well-informed

**Evidence:** Amazons research showed 20-30x MCTS efficiency with move groups.
Wall Go's natural 4-stone grouping is even cleaner than Amazons' grouping.

---

## Phase 4: Advanced techniques

**Goal:** Further improvements after Phase 1-3 are validated and producing
a strong model.

**Estimated effort:** 3-5 days each
**Estimated impact:** +50-80 Elo each

**Dependency:** Requires a well-trained Phase 3 model as baseline.

### 4.1 Regret-guided search control (RGSC)

**Source:** arXiv:2602.20809, February 2026

**What it does:**
1. Train an auxiliary "regret network" (shares trunk, separate head)
2. Regret = how wrong the agent's evaluation was for a position
3. Maintain a buffer of high-regret positions (K=100-500)
4. 50% of self-play games start from the initial position (normal)
5. 50% of self-play games start from a high-regret position (targeted)

**Why it helps Wall Go:**
- Wall placement creates unusual positions that rarely arise in self-play
- The agent may never encounter certain corridor configurations naturally
- RGSC forces the agent to practice positions where it's weakest
- Measured +77 Elo on 9x9 Go, +89 over Go-Exploit

### 4.2 Endgame minimax

**Source:** Othello endgame solving research

**What it does:** When MCTS encounters a position with few legal moves
remaining, switch from neural evaluation to exact minimax search.

**Implementation:**
```python
# In MCTS leaf evaluation:
total_legal_moves = count_valid_actions(board, player) + count_valid_actions(board, opponent)
if total_legal_moves < 12:
    # Use exact minimax with neural eval at leaves
    return exact_minimax(board, player, max_depth=6)
else:
    # Standard neural network evaluation
    return network.predict(board)
```

**Rationale:** When <12 legal moves remain, the game tree is small enough
to search exhaustively. The neural network may misjudge close endgame
positions, but minimax gets them exactly right.

### 4.3 Supervised pre-training for cold start

**Source:** dlshogi methodology

**What it does:**
1. Generate 50,000 positions using the advanced heuristic AI (depth 4-6)
2. For each position, record the heuristic AI's chosen move as the target
3. Pre-train ONLY the policy head on this dataset (10-20 epochs)
4. Initialize self-play training with these pre-trained weights

**Rationale:** The cold-start problem: a random neural network provides
terrible MCTS guidance, so early self-play games are nearly random. The
policy head takes many iterations to learn basic moves. Pre-training
on heuristic AI data gives MCTS reasonable priors from iteration 1.

**Caveat:** Only pre-train the policy head. The value head should learn
from self-play to avoid inheriting the heuristic's biases.

### 4.4 15x15 unified coordinate encoding (experimental)

**Source:** External research, Red Blob Games

**What it does:** Replace the 17-plane 7×7 encoding with a ~5-plane 15×15
encoding where walls are spatially embedded alongside tiles.

**Trade-off:** 4.6x more spatial computation per conv layer. Potentially
better spatial reasoning about wall-tile relationships. Unknown whether the
benefit outweighs the cost.

**Recommendation:** Test as an A/B experiment against Phase 2's 7×7 encoding.
Run 50 iterations of each and compare via pit.py.

---

## Validation protocol

After each phase, validate before proceeding:

### Pit tests (on pod)
```bash
# vs baseline ONNX (pre-phase model)
python pit.py --opponent onnx --onnx-file wallgo_7x7_baseline.onnx --num-games 40

# vs greedy (sanity check — should win 95%+)
python pit.py --opponent greedy --num-games 40

# vs minimax (should win 90%+)
python pit.py --opponent minimax --num-games 40
```

### Monitoring during training
- **Policy loss:** Should decrease steadily. If flat, check Dirichlet noise.
- **Value loss:** Should decrease but not too fast (overfitting). If flat
  for >10 iterations, check loss weights.
- **Ownership loss (Phase 2+):** Should decrease faster than value loss.
- **Arena win rate:** New model should beat previous >55% of the time.
  If rejecting too many models, lower threshold to 52%.
- **Self-play game diversity:** Monitor how many unique opening positions
  appear across 100 games. Should be >50 with Dirichlet noise.
- **Game length distribution:** Monitor average game length. If games are
  getting very short (<20 moves), the model may be exploiting a degenerate
  strategy.

### Export and server-side test
```bash
# Export to ONNX
python export_onnx.py --checkpoint checkpoints/best.pth.tar --output wallgo_7x7_new.onnx

# Copy to local machine, run matchup
npx tsx scripts/pit-onnx.ts --games 100 --model-a public/wallgo_7x7_new.onnx --model-b public/wallgo_7x7.onnx
```

---

## Infrastructure requirements

### Phase 1
- Same pod as before (RTX 3090, 32 vCPU, 125GB RAM)
- Training time: ~20-30 iterations = ~8-12 hours
- Cost: ~$4-6

### Phase 2
- Same pod (new training run from scratch)
- Training time: ~50-80 iterations = ~20-36 hours
- Cost: ~$10-18
- Note: First 10-20 iterations will be slower due to cold start
  (consider Phase 4.3 supervised pre-training to accelerate)

### Phase 3
- Same pod (new training run from Phase 2 checkpoint)
- Training time: ~30-50 iterations = ~12-24 hours
- Cost: ~$6-12

### Total estimated cost: $20-36 for a best-in-class model

---

## File change summary

### Phase 1 (existing files only)
```
wallgo/pytorch/NNet.py    — loss weight change (1 line)
alpha_zero/MCTS.py        — add Dirichlet noise (~20 lines)
wallgo/WallGoGame.py      — add Komi (~5 lines)
main.py                   — tempThreshold, numMCTSSims (2 lines)
```

### Phase 2 (architecture changes)
```
wallgo/pytorch/WallGoNNet.py  — new heads, global pooling, 10 blocks
wallgo/pytorch/NNet.py        — updated training loop for new heads
wallgo/WallGoGame.py          — new input planes (board_to_tensor)
alpha_zero/Coach.py           — record ownership targets in self-play
export_onnx.py                — update for new architecture
```

### Phase 3 (search changes)
```
alpha_zero/MCTS.py     — Gumbel selection, move groups
alpha_zero/Coach.py    — playout cap randomization
```

### Client-side updates (after each phase)
```
src/lib/ai/neural.ts          — update tensor encoding for new planes
src/app/api/ai/move/route.ts  — update ONNX input dimensions
src/app/api/ai/eval/route.ts  — same
src/hooks/useGameAnalysis.ts   — same
```

---

## Decision log

| Decision | Rationale |
|----------|-----------|
| Keep AlphaZero + MCTS | Research confirms it's correct for territory/strategic games |
| Reject alpha-beta hybrid | Minimax amplifies neural eval noise; proven 0-19 loss |
| Reject GNN | 7×7 too small to benefit; CNN receptive field covers board |
| Reject MuZero | We have perfect game rules; MuZero adds complexity for no gain |
| Reject curriculum learning | 3×3 Wall Go is trivially solvable; patterns don't transfer |
| Keep flat 833-action policy | Validated by Shogi (11,259 actions); decomposition is Phase 3+ |
| Predict FINAL ownership | Avoids reward-shaping trap of incentivizing small enclosures |
| 10 ResBlocks | Balances capacity with inference speed for 7×7 board |
| Komi +1.5 | Empirically measured P1 advantage of 55.4% |
