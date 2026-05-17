# External Research: Computational Architectures for Wall Go

Source: External research document shared by user, May 2026.
Reviewed and cross-referenced with our existing findings.

---

## Key insights NOT already in our research

### 1. Unified Coordinate Encoding (15x15 "corner-edge-tile" trick)

The most novel architectural suggestion. Instead of representing walls as
separate planes on a 7x7 grid, expand to a 15x15 tensor where:

- (odd, odd) = tiles/squares (49 cells)
- (even, odd) = horizontal edges (wall locations)
- (odd, even) = vertical edges (wall locations)
- (even, even) = corners/vertices (structural junctions)

Element type determined by: `type = (x % 2, y % 2)`

**Why this matters:** Our current encoding uses separate planes for wallTop
and wallLeft on a 7x7 grid. The 15x15 encoding places walls IN the spatial
grid alongside tiles, preserving the physical relationship between a piece
and its adjacent walls. This is ideal for CNNs because convolution kernels
naturally see the wall next to a tile rather than having to cross-reference
separate planes.

**Trade-off:** 15x15 = 225 cells vs 7x7 = 49 cells. ~4.6x more spatial
computation per convolutional layer. With a small 6-block ResNet this is
manageable. The question is whether the spatial benefit outweighs the
computational cost.

**Assessment:** Worth experimenting with. Could replace our 10-plane 7x7
encoding with a denser ~5-plane 15x15 encoding. The CNN would need fewer
planes since wall positions are spatially embedded rather than encoded as
separate channels.

**Source:** Red Blob Games grid edges article, also used in Quoridor AI
implementations.

### 2. Hierarchical Action Space (confirmed as recommended)

The document confirms the "pawn selection → destination → wall" decomposition
we identified in RESEARCH_FINDINGS.md Section 3. Their specific breakdown:

| Phase | Options | Discretization |
|-------|---------|---------------|
| Pawn selection | 1-4 pieces | Discrete (0-3) |
| Movement | 0-2 steps | 13 possible destinations |
| Wall placement | 4 edges | 4 discrete indices (N,S,E,W) |
| Wall break | once/game (3-4P) | Binary flag |

The "13 possible destinations" number is interesting — this accounts for
the L-shaped 2-step moves. Our current encoding has 49 possible destinations
per stone (any cell on the board), masked to legal ones. The 13-destination
encoding is more compact and explicitly models the movement geometry.

### 3. First-Player Advantage quantified

Monte Carlo simulation of 10,000 games:
- P1 win rate: 55.4%
- P2 win rate: 44.6%
- Average score margin: 1.5 tiles
- Recommended Komi: +1.5 tiles for P2

**Our status:** We use a placement-based compensation (last placer's opponent
moves first) but no Komi. Adding Komi=1.5 to training could produce a more
balanced agent. Worth implementing.

### 4. MuZero for "learned dynamics"

The document suggests MuZero for learning bottleneck/enclosure patterns
without explicit rule programming. MuZero encodes the board into a hidden
state and uses a learned dynamics model to simulate future states.

**Assessment:** Interesting but not practical for our setup. MuZero is
significantly more complex than AlphaZero and requires learning the game
rules implicitly. Since we have perfect game rules, AlphaZero is more
efficient. MuZero's advantage is for environments with unknown dynamics
(e.g., Atari), which doesn't apply here.

### 5. Curriculum learning (3x3 → 5x5 → 7x7)

Confirmed as a viable strategy. Train basic movement and wall placement
mechanics on smaller boards, then transfer to 7x7. This aligns with the
ScalableAlphaZero paper (arXiv:2107.08387) in our existing research.

**Practical concern:** Our game's placement phase and territory rules may
behave differently on 3x3 (trivially solvable) and 5x5 (very limited
strategy space). The transfer benefit may be minimal if the strategic
patterns don't scale.

### 6. Reward shaping considerations

The document warns about excessive reward shaping leading to "short-sighted"
behavior — agents prioritizing small safe enclosures over expansive
high-risk strategies.

**Direct relevance:** This exactly describes a failure mode we should watch
for. If we add territory-based intermediate rewards (which the ownership
auxiliary head implicitly provides), the agent might learn to grab small
territories early rather than playing for large end-game territories.

**Mitigation:** KataGo's approach of predicting final ownership (not current
ownership) avoids this — the auxiliary target is the END state, not the
intermediate state. Our ownership head should predict territory at game end,
not territory right now.

### 7. "Territory inertia" concept

The document mentions "territory inertia" as a future research direction —
understanding how territory claims resist or facilitate change over time.
This connects to:
- Our "sealed territory" concept from Othello research
- The value function's need to distinguish provisional vs. permanent territory
- Corridor dynamics where a single wall can flip large territory assignments

### 8. Non-Markovian Wall Break resource

For 3-4 player games, the Wall Break token creates temporal dependency.
The state representation must include whether the break has been used.
Our current encoding includes this as a phase indicator but doesn't
explicitly represent wall break availability.

**Note:** Currently only training for 2-player. If extending to 3-4 player,
this needs explicit representation.

---

## Cross-reference with our existing research

| External finding | Our existing coverage | Gap? |
|---|---|---|
| 15x15 unified encoding | Not covered | **NEW — worth testing** |
| AlphaZero/MCTS approach | Covered extensively | No gap |
| Hierarchical action space | Covered in RESEARCH_FINDINGS Section 3 | Aligned |
| Legal action masking | Already implemented | No gap |
| Flood-fill territory | Already implemented | No gap |
| Reward shaping risks | Partially covered via ownership head | Good warning |
| First-player advantage | Not quantified in our research | **NEW — add Komi** |
| MuZero | Not covered | Low priority |
| Curriculum learning | Covered in RESEARCH_FINDINGS Section 10 | Aligned |
| Reach/liberty heuristics | Covered in domain features (Section 7) | Aligned |
| Multi-agent dynamics | Not covered (2-player focus) | Future work |

---

## Updated recommendations

### Add to Tier 1 (quick wins):
- **Komi handicap in training** — add +1.5 score for P2 during self-play
  to produce balanced play. Trivial implementation (1 line in game logic).

### Add to Tier 2 (significant effort, high potential):
- **15x15 unified coordinate encoding** — experiment with replacing 7x7
  multi-plane encoding. Could dramatically improve the CNN's ability to
  reason about wall-tile spatial relationships. Requires network architecture
  change and tensor encoding rewrite.

### Reinforce existing priorities:
- Ownership auxiliary head should predict FINAL ownership, not current
  (avoids reward shaping short-sightedness)
- Hierarchical action space (stone → destination → wall) confirmed as
  worth implementing for the compound action problem

---

## Sources (from external document)

- pergamos.lib.uoa.gr — MuZero implementation on Quoridor
- github.com/dorakingx/AlphaQuoridor — AlphaZero for Quoridor
- medium.com — Devil's Plan Wall Go analysis (Yoshiki O)
- reddit.com/r/wallgo — Community strategy discussions
- reddit.com/r/abstractgames — First-player advantage Monte Carlo study
- gameaipro.com — AI knowledge representation in games
- redblobgames.com — Grid edges representation (source for 15x15 trick)
- ieee-cog.org — Action spaces in deep RL (IEEE CoG 2025)
- stackoverflow.com — Territory calculation logic discussion
- labri.fr — Mastering Quoridor thesis
- ai.stackexchange.com — RL for large state/action spaces
- ai.rug.nl — Hierarchical RL for dynamic games
