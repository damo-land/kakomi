"""
Tournament for Run 2 checkpoints.
Tests run 2 checkpoints against baseline (= run 1's best).
Also does round-robin among top candidates for reliable ranking.

Run 2 had a catastrophic spike at iter 154 (loss_pi 1.40 -> 3.88).
Pre-crash best was ~iter 130-138. Post-crash recovery settled at ~1.56.
"""
import sys
import numpy as np
from types import SimpleNamespace
from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS
from wallgo.WallGoGame import WallGoGame
from wallgo.pytorch.NNet import NNet

CHECKPOINT_DIR = 'checkpoints'
GAMES = 20
WIN_THRESHOLD = 0.55
MCTS_SIMS = 50

# Key checkpoints: early, pre-crash peak, post-crash recovery
CANDIDATES = [
    # ('label', 'filename')
    ('baseline', 'baseline.pth.tar'),       # run 1's best
    ('iter_10', 'checkpoint_10.pth.tar'),
    ('iter_25', 'checkpoint_25.pth.tar'),
    ('iter_50', 'checkpoint_50.pth.tar'),
    ('iter_75', 'checkpoint_75.pth.tar'),
    ('iter_100', 'checkpoint_100.pth.tar'),
    ('iter_115', 'checkpoint_115.pth.tar'),
    ('iter_125', 'checkpoint_125.pth.tar'),
    ('iter_130', 'checkpoint_130.pth.tar'),
    ('iter_135', 'checkpoint_135.pth.tar'),
    ('iter_138', 'checkpoint_138.pth.tar'),
    ('iter_140', 'checkpoint_140.pth.tar'),
    ('iter_145', 'checkpoint_145.pth.tar'),
    ('iter_150', 'checkpoint_150.pth.tar'),
    ('iter_153', 'checkpoint_153.pth.tar'),  # last before crash
    ('iter_160', 'checkpoint_160.pth.tar'),  # post-crash recovery
    ('iter_170', 'checkpoint_170.pth.tar'),
    ('iter_175', 'checkpoint_175.pth.tar'),
    ('iter_180', 'checkpoint_180.pth.tar'),
    ('iter_190', 'checkpoint_190.pth.tar'),
    ('iter_200', 'checkpoint_200.pth.tar'),
    ('best', 'best.pth.tar'),               # run 2's final best
]

args = SimpleNamespace(
    numMCTSSims=MCTS_SIMS, cpuct=1.5,
    num_channels=128, num_res_blocks=10,
    lr=0.001, dropout=0.3, epochs=10, batch_size=64, weight_decay=1e-4,
    gumbel_scale=0.0, gumbel_top_k=16, maxvisit_init=50.0, value_scale=0.1,
)

game = WallGoGame(n=7)


def load(filename):
    nnet = NNet(game, args)
    nnet.load_checkpoint(CHECKPOINT_DIR, filename)
    mcts = MCTS(game, nnet, args)
    return lambda b: np.argmax(mcts.getActionProb(b, temp=0))


def pit(fn_a, fn_b, n=GAMES):
    arena = Arena(fn_a, fn_b, game)
    w, l, d = arena.playGames(n, verbose=False)
    total = w + l + d
    return w, l, d, w / total if total else 0


print("=" * 60)
print("PHASE 1: GAUNTLET (sequential elimination)")
print("=" * 60)

champion_label, champion_file = CANDIDATES[0]
try:
    champion_fn = load(champion_file)
except Exception as e:
    print(f"Failed to load starting champion {champion_file}: {e}")
    sys.exit(1)

print(f"Starting champion: {champion_label} ({champion_file})")
print()

gauntlet_results = []
for label, filename in CANDIDATES[1:]:
    try:
        cand_fn = load(filename)
    except Exception as e:
        print(f"  {label}: SKIP ({e})")
        continue

    w, l, d, wr = pit(cand_fn, champion_fn)
    is_new = wr > WIN_THRESHOLD
    status = "NEW CHAMPION" if is_new else "      ------"
    print(f"{label:>12} vs {champion_label:>12}: {w}-{l}-{d}  win={wr:.0%}  {status}")
    sys.stdout.flush()

    gauntlet_results.append((label, filename, champion_label, w, l, d, wr, is_new))

    if is_new:
        champion_label = label
        champion_file = filename
        champion_fn = cand_fn

print()
print(f"GAUNTLET WINNER: {champion_label} ({champion_file})")
print()

# Collect top candidates for round-robin: gauntlet champion + any that were champions
top_labels = set()
top_labels.add(('baseline', 'baseline.pth.tar'))
top_labels.add((champion_label, champion_file))
for label, filename, _, _, _, _, wr, is_new in gauntlet_results:
    if is_new:
        top_labels.add((label, filename))
    # Also include pre-crash peak region regardless
    if label in ('iter_130', 'iter_135', 'iter_138', 'iter_145', 'iter_150', 'iter_153'):
        top_labels.add((label, filename))
# Add post-crash top
for label in ('iter_175', 'iter_180', 'iter_190', 'iter_200', 'best'):
    for l2, f2 in CANDIDATES:
        if l2 == label:
            top_labels.add((l2, f2))

top_list = sorted(top_labels)

print("=" * 60)
print(f"PHASE 2: ROUND-ROBIN among {len(top_list)} candidates")
print("=" * 60)

# Load all
players = {}
for label, filename in top_list:
    try:
        players[label] = (filename, load(filename))
    except Exception as e:
        print(f"  {label}: SKIP ({e})")

labels = sorted(players.keys())
wins_table = {a: {b: None for b in labels} for a in labels}
total_wins = {label: 0 for label in labels}
total_games = {label: 0 for label in labels}

for i, a in enumerate(labels):
    for j, b in enumerate(labels):
        if i >= j:
            continue
        fn_a = players[a][1]
        fn_b = players[b][1]
        w, l, d, wr = pit(fn_a, fn_b, n=GAMES)
        wins_table[a][b] = (w, l, d)
        wins_table[b][a] = (l, w, d)
        total_wins[a] += w
        total_wins[b] += l
        total_games[a] += w + l + d
        total_games[b] += w + l + d
        print(f"{a:>12} vs {b:>12}: {w}-{l}-{d}  ({wr:.0%})")
        sys.stdout.flush()

print()
print("=" * 60)
print("FINAL RANKINGS (by win rate)")
print("=" * 60)

rankings = []
for label in labels:
    if total_games[label] > 0:
        wr = total_wins[label] / total_games[label]
    else:
        wr = 0
    rankings.append((wr, total_wins[label], total_games[label], label, players[label][0]))

rankings.sort(reverse=True)

for rank, (wr, w, g, label, filename) in enumerate(rankings, 1):
    print(f"  {rank}. {label:>12}: {w}/{g} wins ({wr:.1%})  [{filename}]")

print()
best_label = rankings[0][3]
best_file = rankings[0][4]
best_wr = rankings[0][0]
print(f"STRONGEST: {best_label} ({best_file}) at {best_wr:.1%} win rate")

# Check if baseline is beaten
baseline_rank = next(i for i, (_, _, _, l, _) in enumerate(rankings, 1) if l == 'baseline')
print(f"Baseline (run 1 best) ranked: #{baseline_rank}/{len(rankings)}")

if baseline_rank == 1:
    print("VERDICT: Run 2 did NOT improve over run 1. No benefit from continuing.")
else:
    improvement = rankings[0][0] - next(wr for wr, _, _, l, _ in rankings if l == 'baseline')
    print(f"VERDICT: Run 2 improved by {improvement:+.1%} win rate over run 1 best.")
