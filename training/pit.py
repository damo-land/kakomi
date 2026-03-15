"""
Pit trained model against baseline players.

Usage:
    python pit.py                                      # vs Random
    python pit.py --opponent greedy                     # vs Greedy
    python pit.py --opponent minimax                    # vs Minimax
    python pit.py --checkpoint checkpoints/best.pth.tar # specific checkpoint
"""

import argparse
import logging
from types import SimpleNamespace

import numpy as np
from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS
from wallgo.WallGoGame import WallGoGame
from wallgo.WallGoPlayers import RandomPlayer, GreedyPlayer, MinimaxPlayer
from wallgo.pytorch.NNet import NNet

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(name)s %(levelname)s: %(message)s'
)
log = logging.getLogger(__name__)


def main():
    parser = argparse.ArgumentParser(description='Pit Wall Go models')
    parser.add_argument('--opponent', type=str, default='random',
                        choices=['random', 'greedy', 'minimax'])
    parser.add_argument('--checkpoint', type=str, default='checkpoints/best.pth.tar')
    parser.add_argument('--num-games', type=int, default=40)
    parser.add_argument('--num-mcts-sims', type=int, default=50)
    parser.add_argument('--verbose', action='store_true')
    cli_args = parser.parse_args()

    args = SimpleNamespace(
        numMCTSSims=cli_args.num_mcts_sims,
        cpuct=1.5,
        num_channels=128,
        num_res_blocks=6,
        lr=0.001,
        dropout=0.3,
        epochs=10,
        batch_size=64,
    )

    game = WallGoGame(n=7)

    # Load trained model
    folder = '/'.join(cli_args.checkpoint.split('/')[:-1]) or '.'
    filename = cli_args.checkpoint.split('/')[-1]

    nnet = NNet(game, args)
    nnet.load_checkpoint(folder, filename)
    mcts = MCTS(game, nnet, args)

    def nn_player(board):
        return np.argmax(mcts.getActionProb(board, temp=0))

    # Set up opponent
    if cli_args.opponent == 'random':
        opponent = RandomPlayer(game)
        opp_name = 'Random'
    elif cli_args.opponent == 'greedy':
        opponent = GreedyPlayer(game)
        opp_name = 'Greedy'
    else:
        opponent = MinimaxPlayer(game, depth=2)
        opp_name = 'Minimax'

    arena = Arena(nn_player, opponent.play, game)

    log.info(f'Pitting AlphaZero vs {opp_name} ({cli_args.num_games} games)')
    wins, losses, draws = arena.playGames(cli_args.num_games, verbose=cli_args.verbose)

    log.info(f'Results: AlphaZero {wins} - {losses} {opp_name} ({draws} draws)')
    log.info(f'Win rate: {wins / max(1, wins + losses + draws) * 100:.1f}%')


if __name__ == '__main__':
    main()
