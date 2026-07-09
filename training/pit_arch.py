"""
Pit two checkpoints with (possibly) different architectures.

Both models play under the current engine rules (komi 0, app parity).
Fresh MCTS per game; colors alternate; gumbel_scale 0.5 for game diversity.

Usage:
    PYTHONPATH=native/build python3 pit_arch.py \
        --a checkpoints_v4/checkpoint_100.pth.tar --a-channels 64 --a-blocks 8 \
        --b checkpoints/checkpoint_1042.pth.tar  --b-channels 128 --b-blocks 10 \
        --games 60 --num-mcts-sims 100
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
from wallgo.pytorch.NNet import NNet


def load_net(game, ckpt_path, channels, blocks, sims):
    args = SimpleNamespace(
        numMCTSSims=sims, cpuct=1.5,
        lr=0.0005, dropout=0.3, epochs=2, batch_size=256,
        num_channels=channels, num_res_blocks=blocks, factored_policy=True,
        gumbel_top_k=16, gumbel_scale=0.5,
        maxvisit_init=50.0, value_scale=0.1,
    )
    nnet = NNet(game, args)
    p = Path(ckpt_path)
    nnet.load_checkpoint(str(p.parent), p.name)
    return nnet, args


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--a', required=True, help='checkpoint A')
    ap.add_argument('--a-channels', type=int, default=64)
    ap.add_argument('--a-blocks', type=int, default=8)
    ap.add_argument('--b', required=True, help='checkpoint B')
    ap.add_argument('--b-channels', type=int, default=128)
    ap.add_argument('--b-blocks', type=int, default=10)
    ap.add_argument('--games', type=int, default=60)
    ap.add_argument('--num-mcts-sims', type=int, default=100)
    cli = ap.parse_args()

    game = WallGoGame(n=7)
    net_a, args_a = load_net(game, cli.a, cli.a_channels, cli.a_blocks, cli.num_mcts_sims)
    net_b, args_b = load_net(game, cli.b, cli.b_channels, cli.b_blocks, cli.num_mcts_sims)

    a_wins = b_wins = draws = 0
    for g in range(cli.games):
        mcts_a = MCTS(game, net_a, args_a, rng=np.random.default_rng(g * 2))
        mcts_b = MCTS(game, net_b, args_b, rng=np.random.default_rng(g * 2 + 1))
        play_a = lambda board: int(np.argmax(mcts_a.getActionProb(board, temp=0)))
        play_b = lambda board: int(np.argmax(mcts_b.getActionProb(board, temp=0)))

        if g < cli.games // 2:
            r = Arena(play_a, play_b, game).playGame()
        else:
            r = -Arena(play_b, play_a, game).playGame()

        if r == 1:
            a_wins += 1
        elif r == -1:
            b_wins += 1
        else:
            draws += 1
        if (g + 1) % 10 == 0:
            print(f'{g+1}/{cli.games}: A {a_wins} - B {b_wins} - D {draws}', flush=True)

    pct = 100.0 * (a_wins + 0.5 * draws) / cli.games
    elo = 400.0 * math.log10((a_wins + 0.5) / (b_wins + 0.5))
    print(f'\nFINAL {Path(cli.a).name} vs {Path(cli.b).name} @ {cli.num_mcts_sims} sims:')
    print(f'A {a_wins} - B {b_wins} - D {draws}  ({pct:.1f}%)  Elo {elo:+.0f}')


if __name__ == '__main__':
    main()
