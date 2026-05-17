# Training research findings for Wall Go

Research into AI/ML training approaches for board games with permanent board
modifications, combined movement + barrier placement, territory scoring,
small boards (7x7), and high branching factor (~100-200 legal moves).

Conducted May 2026. Focused on actionable improvements to the existing
AlphaZero-style pipeline (10-plane CNN, 6-block / 128-channel ResNet,
policy+value heads, 100 MCTS simulations, 100 self-play games/iteration).

---

## Table of contents

1. [Auxiliary training targets (KataGo-style)](#1-auxiliary-training-targets-katago-style)
2. [Playout cap randomization](#2-playout-cap-randomization)
3. [Action space decomposition](#3-action-space-decomposition)
4. [Move groups for MCTS](#4-move-groups-for-mcts)
5. [Gumbel AlphaZero](#5-gumbel-alphazero)
6. [Regret-guided search control](#6-regret-guided-search-control)
7. [Domain-specific input features](#7-domain-specific-input-features)
8. [Score prediction vs win/loss value head](#8-score-prediction-vs-winloss-value-head)
9. [Graph neural networks for territory games](#9-graph-neural-networks-for-territory-games)
10. [Transfer learning across board sizes](#10-transfer-learning-across-board-sizes)
11. [Training without MCTS (KLENT)](#11-training-without-mcts-klent)
12. [Loss weight balancing](#12-loss-weight-balancing)
13. [Game diversification and opening exploration](#13-game-diversification-and-opening-exploration)
14. [Self-play debugging and common pitfalls](#14-self-play-debugging-and-common-pitfalls)
15. [Amazons-specific AI research](#15-amazons-specific-ai-research)
16. [Quoridor AlphaZero implementations](#16-quoridor-alphazero-implementations)
17. [Recommended implementation order](#17-recommended-implementation-order)

---

## 1. Auxiliary training targets (KataGo-style)

**Source:** Wu, "Accelerating Self-Play Learning in Go" (arXiv:1902.10565).
KataGo Methods doc: github.com/lightvector/KataGo/blob/master/docs/KataGoMethods.md

### What it is

Beyond the standard policy and value heads, KataGo adds auxiliary prediction
heads that share the trunk but predict decomposed game outcomes. These heads
are used only during training (not inference) and act as regularization.

### Specific auxiliary heads and loss functions

**Ownership head** -- predicts which player will own each board cell at game end.

- Target: `o(l,p) in {0, 0.5, 1}` per cell per player (0=unowned, 0.5=shared, 1=owned)
- Loss: cross-entropy, weight `w_o = 1.5 / board_size^2`
- For 7x7: `w_o = 1.5/49 = 0.0306`

**Score prediction head** -- predicts final score distribution.

- PDF loss: cross-entropy over discretized score buckets, weight `w_spdf = 0.02`
- CDF loss: squared error on cumulative distribution, weight `w_scdf = 0.02`

**Opponent policy head** -- predicts what the opponent would play.

- Loss: cross-entropy on the opponent's MCTS policy, weight `w_opp = 0.15`

**Short-term value targets** -- predict exponentially-averaged future MCTS values.

- Three lambda parameters targeting ~6, 16, and 50-turn horizons
- Forces the value head to learn intermediate evaluations, not just final outcome

### Ablation results

Ownership + score targets alone gave **1.65x training speedup** (measured as
compute to reach same Elo). This was the single largest improvement factor
among all KataGo innovations.

Removing auxiliary ownership and score targets caused "a noticeable drop in
learning efficiency."

### Relevance to Wall Go

**Extremely high.** Wall Go is fundamentally a territory game where the final
score is determined by cell ownership. An ownership head predicting
`{my territory, opponent territory, neutral}` per cell maps directly. The
ownership targets provide per-cell gradient signal rather than a single
scalar game outcome, giving the network 49 additional learning signals per
training example.

### Implementation complexity

**Medium.** Requires:
1. Add a 7x7 convolutional output head (conv 1x1 -> 2 channels -> sigmoid)
2. Compute ownership labels from terminal game states
3. Add cross-entropy loss term to training loop
4. Weight: ~0.03 (ownership) added to existing loss

Does NOT require changes to MCTS or inference.

### Expected impact

**High.** The 1.65x training speedup KataGo measured was on Go (19x19, complex
game). On a 7x7 territory game, ownership prediction should be even more
directly informative. Estimated 1.5-2x faster convergence.

---

## 2. Playout cap randomization

**Source:** Wu, arXiv:1902.10565, Section on training efficiency.

### What it is

A technique that resolves the tension between value and policy training.
Value training benefits from more games (even if each is lower quality),
while policy training benefits from deeper search per move.

**Procedure:** With probability `p=0.25`, perform full search (cap at N
simulations). All other turns use fast search (cap at n << N simulations).
Only full-search positions are recorded as policy training targets. All
positions (fast and full) contribute value targets.

KataGo used `(N, n) = (600, 100)`, annealing to `(1000, 200)`.

### Relevance to Wall Go

**High.** The current pipeline uses 100 simulations uniformly for all moves.
This means 75% of the time could use 25 simulations instead, generating ~3x
more games in the same compute budget. The full-search positions still provide
high-quality policy targets.

### Implementation complexity

**Low.** Modify `_run_episode` in Coach.py:
1. Each move, sample whether to do full (100 sims) or fast (25 sims) search
2. Only record policy vector `pi` for full-search moves
3. Record value label `v` for all moves

### Expected impact

**Medium-high.** KataGo measured 1.37x speedup. For Wall Go with only 100
baseline simulations, the effect should be similar. More self-play games
per iteration means faster value head convergence.

---

## 3. Action space decomposition

**Source:** Conditional Action Trees (arXiv:2104.07294), Combinatorial Q-Learning
(Dou Di Zhu, AAMAS 2021), Game of Amazons LLM+GAT framework (arXiv:2603.10512).

### What it is

Instead of a flat 833-action policy head, decompose the compound action into
sequential sub-decisions. For Wall Go's movement phase:

1. **Select stone** (4 choices)
2. **Select destination** (up to 49 choices)
3. **Select wall side** (4 choices)

This factorizes the 784-action move space into three smaller decisions.

### The Amazons precedent

The 2026 paper on Amazons (arXiv:2603.10512) uses separate autoencoders for
movement vs. placement, finding that movement has lower variance
(8.0e-6) than placement (2.1e-5). They note "the number of legal moves in
standard Amazons positions often reaches into the hundreds or thousands."

The Conditional Action Trees (CAT) paper constructs action trees where each
node masks which children are available. An action is built by traversing
the tree: select stone -> select destination -> select wall. Each level has
its own masked probability distribution.

### Relevance to Wall Go

**Medium-high.** The current flat 833-action head works but is sparse -- in any
given position, only ~100-200 of 833 actions are legal. Decomposition would:
- Reduce effective action space at each decision point
- Allow the policy to learn "which stone to move" independently of "where"
- Better generalize: knowing stone X should move is useful even if the exact
  destination is uncertain

### Implementation complexity

**High.** Requires restructuring the policy head and MCTS action selection.
Two approaches:

A. **Autoregressive head:** Three sequential outputs -- stone (4), destination (49),
   wall (4). MCTS reconstructs flat probabilities. More complex but principled.

B. **Factored prior:** Predict P(stone) * P(dest|stone) * P(wall|stone,dest).
   Use as MCTS prior. Requires changes to how MCTS expands nodes.

### Expected impact

**Medium.** Helps most when branching factor is the bottleneck. At ~100-200
legal moves with 100 MCTS simulations, the current flat approach may already
be adequate. Most valuable if increasing MCTS simulations is not feasible.

---

## 4. Move groups for MCTS

**Source:** "An Efficient Optimization of the Monte Carlo Tree Search Algorithm
for Amazons" (Algorithms 2024, 17(8):334). Also: Van Eyck & Mueller,
"Revisiting Move Groups in Monte Carlo Tree Search."

### What it is

Groups similar moves together in the search tree, adding an intermediate
decision layer. Instead of expanding all ~200 legal moves as children,
group them (e.g., by which stone moves, or by region) and first decide the
group, then the specific move within the group.

### Performance in Amazons

Move Groups improved Amazons MCTS playing strength by **20-30x** compared
to standard MCTS. Combined with parallel evaluation (MG-PEO), it achieved
a 23% higher win rate on average.

### Relevance to Wall Go

**High.** Wall Go's compound actions naturally group:
- Group by stone index (4 groups of ~50 moves each)
- Group by destination cell (moves to same cell with different wall sides)
- Group by wall side (moves placing wall on same side)

### Implementation complexity

**Medium.** Add a grouping layer to MCTS node expansion:
1. At expansion, compute groups (e.g., by stone)
2. MCTS first selects a group via PUCT
3. Within the selected group, select specific action via PUCT
4. Statistics maintained at both levels

### Expected impact

**Medium-high.** With 100 simulations over ~200 legal moves, most moves get
0-1 visits. Grouping by stone (4 groups) means each group gets ~25 visits,
enabling meaningful statistics before deciding which stone to move.

---

## 5. Gumbel AlphaZero

**Source:** Danihelka et al., "Policy Improvement by Planning with Gumbel"
(ICLR 2022).

### What it is

Replaces PUCT-based action selection with a Gumbel-Top-k trick followed by
sequential halving. Provides a **monotonic policy improvement guarantee**
that standard AlphaZero/PUCT does not.

**Key result:** Standard MuZero fails to learn with 16 or fewer simulations.
Gumbel MuZero learns reliably even with **2 simulations**.

**Mechanism:**
1. Sample top-k actions using Gumbel noise + log-policy (without replacement)
2. Apply sequential halving: divide simulation budget across candidates,
   eliminate bottom half each round
3. The surviving action has provably improved value over the prior policy

### Relevance to Wall Go

**Very high.** With 100 simulations over ~200 legal moves, standard MCTS
explores very sparsely. Gumbel AlphaZero focuses simulations on the most
promising actions, extracting more signal from each simulation. This is
the single most impactful change for handling high branching factors
with limited compute.

### Implementation complexity

**Medium.** Replace MCTS.py selection logic:
1. At root: use Gumbel-Top-k to select ~16 candidate actions
2. Apply sequential halving to allocate simulations
3. Non-root nodes can use standard PUCT or simplified selection
4. Policy target is derived from the completed Q-values (not visit counts)

### Expected impact

**High.** Expected 50-100 Elo improvement over current PUCT at the same
simulation budget. Alternatively, can reduce simulations from 100 to 25-50
with similar strength, ~2-4x faster self-play.

---

## 6. Regret-guided search control

**Source:** "Regret-Guided Search Control for Efficient Learning in AlphaZero"
(arXiv:2602.20809, Feb 2026).

### What it is

Trains an auxiliary "regret network" that identifies board positions where
the agent's evaluation is most wrong. Instead of always starting self-play
from the initial position, 50% of games start from high-regret positions
stored in a prioritized buffer.

**Results:** +77 Elo over AlphaZero, +89 Elo over Go-Exploit, averaged
across 9x9 Go, 10x10 Othello, 11x11 Hex (all small boards).

### Why it works for small boards

On a well-trained 9x9 Go model, RGSC improved win rate against KataGo
from 69.3% to 78.2%, while both AlphaZero and Go-Exploit showed **no
improvement** at all. The technique continues to find informative positions
even late in training.

### Relevance to Wall Go

**High.** Wall Go's permanent walls create positions that may be rare in
natural self-play but are strategically critical. The regret network can
identify these positions and ensure the agent learns from them. Particularly
valuable because:
- Early wall placement errors create unusual board states
- Territory evaluation becomes complex in mid-game positions
- The placement phase may have positions that rarely arise naturally

### Implementation complexity

**Medium-high.** Requires:
1. Regret network (can share backbone with main net, separate head)
2. Prioritized regret buffer (capacity K=100-500)
3. Modified self-play: 50% games start from buffer positions
4. Ranking-based training loss for regret network
5. Regret computation: average squared error from state to terminal

### Expected impact

**High.** The +77 Elo improvement on similar-sized boards (9x9, 10x10, 11x11)
is substantial. On a 7x7 board with complex wall interactions, expect similar
or slightly better gains.

---

## 7. Domain-specific input features

**Source:** "Representation Matters for Mastering Chess" (arXiv:2304.14918),
KataGo (arXiv:1902.10565), Game of Amazons (arXiv:2603.10512).

### Key finding

Enhanced input features gave AlphaZero chess **+97 Elo** with zero
architecture changes. Adding derived features (material difference, piece
masks, mobility counts) eliminates in-network computation the CNN would
otherwise need to learn.

### Current Wall Go features (10 planes)

1. Own stones
2. Opponent stones
3. Own wall-top
4. Opponent wall-top
5. Own wall-left
6. Opponent wall-left
7. Board edges
8. Own territory
9. Opponent territory
10. Phase indicator (1=placement, 0=movement)

### Recommended additional features

**Distance/reachability features (high value):**
- Own stone reachability (BFS distance from each own stone to each cell)
- Opponent stone reachability (same for opponent)
- Reachability advantage (sign of difference)
- Connected components (which regions are sealed off)

**Mobility features:**
- Number of legal moves per own stone (normalized)
- Number of legal moves per opponent stone
- Total mobility ratio

**Wall structure features:**
- Wall completeness (how many sides of each cell have walls)
- Enclosed region indicators (cells with 3+ walls)
- Potential territory (cells reachable only by one player)

**Game state features:**
- Turn number / game progress (normalized 0-1)
- Stone count per player (for placement phase)
- Number of remaining legal moves (normalized)

### Implementation complexity

**Low-medium.** Most features can be computed from existing game state.
BFS/reachability is already used for territory calculation. Adding 5-10
planes to the current 10 brings the total to 15-20, requiring only a change
to `conv_input` in the network (10 -> N channels in first layer).

### Expected impact

**Medium-high.** The +97 Elo from chess feature engineering was with a
much larger network. For a small 6-block network, domain features that
encode reachability and territory signals directly could save multiple
residual blocks' worth of learned computation. Estimated +30-60 Elo.

---

## 8. Score prediction vs win/loss value head

**Source:** KataGo (arXiv:1902.10565), AlphaZero chess feature paper
(arXiv:2304.14918).

### Current approach

The value head predicts a single scalar in [-1, 1] via tanh, trained
against `{-1, +1}` game outcomes with MSE loss.

### KataGo's approach

**Win/loss head** + **score prediction head** (separate). The score head
predicts the expected final score difference, discretized into buckets
with cross-entropy loss. A "score belief" distribution captures not just
the mean but the uncertainty.

### AlphaZero chess extension

The WDLP (Win-Draw-Loss-Ply) value head predicts win/draw/loss probabilities
plus expected game length. This gave **+33 Elo** over the standard single
scalar value head.

### Relevance to Wall Go

**High.** Wall Go's final score is territory count, which is a natural
regression target. Predicting the actual score difference (not just who wins)
gives finer gradient signal. This is especially valuable because:
- Games can be won by 1 cell or by 20 cells
- Territory margins correlate with position quality
- Score prediction forces the network to understand territory precisely

### Implementation complexity

**Low.** Add a second value head:
1. Conv 1x1 -> FC -> N outputs (score buckets, e.g., -25 to +25)
2. Cross-entropy loss against actual final score difference
3. Weight: ~0.02 (following KataGo)

### Expected impact

**Medium.** +33 Elo from chess WDLP suggests meaningful improvement. For
a territory game where score prediction is directly meaningful, the impact
should be at the upper end. Estimated +20-40 Elo.

---

## 9. Graph neural networks for territory games

**Source:** "Train on Small, Play the Large" (arXiv:2107.08387).

### What it is

ScalableAlphaZero replaces the CNN with a Graph Isomorphism Network (GIN),
treating the board as a graph where cells are nodes and adjacencies are edges.

**Architecture:** 3 GIN layers, layer normalization, ReLU, hidden dim 512.
Policy head: FC + log-softmax. Value head: FC + global mean pooling + tanh.

**Key result:** Trained for 3 days on small Othello boards, it defeated a
standard AlphaZero trained for 30 days on the target board.

### Relevance to Wall Go

**Medium.** The graph representation naturally encodes wall-modified
adjacency: removing an edge when a wall is placed. However:
- The board is fixed at 7x7, so CNN-to-GNN transfer benefit is limited
- GNNs are slower per inference than CNNs for small fixed grids
- The main advantage (variable board size) is not needed

The conceptual insight is valuable: walls modify the board graph, and
any architecture should encode wall-modified adjacency, not just wall
positions on a grid.

### Implementation complexity

**High.** Complete architecture replacement. Not recommended unless
planning multi-size support.

### Expected impact

**Low** for fixed 7x7. **High** if board size variety is desired.

---

## 10. Transfer learning across board sizes

**Source:** "Transfer of Fully Convolutional Policy-Value Networks Between
Board Game Variants" (arXiv:2102.12375).

### Key findings

- Fully convolutional networks with global pooling enable transfer
- Small-to-large board transfer frequently achieves >50% win rate zero-shot
- Architecture must use global pooling (not FC layers) for value head
- 10 residual blocks, batch normalization, 400 MCTS rollouts
- Fine-tuning after transfer matches or exceeds training from scratch

### Relevance to Wall Go

**Low for current scope.** The game is 7x7 only. However, if smaller boards
(5x5) were used for initial training and transferred to 7x7, this could
accelerate early training phases. The current architecture uses FC layers
in the value head, which would need to be replaced with global pooling.

### Implementation complexity

**Medium.** Requires:
1. Replace `value_fc1 = Linear(49, 64)` with global average pooling
2. Add 5x5 game variant
3. Train on 5x5, then fine-tune on 7x7

### Expected impact

**Low-medium.** Most useful if 7x7 training is very slow. A 5x5 pre-training
phase could bootstrap the network in hours rather than days.

---

## 11. Training without MCTS (KLENT)

**Source:** "Resource-Efficient Model-Free Reinforcement Learning for Board
Games" (arXiv:2602.10894, Feb 2026).

### What it is

KLENT eliminates MCTS entirely during training, using a model-free RL
algorithm with KL regularization, entropy regularization, and lambda-returns.
Directly models Q(s,a) instead of V(s).

**Key result:** 4x more efficient than Gumbel AlphaZero on several games
(Animal Shogi, Gardner Chess, 9x9 Go, Hex, Othello).

**Policy update:** Closed-form optimal policy:
`pi'(a|s) = (1/Z) * exp((Q(s,a) + beta*log(pi(a|s))) / (alpha + beta))`

Hyperparameters: alpha=0.03, beta=0.1, lambda=e^(-1/8) ~ 0.88.

### Relevance to Wall Go

**Medium.** Eliminates the MCTS bottleneck entirely. However:
- The published results show KLENT works on tested games but Wall Go's
  compound action space is more complex
- MCTS is still used at test time for strongest play
- The approach is very recent (Feb 2026) with limited validation

### Implementation complexity

**High.** Complete replacement of training loop:
1. Replace policy+value heads with Q(s,a) head (833 outputs)
2. Implement on-policy rollout collection
3. Add KL and entropy regularization
4. Implement lambda-returns for value estimation
5. Remove MCTS from self-play (but keep for evaluation)

### Expected impact

**Potentially high** but risky. 4x efficiency gain if it works, but
untested on compound-action territory games.

---

## 12. Loss weight balancing

**Source:** Leela Zero GitHub issue #1480, KataGo paper.

### Key finding

Reducing the value loss weight from 1.0 to 0.25 immediately improved both
value head quality and overall playing strength in Leela Chess Zero. The
default 1.0 weight caused value head overfitting while starving the policy
head of gradient signal.

### The reasoning

- Policy head approximates MCTS visit distribution -- hard to overfit
- Value head learns from single game outcomes -- easy to overfit
- Higher policy weight encourages better move selection learning
- Lower value weight prevents memorizing specific game results

### Current Wall Go setup

The Coach.py uses equal weighting (implicit 1.0 for both policy cross-entropy
and value MSE). The learning rate is 0.001 with dropout 0.3.

### Recommended change

Set `value_loss_weight = 0.25` relative to policy loss. This is a one-line
change in the training loop. KataGo uses `c_value = 1.5` but that's in a
multi-head context; for a simple two-head setup, 0.25-0.5 for value relative
to policy is the empirical consensus.

### Implementation complexity

**Trivial.** One line in NNet.py training function.

### Expected impact

**Medium.** Prevents value head overfitting, especially with the small 7x7
board where positions repeat frequently. Estimated 10-20% faster convergence.

---

## 13. Game diversification and opening exploration

**Source:** KataGo (arXiv:1902.10565), RGSC (arXiv:2602.20809).

### KataGo's approach

- First r moves played randomly (r ~ exponential with mean 0.04 * board_size^2)
- For 7x7: mean r ~ 2 random opening moves
- 5% of games branch to try alternative moves from the policy
- Alternative moves: 70% at temperature 1, 25% at temperature 2, 5% uniform
- Board sizes randomized (not applicable for fixed 7x7)
- Komi randomized with Normal(7, 1)

### Current Wall Go setup

Temperature 1 for first 15 moves (`tempThreshold=15`), then greedy.
No game diversification beyond this.

### Recommended changes

1. **Reduce tempThreshold to 10** -- Wall Go games are shorter than Go
2. **Add random opening moves** -- 5-10% of games start with 1-2 random
   placement moves to increase position diversity
3. **Branch games** -- 2-5% of positions, try an alternative move and play
   out a branch game, recording both outcomes
4. **Dirichlet noise at root** -- Already standard in AlphaZero but may not
   be implemented. Add Dir(0.3) noise to root prior with epsilon=0.25.

### Implementation complexity

**Low.** Changes to `_run_episode` in Coach.py.

### Expected impact

**Medium.** Prevents the network from overfitting to a narrow set of
openings. Particularly important during placement phase, which has a
fixed structure. Estimated 15-25% faster exploration of the game space.

---

## 14. Self-play debugging and common pitfalls

**Sources:** Multiple (checkers-MCTS GitHub project, AlphaZero forums,
Leela Zero discussions, RGSC paper, KataGo blog).

### Common problems and solutions

**Value head not learning / flat Elo:**
- The value head may appear flat for 10-15 iterations before sudden
  improvement. This is normal for high-branching-factor games.
- Solution: patience, or reduce value loss weight to prevent overfitting.

**Cold-start problem:**
- Random neural network provides poor MCTS guidance early on.
- Solution: Use more MCTS simulations in early iterations, or use
  Gumbel MCTS which handles random networks better.

**Strategy cycling (Roshambo problem):**
- New model beats old model with strategy B, next iteration learns C that
  beats B but loses to the original A, cycling forever.
- Solution: Maintain a "hall of fame" of past models. Evaluate against
  multiple past versions, not just the previous best.

**Overfitting to self-play distribution:**
- The network only sees positions from its own games, missing important
  states it avoids.
- Solution: Regret-guided search control (Section 6), random opening moves
  (Section 13), or explicit position perturbation.

**Too many rejected models:**
- Arena comparison at 55% threshold with only 40 games has high variance.
- Solution: Increase to 60-100 arena games, or lower threshold to 52%.

### Wall Go specific concerns

- **Placement phase collapse:** If the network always places stones in the
  same positions, the movement phase training data becomes homogeneous.
  Ensure placement phase has sufficient exploration (temperature, noise).
- **Wall asymmetry:** Top/left walls are encoded differently from bottom/right.
  The 8-fold symmetry augmentation should handle this, but verify.
- **Long games:** MAX_MOVES=200 may discard important late-game positions.
  Monitor what fraction of games hit this limit.

---

## 15. Amazons-specific AI research

**Sources:** Mueller (U. Alberta) publications, arXiv:2603.10512,
MDPI Algorithms 2024.

### Game properties shared with Wall Go

| Property | Amazons | Wall Go |
|----------|---------|---------|
| Permanent board modification | Arrow placement | Wall placement |
| Combined move + placement | Move queen, shoot arrow | Move stone, place wall |
| Territory scored by enclosure | Yes | Yes |
| High branching factor | 100s-1000s | 100-200 |
| Game decomposition | Late-game splits into regions | Wall-created regions |

### Key evaluation concepts from Amazons

**Territory evaluation** uses accessibility: if a player can reach a cell
more easily than the opponent, that cell is likely their territory. This
maps directly to Wall Go's territory computation.

**Mobility evaluation** counts how many cells each stone can reach.
Normalized mobility ratio is a strong heuristic signal.

**Position score** considers "minimum number of steps required for any
piece to reach square A" -- a BFS-based metric that captures strategic
value of positions.

### Amazons LLM+GAT framework (2026)

The most recent work (arXiv:2603.10512) uses:
- Separate autoencoders for movement vs. arrow placement
- 5 evaluation measures: adjacency-territory, line-territory, one-mobility,
  line-mobility, position score
- Graph Attention Networks with 8 attention heads
- Movement variance (8.0e-6) much lower than placement variance (2.1e-5),
  suggesting the two phases have different learning dynamics

### Notable finding: No neural network Amazons paper exists

As of 2026, there is **no published paper** applying AlphaZero-style
self-play training to the Game of Amazons with a CNN. The existing work
uses either classical MCTS, handcrafted evaluation, or the LLM+GAT hybrid.
Wall Go's training pipeline would be among the first for this class of game.

---

## 16. Quoridor AlphaZero implementations

**Sources:** GitHub repositories (dorakingx/AlphaQuoridor,
xphoniex/alphazero-quoridor, cryer/AlphaZero_Quoridor).

### Findings

Multiple independent implementations exist, all based on alpha-zero-general.
Common patterns:

- **Board encoding:** 2D array with separate channels for pawn positions and
  wall positions. Most use simple binary planes, not derived features.
- **Action space:** Combined movement (8-direction) + wall placement
  (horizontal/vertical at each intersection). Similar compound structure
  to Wall Go.
- **Training limitations:** All repositories report training on small boards
  (3x3, 5x5) due to compute constraints. None achieved strong play on
  standard 9x9 Quoridor.
- **Architecture:** Standard alpha-zero-general ResNet, no custom modifications.

### Key lesson

The straightforward alpha-zero-general approach works for barrier games but
requires significant compute. None of the implementations adopted KataGo-style
optimizations, suggesting these are low-hanging fruit for improvement.

### OpenSpiel support

OpenSpiel includes both Amazons and Quoridor (though Quoridor has known issues).
This framework could serve as a reference for game interface design but uses
different training algorithms.

---

## 17. Recommended implementation order

Ranked by (expected impact / implementation effort):

### Tier 1: Implement first (high impact, low-medium effort)

1. **Loss weight rebalancing** (Section 12)
   - Effort: 1 hour
   - Change value_loss_weight to 0.25
   - Expected: 10-20% faster convergence

2. **Ownership auxiliary head** (Section 1)
   - Effort: 1-2 days
   - Add 7x7 ownership prediction head + loss term
   - Expected: 1.5-2x training speedup

3. **Dirichlet noise + opening exploration** (Section 13)
   - Effort: 2-4 hours
   - Add Dir(0.3) noise at MCTS root, reduce tempThreshold
   - Expected: 15-25% better exploration

4. **Playout cap randomization** (Section 2)
   - Effort: 4-8 hours
   - 75% fast search (25 sims), 25% full search (100 sims)
   - Expected: 1.3-1.5x more self-play games per iteration

### Tier 2: Implement next (high impact, medium effort)

5. **Gumbel AlphaZero** (Section 5)
   - Effort: 2-3 days
   - Replace PUCT selection with Gumbel-Top-k + sequential halving
   - Expected: 50-100 Elo improvement at same compute

6. **Domain-specific input features** (Section 7)
   - Effort: 1-2 days
   - Add reachability, mobility, wall completeness planes
   - Expected: +30-60 Elo

7. **Score prediction head** (Section 8)
   - Effort: 4-8 hours
   - Add score difference prediction as auxiliary loss
   - Expected: +20-40 Elo

### Tier 3: Consider later (high impact, high effort)

8. **Regret-guided search control** (Section 6)
   - Effort: 3-5 days
   - Prioritized regret buffer + regret network
   - Expected: +50-80 Elo

9. **Move groups for MCTS** (Section 4)
   - Effort: 2-3 days
   - Group actions by stone in MCTS tree
   - Expected: 20-30x MCTS efficiency (from Amazons results)

10. **Action space decomposition** (Section 3)
    - Effort: 3-5 days
    - Autoregressive or factored policy head
    - Expected: Better policy learning for compound actions

### Not recommended (for current scope)

- GNN architecture (Section 9) -- overkill for fixed 7x7
- KLENT (Section 11) -- too experimental, untested on this game class
- Board size transfer (Section 10) -- single board size

---

## Key references

### Papers

- Wu, D.J. "Accelerating Self-Play Learning in Go" (2019). arXiv:1902.10565
- Gao et al. "Train on Small, Play the Large" (2021). arXiv:2107.08387
- Czech et al. "Representation Matters for Mastering Chess" (2023). arXiv:2304.14918
- Danihelka et al. "Policy Improvement by Planning with Gumbel" (2022). ICLR.
- Wang et al. "Regret-Guided Search Control for Efficient Learning in AlphaZero" (2026). arXiv:2602.20809
- Schrittwieser et al. "Resource-Efficient Model-Free RL for Board Games" (2026). arXiv:2602.10894
- Wang et al. "Amazons Chess Decision Framework" (2026). arXiv:2603.10512
- Boer et al. "Injecting Combinatorial Optimization into MCTS" (2024). arXiv:2406.08766
- Dennis et al. "Transfer of Fully Convolutional Policy-Value Networks" (2021). arXiv:2102.12375
- "Efficient Optimization of MCTS for Amazons" (2024). Algorithms 17(8):334

### Repositories

- KataGo: github.com/lightvector/KataGo
- alpha-zero-general: github.com/suragnair/alpha-zero-general
- AlphaQuoridor: github.com/dorakingx/AlphaQuoridor
- alphazero-quoridor: github.com/xphoniex/alphazero-quoridor
- MiniZero: github.com/rlglab/minizero
- LightZero: github.com/opendilab/LightZero
- OpenSpiel: github.com/google-deepmind/open_spiel

### Discussion threads

- Leela Zero loss weight tuning: github.com/leela-zero/leela-zero/issues/1480
- KataGo methods documentation: github.com/lightvector/KataGo/blob/master/docs/KataGoMethods.md
