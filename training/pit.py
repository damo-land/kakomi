"""
Pit trained model against baseline players.

Usage:
    python pit.py                                      # vs Random
    python pit.py --opponent greedy                     # vs Greedy
    python pit.py --opponent minimax                    # vs Minimax
    python pit.py --opponent onnx                       # vs baseline ONNX model
    python pit.py --opponent onnx --onnx-file wallgo_7x7.onnx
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


class OnnxPlayer:
    """Player that uses an ONNX model for inference with MCTS."""

    def __init__(self, game, onnx_path, args):
        import onnxruntime as ort
        self.game = game
        self.session = ort.InferenceSession(onnx_path)
        self.args = args

    def predict(self, board):
        """Run ONNX inference, returning (policy, value) like NNet.predict."""
        from wallgo.WallGoGame import board_to_tensor
        tensor = board_to_tensor(board, 1)  # player=1 for canonical form
        tensor = tensor.reshape(1, *tensor.shape).astype(np.float32)
        results = self.session.run(None, {'board': tensor})
        log_policy = results[0][0]
        value = results[1][0][0]

        # Convert log_softmax to probabilities (same as NNet.predict)
        policy = np.exp(log_policy - np.max(log_policy))
        policy /= policy.sum()

        return policy, float(value)


class OnnxMCTS:
    """MCTS using ONNX model for evaluation."""

    def __init__(self, game, onnx_player, args):
        self.game = game
        self.onnx_player = onnx_player
        self.args = args
        self.Qsa = {}
        self.Nsa = {}
        self.Ns = {}
        self.Ps = {}
        self.Es = {}
        self.Vs = {}

    def getActionProb(self, canonicalBoard, temp=1):
        for _ in range(self.args.numMCTSSims):
            self.search(canonicalBoard)

        s = self.game.stringRepresentation(canonicalBoard)
        counts = [
            self.Nsa.get((s, a), 0)
            for a in range(self.game.getActionSize())
        ]

        if temp == 0:
            bestAs = np.array(np.argwhere(counts == np.max(counts))).flatten()
            bestA = np.random.choice(bestAs)
            probs = [0] * len(counts)
            probs[bestA] = 1
            return probs

        counts_sum = float(sum(counts))
        if counts_sum == 0:
            # Uniform over valid
            valids = self.game.getValidMoves(canonicalBoard, 1)
            valids_sum = valids.sum()
            if valids_sum > 0:
                return (valids / valids_sum).tolist()
            return [1.0 / len(counts)] * len(counts)
        probs = [x / counts_sum for x in counts]
        return probs

    def search(self, canonicalBoard):
        s = self.game.stringRepresentation(canonicalBoard)

        if s not in self.Es:
            self.Es[s] = self.game.getGameEnded(canonicalBoard, 1)
        if self.Es[s] != 0:
            return -self.Es[s]

        if s not in self.Ps:
            self.Ps[s], v = self.onnx_player.predict(canonicalBoard)
            valids = self.game.getValidMoves(canonicalBoard, 1)
            self.Ps[s] = self.Ps[s] * valids
            sum_ps = np.sum(self.Ps[s])
            if sum_ps > 0:
                self.Ps[s] /= sum_ps
            else:
                self.Ps[s] = valids / np.sum(valids)
            self.Vs[s] = valids
            self.Ns[s] = 0
            return -v

        valids = self.Vs[s]
        cur_best = -float('inf')
        best_act = -1

        for a in range(self.game.getActionSize()):
            if valids[a]:
                if (s, a) in self.Qsa:
                    u = self.Qsa[(s, a)] + self.args.cpuct * self.Ps[s][a] * \
                        np.sqrt(self.Ns[s]) / (1 + self.Nsa[(s, a)])
                else:
                    u = self.args.cpuct * self.Ps[s][a] * np.sqrt(self.Ns[s] + 1e-8)
                if u > cur_best:
                    cur_best = u
                    best_act = a

        a = best_act
        next_s, next_player = self.game.getNextState(canonicalBoard, 1, a)
        next_s = self.game.getCanonicalForm(next_s, next_player)

        v = self.search(next_s)

        if (s, a) in self.Qsa:
            self.Qsa[(s, a)] = (self.Nsa[(s, a)] * self.Qsa[(s, a)] + v) / (self.Nsa[(s, a)] + 1)
            self.Nsa[(s, a)] += 1
        else:
            self.Qsa[(s, a)] = v
            self.Nsa[(s, a)] = 1

        self.Ns[s] += 1
        return -v


def main():
    parser = argparse.ArgumentParser(description='Pit Wall Go models')
    parser.add_argument('--opponent', type=str, default='random',
                        choices=['random', 'greedy', 'minimax', 'onnx'])
    parser.add_argument('--checkpoint', type=str, default='checkpoints/best.pth.tar')
    parser.add_argument('--onnx-file', type=str, default='wallgo_7x7.onnx')
    parser.add_argument('--num-games', type=int, default=40)
    parser.add_argument('--num-mcts-sims', type=int, default=50)
    parser.add_argument('--verbose', action='store_true')
    cli_args = parser.parse_args()

    args = SimpleNamespace(
        numMCTSSims=cli_args.num_mcts_sims,
        cpuct=1.5,
        num_channels=128,
        num_res_blocks=10,
        lr=0.001,
        dropout=0.3,
        epochs=10,
        batch_size=64,
        weight_decay=1e-4,
        # Gumbel: deterministic for evaluation
        gumbel_scale=0.0,
        gumbel_top_k=16,
        maxvisit_init=50.0,
        value_scale=0.1,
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
        opponent_fn = RandomPlayer(game).play
        opp_name = 'Random'
    elif cli_args.opponent == 'greedy':
        opponent_fn = GreedyPlayer(game).play
        opp_name = 'Greedy'
    elif cli_args.opponent == 'minimax':
        opponent_fn = MinimaxPlayer(game, depth=2).play
        opp_name = 'Minimax'
    else:
        onnx_player = OnnxPlayer(game, cli_args.onnx_file, args)
        onnx_mcts = OnnxMCTS(game, onnx_player, args)
        def onnx_fn(board):
            return np.argmax(onnx_mcts.getActionProb(board, temp=0))
        opponent_fn = onnx_fn
        opp_name = f'ONNX ({cli_args.onnx_file})'

    arena = Arena(nn_player, opponent_fn, game)

    log.info(f'Pitting AlphaZero vs {opp_name} ({cli_args.num_games} games)')
    wins, losses, draws = arena.playGames(cli_args.num_games, verbose=cli_args.verbose)

    log.info(f'Results: AlphaZero {wins} - {losses} {opp_name} ({draws} draws)')
    log.info(f'Win rate: {wins / max(1, wins + losses + draws) * 100:.1f}%')


if __name__ == '__main__':
    main()
