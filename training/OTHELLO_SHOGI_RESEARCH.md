# Othello and Shogi AI research: relevance to Wall Go

Deep technical analysis of AI training approaches for Othello (Reversi) and
Shogi, evaluated against Wall Go's specific challenges: permanent walls,
corridor tactics, territory enclosure, dual-purpose barrier placement, and
high branching factor.

Conducted May 2026.

---

## Table of contents

1. [Othello deep analysis](#1-othello-deep-analysis)
   - [1.1 Pattern-based evaluation (Logistello, Edax, Egaroucid)](#11-pattern-based-evaluation)
   - [1.2 Neural network approaches](#12-neural-network-approaches)
   - [1.3 Stable discs and permanent territory](#13-stable-discs-and-permanent-territory)
   - [1.4 Mobility as a key evaluation feature](#14-mobility-as-a-key-evaluation-feature)
   - [1.5 Corner/edge strategy and territorial control](#15-corneredge-strategy-and-territorial-control)
   - [1.6 Position swings and value head instability](#16-position-swings-and-value-head-instability)
   - [1.7 Input features for Othello neural networks](#17-input-features-for-othello-neural-networks)
   - [1.8 Endgame solving](#18-endgame-solving)
   - [1.9 10x10 Othello research](#19-10x10-othello-research)
   - [1.10 Othello-GPT and emergent world models](#110-othello-gpt-and-emergent-world-models)
   - [1.11 Othello was solved (2023)](#111-othello-was-solved-2023)
2. [Shogi deep analysis](#2-shogi-deep-analysis)
   - [2.1 AlphaZero for Shogi](#21-alphazero-for-shogi)
   - [2.2 NNUE: origin and architecture](#22-nnue-origin-and-architecture)
   - [2.3 dlshogi architecture and training](#23-dlshogi-architecture-and-training)
   - [2.4 Elmo and KPPT features](#24-elmo-and-kppt-features)
   - [2.5 Drop mechanic and action space handling](#25-drop-mechanic-and-action-space-handling)
   - [2.6 King safety and fortress evaluation](#26-king-safety-and-fortress-evaluation)
   - [2.7 Sacrifice tactics](#27-sacrifice-tactics)
3. [Cross-game comparison matrix](#3-cross-game-comparison-matrix)
4. [Techniques applicable to Wall Go](#4-techniques-applicable-to-wall-go)
   - [4.1 Pattern-based evaluation from Othello](#41-pattern-based-evaluation-from-othello)
   - [4.2 NNUE incremental evaluation from Shogi](#42-nnue-incremental-evaluation-from-shogi)
   - [4.3 Action space handling from Shogi drops](#43-action-space-handling-from-shogi-drops)
   - [4.4 Endgame solving from Othello](#44-endgame-solving-from-othello)
   - [4.5 Curriculum learning approaches](#45-curriculum-learning-approaches)
   - [4.6 Value head training: policy vs value loss](#46-value-head-training-policy-vs-value-loss)
   - [4.7 ScalableAlphaZero: GNN and board size transfer](#47-scalablealphazero-gnn-and-board-size-transfer)
   - [4.8 Phase-dependent evaluation from Othello](#48-phase-dependent-evaluation-from-othello)
   - [4.9 Egaroucid's differential pattern updates](#49-egaroucids-differential-pattern-updates)
5. [Consolidated recommendations](#5-consolidated-recommendations)
6. [Sources](#6-sources)

---

## 1. Othello deep analysis

### 1.1 Pattern-based evaluation

The strongest classical Othello programs (Logistello, NTest, Edax, Egaroucid)
all use pattern-based evaluation, not neural networks. Understanding why
this works reveals fundamental properties of the game.

**Logistello (Michael Buro, 1997)**

Logistello defeated the human world champion 6-0. Its evaluation function:

- Uses **1.5 million pattern-based features** with an essentially linear
  architecture plus sigmoid squashing at the output
- Trained via **logistic regression** on millions of game positions
- Maintains **13 separate evaluation functions**, one per game stage (based
  on disc count), because the strategic meaning of patterns changes
  dramatically across the game
- Specific patterns: horizontals/verticals of length 8, diagonals of length
  4-8, 3x3 corner, 2x5 corner, edge+2X configurations
- Each pattern configuration is looked up in a pre-computed table; the
  evaluation is the weighted sum of all pattern values
- Feature weights stored as 16-bit integers, organized into phase-dependent
  tables

**Edax (Richard Delorme)**

The program used to solve Othello in 2023:

- Pattern-based evaluation with **46 pattern features**
- Separate evaluation functions per game stage (factorization by game course)
- Each pattern has static, justification, and shadow values
- MultiProbCut selective search with Young Brothers Wait Concept (YBWC)
  parallel search
- Highly optimized bitboard move generator

**Egaroucid (Nyanyan, 2024-2025 -- currently strongest)**

Winner of CodinGame Othello World Championship (2021, 2023, 2025) and
Othello AI Tournament Champion (2024):

- Uses **64 distinct features** generated from base patterns through rotation
  and flipping
- Each pattern has its own small neural network model; the evaluation is
  the **sum of all pattern-NN outputs**
- Trained on **3.2+ billion positions** using self-play at various depths
  (level 11 AI, random openings, 12-40 ply)
- 60 separate evaluation functions, one per game move (more granular than
  Logistello's 13 stages)
- Uses **Adam optimizer in CUDA** rather than deep learning for the overall
  evaluation
- Implements **differential calculation**: when a move is made, only the
  patterns that intersect the changed squares are recomputed, using
  `3^x` index arithmetic rather than full recalculation
- SIMD-accelerated differential updates: ~13 calculations per move using
  256-bit vectors
- Achieved 3.5 stones MAE on evaluation accuracy; an experimental NNUE-style
  network achieved only 5.4 stones MAE and was abandoned

**WALL GO RELEVANCE:** Pattern-based evaluation is directly applicable.
Wall Go positions contain repeating local structures: corner territories,
edge walls, corridor configurations, and bottleneck patterns. A pattern
table indexed by local wall configurations around each cell could encode
"this 3x3 neighborhood with these walls is worth X to player Y." The
key insight from Othello is that per-pattern neural networks (Egaroucid's
approach) outperform single large neural networks for this class of game.
However, Wall Go's patterns are more complex than Othello's because they
involve wall edges (not just cell occupancy), making the pattern space
larger. A practical approach would be to identify the 10-20 most
informative wall patterns and train small lookup tables or tiny networks
for each.

---

### 1.2 Neural network approaches

**CNN for Othello (Jaskowski et al., 2018 -- arXiv:1711.06583)**

- Trained CNNs as **move predictors** on an expert game database
- Achieved 57.4% prediction accuracy with an 11-layer CNN
- Defeated Edax at 2-ply, making it the strongest 1-ply Othello player at
  the time
- Board encoded as an **8x8 two-channel binary image** (player discs,
  opponent discs)
- Alternative encoding: three inputs per square (+1/-1 for own, -1/+1 for
  opponent, 0/0 for empty) outperformed single-input encoding
- Key finding: CNNs work despite Othello's **complete lack of translational
  invariance** (unlike Go, where patterns translate freely across the board)
- Zero-padding on edges so all layers maintain 8x8 spatial dimensions

**AlphaZero implementations for Othello**

Multiple alpha-zero-general implementations exist:

- suragnair/alpha-zero-general: PyTorch/Keras, 6x6 and 8x8 Othello
- 6x6 Othello trained in ~3 days on Tesla K80 (80 iterations, 100 episodes,
  25 MCTS simulations)
- Some implementations beat Edax up to level 7
- Standard architecture: ResNet body with policy + value heads

**WALL GO RELEVANCE:** The translational invariance finding is significant.
Wall Go's 7x7 board also lacks translational invariance -- corner positions,
edge positions, and center positions have fundamentally different strategic
values. The fact that CNNs still work on Othello despite this suggests our
7x7 ResNet approach is sound. The three-input-per-square encoding idea is
worth testing: instead of separate binary planes for own/opponent stones,
use a single plane with +1/-1/0 encoding, potentially saving input channels.

---

### 1.3 Stable discs and permanent territory

This is the most direct parallel between Othello and Wall Go.

**Stable discs in Othello:**

- A disc in a corner can **never be flipped** -- it is permanently owned
- Discs along an edge adjacent to a stable corner become stable themselves
- When a player owns two adjacent corners, the entire connecting edge is
  permanently owned
- Stable disc counts are a core evaluation feature: they represent
  **guaranteed territory** that cannot change

**How stability is computed:**

- Corner occupancy check (trivial)
- Edge stability: propagate from corners along edges
- Interior stability: more complex, requires checking all 4 direction pairs
  (NW-SE, N-S, NE-SW, E-W) to determine if a disc is bracketed by stable
  discs in all directions
- Stability computation is used both for evaluation and for search pruning
  (stability cutoff -- if one player has enough stable discs, the position
  can be evaluated without further search)

**WALL GO RELEVANCE:** **Extremely high.** Wall Go's sealed territories are
directly analogous to Othello's stable discs -- once a region is enclosed
by walls and contains only one player's stones, those cells are permanently
owned. The key parallel:

| Othello stable discs | Wall Go sealed territory |
|---------------------|------------------------|
| Corner disc = permanent | Fully enclosed region = permanent |
| Edge stability propagates from corners | Wall-sealed territory propagates from board edges |
| Stability count is a key eval feature | Sealed territory count should be a key eval feature |
| Stability cutoff prunes search | Sealed regions could be excluded from further search |

Wall Go's existing territory planes (planes 7-8 in the tensor) partially
capture this, but they do not distinguish between "sealed territory that
cannot change" and "current territory that might be broken open." Adding a
separate "sealed territory" input plane would directly encode this concept.
Egaroucid uses a **stability cutoff** in search -- once enough stable discs
exist, the position can be evaluated without deep search. A similar cutoff
for Wall Go could skip search when sealed territories clearly determine the
winner.

---

### 1.4 Mobility as a key evaluation feature

**Othello mobility:**

- **Current mobility**: number of legal moves available right now
- **Potential mobility**: number of empty squares adjacent to opponent discs
  (future move availability)
- Mobility is the dominant middle-game evaluation feature
- Paradox: having fewer discs in mid-game often means more mobility, which
  is strategically better
- Expert strategy is to **minimize your own disc count** in early/mid-game
  to maintain flexibility

**Phase-dependent importance:**

- Opening (moves 1-20): mobility matters somewhat
- Middle game (moves 20-40): mobility is the **dominant factor**
- End game (moves 40-60): disc count becomes the only factor

**WALL GO RELEVANCE:** **High.** Wall Go has an identical dynamic: mobility
(number of legal moves per stone) is a critical strategic concept.
Specifically:

- Walls restrict mobility -- placing a wall on a cell's edge permanently
  reduces movement options from that cell
- "Corridor traps" are the Wall Go equivalent of Othello's mobility squeeze
- The dual-purpose dilemma (walls help territory but restrict movement) is
  analogous to Othello's disc-count paradox (more discs = less mobility)

The existing training pipeline does not encode mobility as an explicit
input feature. Adding mobility planes (per-stone legal move count) would
give the network a pre-computed feature that otherwise requires multiple
convolutional layers to infer. This was already recommended in the existing
RESEARCH_FINDINGS.md (Section 7) and the Othello literature strongly
reinforces its importance.

---

### 1.5 Corner/edge strategy and territorial control

**Othello corner/edge control:**

- Corners are the most valuable positions (permanent, cannot be flipped)
- X-squares (diagonally adjacent to corners) are the most dangerous to
  occupy -- they typically give the opponent the adjacent corner
- C-squares (orthogonally adjacent to corners) are also risky early
- Once corners are secured, edge discs become stable
- Two adjacent corners = entire connecting edge is permanently owned

**WALL GO RELEVANCE:** **Medium-high.** Wall Go's board edges serve a
similar function to Othello's corners:

- Board edges are "free walls" -- they provide one side of territory
  enclosure for free
- Corner cells in Wall Go only need 2 walls to be fully enclosed (board
  provides the other 2)
- Edge cells need 3 walls; center cells need 4 walls
- Strategy: building territory from corners/edges outward is more efficient
  than enclosing center territory

This suggests that the existing "board edges" plane (plane 6 in the tensor)
is valuable, and could be supplemented with a "distance from edge" plane
that encodes how many walls are needed per cell for full enclosure.

---

### 1.6 Position swings and value head instability

**The Othello value head problem:**

- A single move in Othello can flip 1-18 discs, causing dramatic position
  swings
- Training neural network evaluation functions shows **high-frequency
  oscillations** -- performance changes by 10+ units during just 10
  training games
- Root cause: training one network to evaluate across three distinct game
  phases (opening, middle, endgame) is equivalent to multi-task learning
  with conflicting objectives

**Solutions discovered in Othello research:**

1. **Application coefficients**: phase-dependent weighting of evaluation
   components. Reduced oscillations and improved stability significantly.
2. **Phase-dependent evaluation**: Logistello uses 13 separate evaluation
   functions; Egaroucid uses 60 (one per move number). The evaluation
   adapts to the game phase.
3. **Multiple training targets**: instead of just win/loss, train on
   mobility counts, stable disc counts, and final score. This gives
   phase-appropriate gradient signal.

**WALL GO RELEVANCE:** **High.** If the current training pipeline shows
a flat or oscillating value head, the Othello research points to a clear
explanation: the value function needs to evaluate different things in the
placement phase vs. early movement vs. late game. Specific remedies:

- The existing phase indicator plane (plane 9) helps but is binary
  (placement vs. movement). Adding a continuous game progress feature
  (turn number / max turns) would give finer phase information.
- Logistello's 13-phase approach suggests that **auxiliary loss targets**
  that change meaning across phases would help. This aligns with the
  KataGo ownership head recommendation in RESEARCH_FINDINGS.md --
  ownership targets provide per-cell gradient signal that is consistent
  across game phases.
- Egaroucid's finding that per-pattern NNs outperform a single large NN
  suggests the value head should be **larger** or **multi-headed** to
  handle phase complexity.

---

### 1.7 Input features for Othello neural networks

**Common input encodings:**

1. **Minimal (2 channels):** player discs (binary), opponent discs (binary)
2. **Three-input (2 channels, different encoding):** (+1,-1) for own,
   (-1,+1) for opponent, (0,0) for empty
3. **Extended (4+ channels):** add legal moves plane, frontier discs plane,
   stability plane, mobility count plane

**Logistello's feature set (for pattern evaluation, not NN):**

- Horizontals/verticals of length 8 (all 4 rows and 4 columns)
- Diagonals of length 4, 5, 6, 7, 8
- 3x3 corner configurations (4 corners)
- 2x5 corner-edge configurations (4 corners)
- Edge+2X configurations (edge row plus the two X-squares)
- Parity (odd/even number of empty squares)
- Total: ~1.5M features across 13 game stages

**Key insight:** The most informative features for Othello are **local
spatial patterns**, not global board features. Logistello's success with
pattern tables, and Egaroucid's success with per-pattern NNs, both
confirm that local structure dominates evaluation.

**WALL GO RELEVANCE:** This strongly supports adding domain-specific
input features to Wall Go's tensor. The current 10 planes are a good
start, but Othello research shows that pre-computed derived features
(stability, mobility, local patterns) dramatically improve evaluation
quality. The most impactful additions for Wall Go:

1. **Wall completeness per cell** (0-4 walls present): 1 plane
2. **Stone reachability** (BFS distance from nearest own/opponent stone):
   2 planes
3. **Sealed region indicator** (cells in fully enclosed regions): 1 plane
4. **Mobility per stone** (normalized legal move count): 2 planes
5. **Game progress** (turn number / max turns): 1 plane

Total: 10 + 7 = 17 input planes. This is still well within the 28-104
channel range used by Shogi/Chess networks.

---

### 1.8 Endgame solving

**Othello endgame solving:**

- Programs switch to exact solving when fewer than ~20-24 empty squares
  remain
- Principal Variation Search (enhanced alpha-beta) with null-window search
- Move ordering by square type: corners first, then edges, then interior
- Fastest first: play moves that result in the fewest legal responses
- Edax can perfectly solve positions with 36 empty squares (used for the
  full game solution)

**Egaroucid endgame techniques:**

- Perfect read activates at 24 empty squares (Level 21)
- Specialized hand-coded functions for 1-4 empty squares remaining
- 1 square: direct counting with pre-computed flip tables
- 2-4 squares: skip legal move generation, use adjacency checks
- Quasi-parity ordering: divide board into 4x4 sub-boards, prioritize
  odd-parity regions using SIMD shuffle

**WALL GO RELEVANCE:** **Medium-high.** Wall Go endgame positions --
where few legal moves remain and most territory is sealed -- are
analogous to Othello's empty-square endgame. When only a few cells
remain unassigned to territory, exact solving becomes feasible:

- With ~5-10 legal moves remaining, alpha-beta can solve to terminal
  in milliseconds
- This could be used as an inference-time enhancement: when MCTS detects
  few legal moves, switch to exact endgame search instead of neural
  evaluation
- The "sealed region" concept maps to Othello's approach of only computing
  the unresolved portion of the board

A practical implementation: count legal moves at each MCTS leaf. If
fewer than some threshold (e.g., 15), use minimax with the neural network
as evaluation function instead of pure neural evaluation. This hybrid
approach is standard in strong Othello programs and would improve endgame
play quality.

---

### 1.9 10x10 Othello research

- AlphaZero implementation for 10x10 Othello exists (Othello_LTBeL, C++)
- ScalableAlphaZero (arXiv:2107.08387) tested on multiple Othello board
  sizes: trained 3 days on small boards, defeated standard AlphaZero trained
  30 days on large boards
- 10x10 Othello has higher branching factor (~14 average) than 8x8 (~10),
  closer to Wall Go's range but still much lower

**WALL GO RELEVANCE:** **Low-medium.** The 10x10 research is interesting
for the ScalableAlphaZero result (small-to-large transfer) but the
branching factors are still an order of magnitude lower than Wall Go's
100-200. The transfer learning result is more relevant and is covered
in Section 4.7.

---

### 1.10 Othello-GPT and emergent world models

**Key findings (Li et al., 2022; Nanda, 2023):**

- A GPT-2 model trained only to predict legal Othello moves (from move
  sequences, no board state input) spontaneously learned to represent the
  full board state internally
- The board representation is **linearly encoded** in the model's
  activations and can be extracted with near-unity accuracy
- Interventions on the internal representation causally affect model output
  -- it genuinely "understands" the board, not just memorizing sequences

**MetaOthello (2026):**

- Trained transformers on multiple Othello rule variants simultaneously
- Found that a shared board-state representation emerges that transfers
  causally across variants
- Cross-model feature similarity above 80%

**WALL GO RELEVANCE:** **Medium (conceptual).** This suggests that even
simple sequence models can learn board topology from move sequences alone.
For Wall Go, this implies:

1. The neural network should be able to learn wall topology implicitly,
   but providing explicit topology features (reachability, connectivity)
   will accelerate learning
2. Mechanistic interpretability techniques could be applied to the trained
   Wall Go network to understand what board features it has learned --
   useful for debugging a flat value head

---

### 1.11 Othello was solved (2023)

**Takizawa, Hiroki. "Othello is Solved." arXiv:2310.19387**

- 8x8 Othello weakly solved: perfect play by both sides leads to a **draw**
- Used a modified version of Edax on the MN-J supercomputer (Preferred
  Networks)
- Methodology:
  1. Generate target positions after 14 moves (50 empty squares)
  2. Solve each position with alpha-beta to 36 empty squares remaining
  3. Use Edax to solve from 36 empties to terminal
  4. ~1.5 x 10^18 total search positions across ~1.5 x 10^9 problems
- Key modifications to Edax:
  - Disabled aspiration search during iterative deepening (shallow iterations
    need wider windows for correctness when solving)
  - Modified move ordering to ignore shallow transposition table results
    (unreliable at extreme search depths)
  - Null-window searches with [-3,+3] or [-1,+1] windows
  - Deterministic computation for reproducibility

**WALL GO RELEVANCE:** **Low for the solving result itself** (Wall Go is
far from solvable), but **medium for the techniques:**

- The aspiration search modification is relevant to any deep alpha-beta
  implementation
- The principle of solving from a "bottleneck position" (36 empties) is
  analogous to Wall Go endgame: identify positions where the game is
  essentially decided and switch to exact computation

---

## 2. Shogi deep analysis

### 2.1 AlphaZero for Shogi

**DeepMind AlphaZero (Silver et al., 2018 -- arXiv:1712.01815)**

AlphaZero mastered Shogi using the same architecture and hyperparameters
as Chess and Go, with no game-specific modifications.

**Architecture for Shogi:**

- Body: 19 residual blocks, 256 filters, 3x3 convolutions
- Same architecture for all three games (Chess, Shogi, Go)
- Input: 362 planes on a 9x9 board
- Policy output: 9x9x139 = 11,259 possible moves

**Input encoding (362 planes):**

- 14 planes per piece type x 2 players = 28 planes for piece positions
- 7 planes per player for prisoner counts (pieces in hand)
- 3 planes for repetition tracking
- 1 plane each for color and total move count
- 8-step history of board positions

**Policy encoding (9x9x139 = 11,259 moves):**

- 64 planes for "queen moves" (1-7 squares in 8 directions)
- 2 planes for knight moves
- 64 planes for promoting queen moves
- 2 planes for promoting knight moves
- **7 planes for piece drops** (7 droppable piece types)
- Illegal moves masked to zero probability, remaining normalized

**Training details:**

- 12 hours training, 24 million self-play games
- 800 MCTS simulations per move (~80ms average)
- Hardware: 5,000 TPUs for self-play, 64 TPUs for training
- First outperformed Elmo after 2 hours (110,000 steps)
- Final result: defeated Elmo 90-8-2 in 100 games

**WALL GO RELEVANCE:** The most relevant aspect is **how AlphaZero handles
the large action space from drops.** Shogi's 11,259 possible moves per
position (vs. Wall Go's 833) demonstrate that a flat policy head can
handle large action spaces when combined with MCTS and illegal move
masking. The 7 drop planes are analogous to Wall Go's 4 wall-side
choices -- both represent "placement on the board" actions that are
separate from movement.

However, AlphaZero's compute budget (5,000 TPUs, 24M games) is vastly
larger than what is feasible for Wall Go. The techniques that matter for
Wall Go are those that reduce this compute requirement -- which is why
KataGo-style optimizations (already in RESEARCH_FINDINGS.md) are more
relevant than raw AlphaZero.

---

### 2.2 NNUE: origin and architecture

**NNUE (Efficiently Updatable Neural Network) -- Yu Nasu, 2018**

Originally invented for Shogi in the YaneuraOu engine, later adapted to
Chess (Stockfish 12, 2020), where it caused a massive Elo jump.

**Core architecture:**

- **Sparse input layer**: 768 binary neurons for chess (6 pieces x 2 colors
  x 64 squares); much larger for Shogi due to piece types and drops
- **Accumulator (hidden layer 1)**: typically 1024-3072 neurons
- **Output layers**: 2-3 small fully connected layers (e.g., 1024 -> 32 ->
  32 -> 1)
- **Activation**: Squared Clipped ReLU (SCReLU) for best results
- **Quantization**: 16-bit weights for input layer, 8-bit for subsequent
  layers

**HalfKP / HalfKA feature sets:**

- Pieces indexed relative to king position
- "Half" means separate perspectives for each side
- Two accumulators maintained: one for each player's viewpoint
- Concatenated with side-to-move first for final evaluation

**The incremental update mechanism:**

This is NNUE's key innovation. Because only a few input features change
per move:

1. **Quiet moves** change 2 input neurons (piece leaves one square, arrives
   at another)
2. **Captures** change 3 neurons (moving piece, captured piece, destination)
3. **Castling** changes 4 neurons

Instead of recomputing the full first hidden layer (which involves a
massive sparse matrix multiply), the system:
- Subtracts weight contributions from deactivated neurons
- Adds weight contributions from newly activated neurons
- The accumulator (pre-activation values of hidden layer 1) is stored
  per-ply in an accumulator stack

**Advanced techniques in Stockfish NNUE:**

- **King buckets**: separate accumulator weights for different king
  positions (reduces input space via horizontal mirroring)
- **Output buckets**: multiple output weight sets based on remaining
  material count
- **Finny tables**: cache pre-computed accumulators for king-position
  changes
- **Lazy evaluation**: delay accumulator computation until evaluation is
  actually needed (many nodes are pruned before evaluation)
- **Pairwise multiplication**: element-wise multiply pairs of accumulator
  elements to capture feature interactions

**Egaroucid tested NNUE for Othello and abandoned it:**

- A 128-input, 32-node hidden layer NNUE achieved 5.4 stones MAE
- The pattern-based approach achieved 3.5 stones MAE
- NNUE was ~4x slower per evaluation than the optimized pattern system
- Conclusion: for Othello, per-pattern evaluation with differential updates
  outperforms NNUE

**WALL GO RELEVANCE:** **Medium-high, with caveats.** The incremental
update concept is directly applicable to Wall Go because each move changes
very few things:

- 1 stone moves (affects 2 cells: source and destination)
- 1 wall is placed (affects 1 cell edge)
- Territory assignments may change (but only in the region around the wall)

A Wall Go NNUE would:
- Have input features indexed by stone positions and wall configurations
- Update only the features affected by the latest move
- Store accumulators per-ply for MCTS rollback

However, the Egaroucid finding is cautionary: for a small board with clear
local patterns, a pattern-based approach might outperform NNUE. The
decision depends on whether Wall Go's evaluation is dominated by local
patterns (favoring pattern tables) or global interactions (favoring a
network).

For the current AlphaZero pipeline, the most practical NNUE insight is:
**design input features that are sparse and change minimally per move.**
The existing 10-plane tensor already does this partially (stone planes
change 2 cells, wall planes change 1 cell per move).

---

### 2.3 dlshogi architecture and training

**DeepLearningShogi (TadaoYamaoka)**

A full deep learning framework for Shogi, implementing AlphaZero-style
self-play with specific adaptations for Shogi.

**Input encoding (104 channels on 9x9):**

- 28 channels for piece positions (14 piece types x 2 colors)
- 38 channels for hand pieces (pieces held by each player, by type and
  quantity)
- 38 channels for additional game state (turn, repetition counts, move
  legality)

**Move encoding (2,187 values = 9x9x27):**

- Each value represents a specific piece-move combination
- 27 move types cover all directions, promotions, and drops
- Compared to AlphaZero's 11,259 possible moves, this is more compact
  because it encodes moves relative to source square

**Neural network:**

- 12 convolutional layers with 256 filters, 3x3 kernels
- Batch normalization throughout
- Policy head: 1x1 conv producing 2,187 outputs
- Value head: FC layers 256 -> 1
- Both ResNet and non-ResNet variants supported

**Training pipeline:**

1. Supervised learning from expert game records (HCPE/HCPE3 format)
2. Feature extraction: positions -> 104-channel tensors
3. Model training: multi-task learning (policy cross-entropy + value MSE)
4. Optional reinforcement learning via self-play
5. Stochastic Weight Averaging for stability
6. Transfer learning: pre-train policy network, transfer weights to
   initialize policy-value network

**WALL GO RELEVANCE:** The most relevant aspects:

1. **Transfer learning pipeline**: dlshogi pre-trains a policy-only network
   on expert moves, then transfers shared layers to initialize a
   policy-value network. For Wall Go, this could mean: train a policy
   network first (easier to learn), then add the value head with
   pre-trained trunk weights. This could help with the cold-start problem.

2. **Compact move encoding**: dlshogi's 2,187 moves vs. AlphaZero's 11,259
   shows that encoding moves relative to source square (not absolute
   coordinates) significantly reduces the action space. Wall Go already
   does something similar (stone index + destination + wall side), but
   the absolute destination encoding could be replaced with relative
   direction + distance.

3. **Supervised pre-training**: dlshogi uses expert game records for initial
   training, which is much faster than pure self-play for bootstrapping.
   For Wall Go, generating a dataset of "reasonable" moves (from strong
   minimax or human play) and pre-training the policy head could
   dramatically reduce cold-start time.

---

### 2.4 Elmo and KPPT features

**Elmo (WCSC27 champion, 2017)**

The strongest traditional Shogi engine before AlphaZero, using handcrafted
features:

- **KPPT feature type**: King-Piece-Piece-Turn
  - KPP: three-element relationship between king position and two other
    piece positions
  - KKP: two kings plus one piece
  - Turn (T): side to move
  - Stored in ~1 million feature weights, trained by supervised learning
    from expert games
- Combined with the YaneuraOu search engine (high-performance alpha-beta)
- Features manually designed to capture strategic Shogi concepts

**The KPPT approach:**

- Each feature captures a specific spatial relationship: "Given the king at
  square A, piece X at square B, and piece Y at square C, the evaluation
  contribution is W(A,B,C)"
- Bonanza introduced this approach; Elmo refined it
- Training: learn feature weights that predict expert moves during
  alpha-beta search
- Massive parameter count (~1M weights) but each is a simple integer lookup

**WALL GO RELEVANCE:** **Medium.** The KPPT concept of indexing features
by relationships between key pieces is transferable:

- A "Wall Go KPP" could index features by: stone position, nearest wall
  configuration, and nearest opponent stone
- This captures the three-way interaction between movement, barriers, and
  opposition that defines Wall Go strategy
- However, the 1M-feature approach requires extensive domain knowledge to
  design the feature templates. For Wall Go, a neural network that learns
  these relationships implicitly is more practical than handcrafting them.

---

### 2.5 Drop mechanic and action space handling

**Shogi drops:**

- Captured pieces change sides and can be placed ("dropped") on any legal
  empty square
- This creates a massive action space explosion: at any position, a player
  can potentially drop 7 piece types x ~60 empty squares = ~420 additional
  moves on top of regular moves
- Total possible moves per position: up to 593 (practical: much lower)

**How AlphaZero handles drops:**

- Drops are encoded as 7 separate planes in the 139-channel policy output
- Each plane represents "drop piece type X at this square"
- Illegal drops (e.g., pawn on a file that already has an unpromoted pawn)
  are masked to zero
- The network learns which drop positions are valuable through self-play

**How dlshogi handles drops:**

- Drops encoded within the 2,187 move integer space
- Move encoding: first 8 planes of direction indicator -- plane 0 is "from
  a board position" (one-hot), planes 1-7 are "drop piece type X" (binary)
- The separation of "move from board" vs. "drop from hand" in the encoding
  helps the network distinguish these fundamentally different action types

**WALL GO RELEVANCE:** **High, structurally.** Wall Go's action space has
a similar compound structure to Shogi with drops:

| Shogi | Wall Go |
|-------|---------|
| Move a piece from A to B | Move a stone from A to B |
| Then optionally promote | Then place a wall on one edge |
| OR drop a captured piece | (Placement phase: place a stone) |

The parallel is strongest for the **action encoding design:**

- dlshogi's separation of "move" vs. "drop" in the encoding is analogous
  to Wall Go's separation of "placement" vs. "move+wall" actions (0-48 vs
  49-832 in the current encoding)
- The 7 drop planes (one per piece type) are structurally similar to Wall
  Go's 4 wall-side options
- Both games mask illegal actions and renormalize

The current Wall Go action encoding (flat 833-action space with explicit
stone index + destination + wall side) is already well-designed for this
structure. The Shogi research validates this approach and suggests that
a flat encoding with masking works well up to ~11,000 actions.

---

### 2.6 King safety and fortress evaluation

**Shogi castles and king safety:**

- Players spend multiple moves building defensive formations ("castles")
  around the king
- Common castles: Mino (3 generals protecting king), Yagura (4-piece
  fortress), Fortress (strongest defensive position in Double Static Rook)
- King safety evaluation considers:
  - Number of defending pieces around the king
  - Escape routes (open files the king can flee through)
  - Attackers' pieces threatening the castle
  - Whether the castle has been breached

**Trapped pieces and escape routes:**

- Attacking pieces can become trapped behind enemy lines when the opponent
  drops a pawn to cut off retreat
- The king needs escape routes -- a fortress that is too tight can be
  catastrophic if breached
- "Kings are more difficult to checkmate in the open, especially if the
  opponent does not have many ranging pieces"

**WALL GO RELEVANCE:** **High, conceptually.** Wall Go's corridor traps
and sealed regions are directly analogous to Shogi's fortress and trapped-
piece dynamics:

| Shogi | Wall Go |
|-------|---------|
| Castle protects king | Walls create enclosed territory |
| Trapped pieces behind enemy lines | Stones sealed in opponent territory |
| Escape routes for king | Corridors allowing stone movement |
| Fortress can be too tight | Over-walling restricts own movement |
| Pawn drop cuts off retreat | Wall placement blocks corridors |

The strategic tension is identical: **investment in defense (walls/castles)
trades off against mobility (escape routes/attack options)**. Shogi AI
evaluates this via:
- Counting defending pieces near king
- Checking escape route availability
- Assessing attacker strength vs. defender strength

For Wall Go, analogous evaluation features:
- Count walls owned by each player around each stone
- Count reachable cells per stone (escape routes / mobility)
- Assess whether a stone's enclosure is "friendly" (leading to territory
  gain) or "hostile" (trapped in opponent territory)

---

### 2.7 Sacrifice tactics

**Shogi sacrifice dynamics:**

- Sacrifices are more common in Shogi than Chess because captured pieces
  can be dropped back
- A sacrifice trades material for tempo, initiative, or positional
  advantage
- Example: sacrifice a promoted pawn (worth 2) to capture a gold general
  (worth 7), then drop the captured gold for a strong attack
- "Players are more likely to sacrifice pieces, even powerful ones, if the
  resulting capture can be dropped back into play"

**WALL GO RELEVANCE:** **Medium.** Wall Go has sacrifice dynamics but they
are different:

- "Sacrifice" in Wall Go means intentionally trapping your own stone to
  seal a larger territory
- Unlike Shogi, the sacrificed piece is not recovered -- it is permanently
  committed
- The strategic calculation is: "Is the territory I gain by sealing this
  region worth more than the stone I lose?"

Shogi AI handles sacrifices by deep search (alpha-beta with quiescence)
that evaluates the resulting position after the sacrifice chain. For Wall
Go, the network needs to learn that trapping a stone can be positive -- a
counter-intuitive pattern that may require many self-play games to discover.
The regret-guided search control technique (RESEARCH_FINDINGS.md Section 6)
is specifically designed to handle these unusual-but-important positions.

---

## 3. Cross-game comparison matrix

| Property | Wall Go | Othello | Shogi | Amazons | Quoridor |
|----------|---------|---------|-------|---------|----------|
| **Permanent board changes** | Yes -- walls are permanent, irreversible | No -- discs flip each turn; unstable until corner/edge | Partial -- promoted pieces stay promoted, but board otherwise resets | Yes -- arrows permanently block squares | Yes -- walls are permanent once placed |
| **Territory scoring** | Yes -- enclosed empty areas with only your stones | Yes -- disc count at game end (area scoring) | No -- checkmate objective, not territory | Yes -- player who cannot move loses (territory = reachable cells) | No -- race to opposite side |
| **Piece mobility constraints** | High -- walls block movement permanently; corridors, bottlenecks | Low -- moves determined by flipping rules, no movement blocking | Medium -- pieces have fixed movement patterns; drops add flexibility | High -- arrows permanently block queen movement | Medium -- walls block pawn paths; must maintain at least one path |
| **High branching factor** | Yes -- ~100-200 legal moves per position | Low-medium -- ~10 average legal moves | Medium-high -- ~80 average; up to 593 with drops | Very high -- ~2,176 initially, ~480 average | High -- ~132 initially (64 wall positions + movement) |
| **Board topology modification** | Yes -- each wall changes graph connectivity | No -- board topology is fixed 8x8 grid | No -- board connectivity never changes | Yes -- each arrow changes graph connectivity | Yes -- each wall changes graph connectivity |
| **Sacrifice tactics** | Yes -- trap own stone to seal larger territory | Yes -- sacrifice disc count for mobility/corners | Yes -- sacrifice pieces for tempo/positional advantage (recovered via drops) | Yes -- sacrifice mobility in one region to dominate another | Partial -- "waste" walls defensively to block opponent |
| **Position evaluation complexity** | Very high -- must evaluate territory enclosure, mobility, wall topology, corridor tactics simultaneously | Medium-high -- must evaluate stability, mobility, parity across 3 game phases | High -- must evaluate king safety, piece activity, drops, promotion potential | Very high -- must evaluate territory partition, mobility, region isolation | Medium -- pathfinding distance is the dominant evaluation signal |
| **Endgame solvability** | Medium -- few legal moves in late game; exact solving feasible | High -- perfect play from 24 empty squares; game fully solved | Low -- complex endgames; no exact solving in practice | Medium -- endgame decomposes into independent regions; each solvable | N/A -- game ends when pawn reaches goal |
| **Board size** | 7x7 | 8x8 (also 6x6, 10x10) | 9x9 | 10x10 | 9x9 |
| **Game length** | ~30-40 moves | ~60 moves (fixed) | ~100-150 moves | ~40-60 moves | ~20-40 moves |
| **Dual-purpose actions** | Yes -- wall helps territory but restricts own movement | Partial -- each disc placement both gains and risks territory | Partial -- captures give opponent drops | Yes -- arrow helps territory but limits own queen | Yes -- wall blocks opponent but may restrict own pawn |

**Games most similar to Wall Go, ranked:**

1. **Amazons** -- permanent barriers, territory scoring, combined
   move+placement, high branching, dual-purpose actions.
   Similarity: ~85%
2. **Quoridor** -- permanent walls, graph topology modification,
   combined movement+wall placement.
   Similarity: ~60%
3. **Othello** -- territory scoring, stability/permanence concepts,
   sacrifice tactics, phase-dependent evaluation.
   Similarity: ~40%
4. **Shogi** -- compound action space (drops), sacrifice tactics,
   high branching from drops, king safety analogues.
   Similarity: ~30%

---

## 4. Techniques applicable to Wall Go

### 4.1 Pattern-based evaluation from Othello

**What:** Pre-computed feature tables for common wall configurations.

**How it works in Othello:** Logistello evaluates positions by looking up
pattern values in pre-computed tables. Each pattern (e.g., "this edge has
discs at positions 1,3,5 and empty at 2,4,6,7,8") has a trained value.
The evaluation is the sum of all pattern values. Egaroucid takes this
further with per-pattern neural networks.

**Adaptation for Wall Go:**

Wall Go patterns would be indexed by local wall configurations. Examples:

- **Corner pattern (2x2)**: encode the wall state of 4 cells at a board
  corner plus stone occupancy. Index: 4^4 (wall states) x 3^4 (stone
  states) = 20,736 configurations per corner.
- **Edge pattern (1x3)**: encode wall state and stones along 3 consecutive
  edge cells. Captures edge territory and corridor formation.
- **Bottleneck pattern (1x3 interior)**: encode a 1x3 strip in the board
  interior, capturing corridor formations.

**Is this ACTUALLY relevant?** **Yes, but not as a replacement for the
neural network.** The practical application is to use pattern features as
additional input planes for the CNN, not as a standalone evaluation. The
CNN can then learn to weight these patterns without needing to discover
them through convolution. This is the approach Egaroucid validated:
pattern-level features, processed by small neural networks, summed for
evaluation.

**Practical implementation:** Add 2-3 input planes encoding local pattern
hashes or pre-computed pattern scores. Not high priority compared to
simpler domain features (reachability, mobility).

---

### 4.2 NNUE incremental evaluation from Shogi

**What:** Efficiently update neural network evaluation when only a few
inputs change, instead of full recomputation.

**How it works in Shogi:** NNUE maintains an accumulator (hidden layer 1
pre-activations) that is incrementally updated by subtracting/adding weight
contributions for changed features. This makes evaluation O(changed
features) instead of O(all features).

**Adaptation for Wall Go:**

Each Wall Go move changes:
- 2 cells in the stone planes (source cleared, destination set)
- 1 cell edge in one wall plane
- Territory planes may change (but this requires BFS recomputation)

An NNUE-style accumulator could update the first hidden layer in O(3)
operations per move instead of O(490) (full 10x7x7 input processing).

**Is this ACTUALLY relevant?** **Not yet.** NNUE's incremental update
benefits are significant only when evaluation is the bottleneck. In the
current Wall Go pipeline:
- The model is small (37 MB, 6 res blocks, 128 channels)
- Inference is <3ms even on CPU
- The bottleneck is MCTS tree traversal in Python, not neural evaluation
- NNUE would reduce a 3ms evaluation to ~0.3ms -- a 2.7ms saving per
  node, which matters only if running thousands of evaluations

**When it becomes relevant:** If the model is scaled up (e.g., 20 res
blocks, 256 channels for stronger play), or if MCTS simulation counts
increase to 500+, then inference becomes the bottleneck and NNUE-style
updates would be valuable. At that point, the most practical approach is:

1. Redesign input features as a sparse binary representation (like HalfKP)
2. Use a large first hidden layer (512-1024 neurons) connected to the
   sparse input via a weight matrix
3. Incrementally update the accumulator on each MCTS make/unmake move
4. Keep the subsequent layers small for fast inference

**Note:** Egaroucid's finding that NNUE underperformed pattern-based
evaluation for Othello is a cautionary point. NNUE excels when the
evaluation depends on long-range relationships between pieces and the
king (Chess, Shogi), but may underperform when local patterns dominate
(Othello). Wall Go likely falls in between -- local wall patterns matter,
but so do long-range stone connectivity and territory relationships.

---

### 4.3 Action space handling from Shogi drops

**What:** Techniques for handling the large action space created by
piece drops / wall placement.

**Shogi approach:** Encode drops as separate planes in the policy output.
7 droppable piece types x 81 squares = 567 additional outputs. Mask
illegal drops to zero and renormalize.

**Is this ACTUALLY relevant?** **Yes -- validates the current approach.**
Wall Go's 833-action space with masking is structurally similar to Shogi's
11,259-action space. The key insights:

1. **Flat encoding works fine** up to ~11,000 actions. Wall Go's 833 is
   well within the proven range.
2. **Masking is the standard approach** and works better than trying to
   generate only legal actions.
3. **Compound actions** (move + wall side in Wall Go; move + promotion in
   Shogi) can be encoded as a flat product without autoregressive
   decomposition. AlphaZero proved this works at scale.
4. **The phase separation** (placement actions 0-48 vs. movement actions
   49-832 in Wall Go) mirrors dlshogi's "move from board" vs. "drop from
   hand" distinction and is a sound design choice.

**Potential improvement:** dlshogi's relative move encoding (direction +
distance rather than absolute destination) could reduce the effective
action space. For Wall Go, encoding the destination as (direction, steps)
rather than absolute (y, x) would reduce per-stone moves from 49 to ~20
(5 directions x 0-2 steps + stay x 4 walls). Total action space:
4 stones x 20 relative moves x 4 walls = 320 + 49 placement = 369. This
is less than half the current 833 and would make the policy head denser.

However, this change is significant (requires rewriting action encoding,
MCTS, and retraining) and the current 833-action space is working. The
action space decomposition approach in RESEARCH_FINDINGS.md Section 3 is
a better investment for the same benefit.

---

### 4.4 Endgame solving from Othello

**What:** Switch from neural network evaluation to exact solving when
few legal moves remain.

**Othello approach:** Programs switch to exact alpha-beta solving at 20-24
empty squares, where the game tree is small enough to search exhaustively.
Edax's endgame solver handles positions up to 36 empty squares with
optimizations (move ordering by square type, quasi-parity, etc.).

**Is this ACTUALLY relevant?** **Yes, medium priority.** Wall Go endgame
positions have characteristics that make exact solving feasible:

- When most cells are assigned to territory, few legal moves remain
- Sealed regions are independent -- they can be excluded from search
- The game tree depth is bounded by the number of remaining moves

**Practical implementation:**

1. During MCTS evaluation, count legal moves at the current position
2. If legal_moves < 15 (tunable threshold), use minimax with the neural
   network as evaluation function instead of pure neural leaf evaluation
3. If legal_moves < 8, use exact minimax to terminal state
4. Sealed regions can be pre-computed and excluded from the search
   (their territory assignments are fixed)

**Expected impact:** Improved endgame play quality. The current pure-neural
evaluation may misjudge close endgame positions where exact counting
matters. This is especially important for positions decided by 1-2 cells
of territory.

**Implementation effort:** Medium. Requires:
- Legal move counting (already available in getValidMoves)
- Minimax search function (already implemented in WallGoPlayers.py)
- Integration point in MCTS leaf evaluation
- Threshold tuning (start with 10, adjust based on timing)

---

### 4.5 Curriculum learning approaches

**What:** Structure training so the agent learns from easier problems
before harder ones.

**Board game curriculum approaches:**

1. **End-game first**: Train initially on late-game positions (few moves to
   terminal), then progressively include earlier positions. The agent
   first learns how games end, then works backward.
2. **Self-play as natural curriculum**: AlphaZero's self-play inherently
   creates a curriculum -- the agent always faces opponents of its own
   level, creating a progressive difficulty ramp.
3. **Small-board bootstrapping**: ScalableAlphaZero trains on small boards
   then transfers to large boards. For Wall Go, this could mean training
   on 5x5 boards first.
4. **Teacher-student**: A stronger "teacher" model selects training
   positions for a weaker "student" model.

**Othello's end-game-first curriculum:**

Research showed that using only late-game data during early training epochs,
then expanding to include earlier game experiences, the "curriculum player
learns faster compared to the baseline player."

**Is this ACTUALLY relevant?** **Yes, for addressing specific training
problems:**

1. **End-game first** is directly applicable to Wall Go's value head
   problem. If the value head is flat, training first on positions with
   clear winners (late-game sealed territories) would bootstrap value
   learning. Once the network can evaluate near-terminal positions, it
   can learn to predict further back.

2. **Small-board bootstrapping** maps to the transfer learning approach
   in RESEARCH_FINDINGS.md Section 10. Training on 5x5 Wall Go for a
   few hours, then transferring to 7x7, could save days of 7x7 training.
   Requires replacing FC value head with global pooling.

3. **Self-play curriculum** is already in use (this is what AlphaZero
   does). The enhancement would be combining self-play with
   regret-guided starting positions (RESEARCH_FINDINGS.md Section 6).

**Recommended approach for Wall Go:**

- Phase 1: Train on 5x5 boards for 24 hours (fast iteration, many games)
- Phase 2: Transfer trunk weights to 7x7 network
- Phase 3: Fine-tune on 7x7 with self-play + regret-guided positions

This is a medium-effort enhancement that could significantly reduce total
training time if the 7x7 cold start is a bottleneck.

---

### 4.6 Value head training: policy vs value loss

**Research finding (Wang & Emmerich, 2019):**

Study tested four loss function combinations on AlphaZero-like self-play
for Connect Four and Othello:
1. Policy loss only
2. Value loss only
3. Policy + value loss (standard AlphaZero)
4. Policy x value loss

**Surprising result:** For the games studied, **value loss alone achieved
the highest tournament Elo**, outperforming the standard sum of policy +
value losses. The standard AlphaZero sum was consistently worse than other
objectives.

**Why this matters:**

- The value head drives the MCTS quality: MCTS uses value estimates to
  back up through the tree
- A highly accurate value function means MCTS finds good moves even with
  a random policy prior
- The policy head guides MCTS exploration but is less critical when the
  value head is accurate
- Training Elo (from self-play) is a misleading indicator -- tournament Elo
  (against external opponents) is the true measure

**Is this ACTUALLY relevant to Wall Go?** **Yes, directly.** If Wall Go's
value head is flat or inaccurate, the research suggests:

1. **Reduce policy loss weight** relative to value loss (opposite of the
   current recommendation in RESEARCH_FINDINGS.md Section 12 which
   suggests reducing value loss weight to 0.25). The appropriate balance
   depends on whether the bottleneck is value accuracy or policy accuracy.

2. **Diagnosis approach:** Run an experiment with three loss configurations:
   - Current (equal weights)
   - Value-heavy (value weight 1.0, policy weight 0.25)
   - Policy-heavy (policy weight 1.0, value weight 0.25)
   - Evaluate via tournament Elo against fixed opponents, not training loss

3. **The contradiction with Leela Zero's recommendation** (reduce value
   weight) is resolved by game complexity: for large games (Go, Chess),
   the policy head is more important because the branching factor is too
   high for value-only search to work. For smaller games (Connect Four,
   Othello, Wall Go 7x7), value accuracy may be more critical because
   MCTS can explore more deeply with limited simulations.

**Recommendation:** Run the three-configuration experiment early in
training. 20 iterations each, evaluate with pit.py against greedy/minimax.
This resolves the loss balance question empirically for Wall Go.

---

### 4.7 ScalableAlphaZero: GNN and board size transfer

**What:** Replace CNN with Graph Isomorphism Network (GIN), train on small
boards, transfer to large boards.

**Key result:** Trained 3 days on small Othello boards, defeated standard
AlphaZero trained 30 days on the large board. Order of magnitude reduction
in training compute.

**Architecture:** 3 GIN layers, layer normalization, ReLU, hidden dim 512.
Board treated as a graph where cells are nodes and adjacencies are edges.

**Is this ACTUALLY relevant?** **The GNN architecture itself is not
recommended** (Wall Go is fixed at 7x7, and GNNs are slower than CNNs for
small fixed grids). But two insights are highly relevant:

1. **The graph representation of the board** naturally encodes wall-modified
   adjacency. When a wall is placed, an edge is removed from the graph.
   This is a cleaner representation than encoding walls as features on a
   grid. Even without using a GNN, the conceptual model of "walls modify
   the board graph" should inform feature design.

2. **Small-to-large transfer** validates the curriculum approach (Section
   4.5). If Wall Go implemented a 5x5 variant, training on 5x5 first
   and transferring would save substantial compute.

---

### 4.8 Phase-dependent evaluation from Othello

**What:** Use different evaluation strategies for different game phases.

**Othello approach:**
- Logistello: 13 separate evaluation functions, one per disc count range
- Egaroucid: 60 separate evaluations, one per move number
- Neural approaches: single network but with phase features as input

**The core problem:** Strategic priorities change dramatically across
the game. In Othello, mobility matters in mid-game but disc count matters
in endgame. In Wall Go, placement phase strategy differs from early
movement differs from late game territory completion.

**Is this ACTUALLY relevant?** **Yes.** The existing phase indicator plane
(plane 9: all-ones during placement, all-zeros during movement) is a
coarse binary signal. The Othello research shows that finer phase
resolution improves evaluation significantly. For Wall Go:

- **Game progress plane** (turn number / max turns, continuous 0.0-1.0):
  gives the network a signal for how to weight different factors
- **Remaining moves plane** (total legal moves / max possible, continuous):
  encodes how "resolved" the board is
- **Wall density plane** (total walls placed / max possible): encodes
  board topology maturity

These are cheap to compute and could replace the binary phase indicator
with richer signals. Adding game progress was already recommended in
RESEARCH_FINDINGS.md Section 7 and the Othello research strongly
reinforces its importance.

---

### 4.9 Egaroucid's differential pattern updates

**What:** Incrementally update pattern indices when a move is made,
rather than recomputing all patterns from scratch.

**Egaroucid's approach:** Each cell participates in multiple patterns.
When a disc is placed or flipped, only the patterns containing that cell
are updated. The update is done by adding/subtracting `3^x` from the
pattern index (where `x` is the cell's position within the pattern),
changing the cell from empty to black/white or vice versa. This reduces
per-move evaluation cost from O(all_patterns x pattern_size) to
O(changed_cells x patterns_per_cell).

**Is this ACTUALLY relevant?** **Yes, if Wall Go ever moves to a
pattern-based evaluation** (either as a standalone classical engine or
as input features for the neural network). The differential update
principle is the same as NNUE's incremental accumulator update --
both exploit the fact that each move changes only a small fraction of
the board.

For the current CNN-based pipeline, the most practical application is
**pre-computing pattern features once per position** and storing them
in the tensor, rather than recomputing from scratch at each MCTS node.
The territory computation (BFS flood fill) is already the most expensive
part of board_to_tensor -- caching and incrementally updating territory
would improve MCTS throughput.

---

## 5. Consolidated recommendations

Based on the Othello and Shogi research, here are the specific
recommendations ranked by expected impact for Wall Go, considering what
is already documented in RESEARCH_FINDINGS.md:

### New recommendations (not in existing RESEARCH_FINDINGS.md)

**1. Endgame minimax integration (from Othello endgame solving)**
- Priority: Medium-high
- Effort: 1-2 days
- When MCTS encounters positions with <10 legal moves, use minimax
  with neural evaluation instead of pure leaf evaluation
- For <6 legal moves, use exact minimax to terminal
- Expected: improved endgame play, especially in close games

**2. Sealed territory input plane (from Othello stable discs)**
- Priority: Medium-high
- Effort: 4 hours
- Add a plane indicating cells in fully sealed regions (territory that
  cannot change regardless of future play)
- Analogous to Othello's stable disc count, which is a core evaluation
  feature
- Expected: faster value head learning for sealed-territory positions

**3. Loss weight experiment (from Othello/Shogi value research)**
- Priority: High
- Effort: 2-3 days (three parallel training runs of 20 iterations each)
- Test three configurations: equal weights, value-heavy, policy-heavy
- Evaluate via tournament Elo (pit.py), not training loss
- Resolves the question of optimal loss balance empirically
- Expected: 10-30% Elo improvement from correct balance

**4. Supervised pre-training for cold start (from dlshogi)**
- Priority: Medium
- Effort: 1-2 days
- Generate a dataset of ~50K positions with "reasonable" moves (from
  minimax at depth 4-6 or strong self-play)
- Pre-train only the policy head on this dataset
- Then switch to standard self-play training with pre-trained weights
- Expected: much faster cold-start (first 10-20 iterations)

**5. Game progress and wall density input features (from Othello phases)**
- Priority: Medium
- Effort: 2 hours
- Add continuous game progress plane and wall density plane
- Replaces/supplements the binary phase indicator
- Expected: improved phase-dependent evaluation

### Reinforced existing recommendations

The Othello and Shogi research **strongly reinforces** these items from
RESEARCH_FINDINGS.md:

- **Ownership auxiliary head (Section 1)** -- Othello's stable disc and
  territory concepts confirm that per-cell ownership prediction is the
  highest-impact auxiliary target for territory games
- **Domain-specific input features (Section 7)** -- Othello's pattern-based
  evaluation tradition and Shogi's 362-channel input encoding both show
  that richer input features dramatically improve learning efficiency
- **Gumbel AlphaZero (Section 5)** -- Shogi's 11,259-action space handled
  by masking validates the flat-policy approach, but Gumbel MCTS would
  focus simulations on promising actions more efficiently
- **Score prediction head (Section 8)** -- Othello's phase-dependent
  evaluation and the value head research both point to multi-target
  value prediction as a significant improvement

---

## 6. Sources

### Othello / Reversi

- [AlphaZero-General Othello implementations](https://github.com/suragnair/alpha-zero-general)
- [Learning to Play Othello with Deep Neural Networks (arXiv:1711.06583)](https://arxiv.org/abs/1711.06583)
- [Logistello's Homepage](https://skatgame.net/mburo/log.html)
- [An Evaluation Function for Othello Based on Statistics (Buro)](https://www.semanticscholar.org/paper/An-Evaluation-Function-for-Othello-Based-on-Buro/29b738277881e9c583eaf9248204d3c8b7965763)
- [Experiments with Multi-ProbCut (Buro)](https://www.semanticscholar.org/paper/Experiments-with-Multi-ProbCut-and-a-New-Evaluation-Buro/ae49d8346f0baa7e5dd36831488112d15196073c)
- [The Evolution of Strong Othello Programs (Buro)](https://www.researchgate.net/publication/2496903_The_Evolution_Of_Strong_Othello_Programs)
- [Edax Reversi (GitHub)](https://github.com/abulmo/edax-reversi)
- [Egaroucid Othello AI](https://www.egaroucid.nyanyan.dev/en/)
- [Egaroucid Technical Explanation](https://www.egaroucid.nyanyan.dev/en/technology/explanation/)
- [Othello is Solved (Takizawa, arXiv:2310.19387)](https://arxiv.org/abs/2310.19387)
- [Othello - Chessprogramming Wiki](https://www.chessprogramming.org/Othello)
- [Computer Othello - Wikipedia](https://en.wikipedia.org/wiki/Computer_Othello)
- [Othello Strategy - British Othello (stable discs)](https://www.britishothello.org/how-to-play)
- [Othello-GPT Emergent World Representation (Nanda)](https://www.neelnanda.io/mechanistic-interpretability/othello)
- [MetaOthello: Multiple World Models in Transformers](https://arxiv.org/html/2602.23164)
- [AlphaZero for 10x10 Othello](https://github.com/Es1chUbJyan9/Othello_LTBeL)
- [Policy or Value? Loss Function and Playing Strength (Wang & Emmerich)](https://liacs.leidenuniv.nl/~plaata1/papers/CoG2019.pdf)
- [Reinforcement Learning in the Game of Othello](https://www.researchgate.net/publication/236645828_Reinforcement_Learning_in_the_Game_of_Othello_Learning_Against_a_Fixed_Opponent_and_Learning_from_Self-Play)
- [Heuristic/Evaluation Function for Reversi/Othello](https://kartikkukreja.wordpress.com/2013/03/30/heuristic-function-for-reversiothello/)

### Shogi

- [Mastering Chess and Shogi by Self-Play (AlphaZero, arXiv:1712.01815)](https://arxiv.org/abs/1712.01815)
- [DeepLearningShogi (GitHub)](https://github.com/TadaoYamaoka/DeepLearningShogi)
- [dlshogi DeepWiki](https://deepwiki.com/TadaoYamaoka/DeepLearningShogi)
- [dlshogi Training Pipeline (python-dlshogi-pytorch)](https://deepwiki.com/otobear/python-dlshogi-pytorch/4-training-pipeline)
- [NNUE - Chessprogramming Wiki](https://www.chessprogramming.org/NNUE)
- [NNUE in Stockfish (DeepWiki)](https://deepwiki.com/official-stockfish/Stockfish/5.1-nnue-neural-network-evaluation)
- [NNUE GitHub (Yu Nasu)](https://github.com/ynasu87/nnue)
- [YaneuraOu - Chessprogramming Wiki](https://www.chessprogramming.org/YaneuraOu)
- [Shogi - Chessprogramming Wiki](https://www.chessprogramming.org/Shogi)
- [Shogi Strategy - Wikipedia](https://en.wikipedia.org/wiki/Shogi_strategy)
- [Shogi Tactics - Wikipedia](https://en.wikipedia.org/wiki/Shogi_tactics)
- [Shogi Castle Database](https://www.shogi.cloud/en/castles-database/)

### Cross-game / General

- [Train on Small, Play the Large: ScalableAlphaZero (arXiv:2107.08387)](https://arxiv.org/abs/2107.08387)
- [Game of Amazons - Chessprogramming Wiki](https://www.chessprogramming.org/Amazons)
- [Evaluation Function for the Game of Amazons](https://www.researchgate.net/publication/223117177_An_evaluation_function_for_the_game_of_amazons)
- [Efficient Optimization of MCTS for Amazons](https://www.mdpi.com/1999-4893/17/8/334)
- [AlphaQuoridor Implementation](https://dev.to/doraking/theory-and-implementation-of-alphaquoridor-mne)
- [Quoridor MCTS (GitHub)](https://github.com/gorisanson/quoridor-ai)
- [Quoridor RL (GitHub)](https://github.com/lwintjen/Quoridor)
- [AlphaZero Neural Scaling and Zipf's Law](https://arxiv.org/html/2412.11979v1)
- [Curriculum Learning for RL Domains](https://jmlr.org/papers/volume21/20-212/20-212.pdf)
- [AlphaZero - Wikipedia](https://en.wikipedia.org/wiki/AlphaZero)
- [MuZero (Nature)](https://www.nature.com/articles/s41586-020-03051-4)
