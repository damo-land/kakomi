"""
Absolute-strength evaluation ladder.

Pits a checkpoint against fixed anchor opponents (random, greedy depth-1,
minimax depth-2) under the APP rules (komi 0, largest-region tiebreak) and
reports win rates + Elo differences. Unlike the lookback Elo in Coach, these
anchors never move — a plateau against them is a real plateau.

Usage:
    PYTHONPATH=native/build .venv/bin/python eval_ladder.py \
        --checkpoint checkpoints/best.pth.tar \
        --num-channels 160 --num-res-blocks 12 --factored-policy \
        --games 40 --num-mcts-sims 400
"""

import argparse
import math
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS
from wallgo.WallGoGame import WallGoGame
from wallgo.WallGoPlayers import RandomPlayer, GreedyPlayer, MinimaxPlayer
from wallgo.pytorch.NNet import NNet


def elo_diff(wins: int, losses: int) -> float:
    return 400.0 * math.log10((wins + 0.5) / (losses + 0.5))


def run_anchor(game, nnet, args, anchor_name, anchor, games):
    """Play `games` vs one anchor, half as P1, half as P2. Fresh MCTS per game."""
    net_wins = anchor_wins = draws = 0

    for g in range(games):
        mcts = MCTS(game, nnet, args, rng=np.random.default_rng(g))
        net_play = lambda b: int(np.argmax(mcts.getActionProb(b, temp=0)))
        anchor_play = anchor.play

        net_first = g < games // 2
        if net_first:
            arena = Arena(net_play, anchor_play, game)
            r = arena.playGame()
        else:
            arena = Arena(anchor_play, net_play, game)
            r = -arena.playGame()

        if r == 1:
            net_wins += 1
        elif r == -1:
            anchor_wins += 1
        else:
            draws += 1

    pct = 100.0 * (net_wins + 0.5 * draws) / games
    elo = elo_diff(net_wins, anchor_wins)
    print(f'{anchor_name:12s} net {net_wins:3d} - {anchor_wins:3d} - {draws:2d}  '
          f'({pct:5.1f}%)  Elo {elo:+7.0f}')
    return {'anchor': anchor_name, 'wins': net_wins, 'losses': anchor_wins,
            'draws': draws, 'elo': elo}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--checkpoint', type=str, default='checkpoints/best.pth.tar')
    ap.add_argument('--games', type=int, default=40, help='Games per anchor')
    ap.add_argument('--num-mcts-sims', type=int, default=400)
    ap.add_argument('--num-channels', type=int, default=128)
    ap.add_argument('--num-res-blocks', type=int, default=10)
    ap.add_argument('--factored-policy', action='store_true')
    ap.add_argument('--anchors', type=str, default='random,greedy,minimax2',
                    help='Comma-separated subset of: random,greedy,minimax2')
    cli = ap.parse_args()

    args = SimpleNamespace(
        numMCTSSims=cli.num_mcts_sims,
        cpuct=1.5,
        lr=0.0005, dropout=0.3, epochs=2, batch_size=256,
        num_channels=cli.num_channels,
        num_res_blocks=cli.num_res_blocks,
        factored_policy=cli.factored_policy,
        # Gumbel params — slight noise for game diversity at temp=0
        gumbel_top_k=16, gumbel_scale=0.5,
        maxvisit_init=50.0, value_scale=0.1,
    )

    game = WallGoGame(n=7)
    nnet = NNet(game, args)
    ckpt = Path(cli.checkpoint)
    nnet.load_checkpoint(str(ckpt.parent), ckpt.name)
    print(f'Ladder: {ckpt.name} @ {cli.num_mcts_sims} sims, '
          f'{cli.games} games/anchor (app rules, komi 0)\n')

    anchors = {
        'random': RandomPlayer(game),
        'greedy': GreedyPlayer(game),
        'minimax2': MinimaxPlayer(game, depth=2),
    }

    results = []
    for name in cli.anchors.split(','):
        name = name.strip()
        if name not in anchors:
            print(f'unknown anchor: {name}', file=sys.stderr)
            continue
        results.append(run_anchor(game, nnet, args, name, anchors[name], cli.games))

    print('\nSummary:')
    for r in results:
        print(f"  {r['anchor']:12s} {r['elo']:+7.0f} Elo")


if __name__ == '__main__':
    main()
