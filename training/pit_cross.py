"""
Pit new model (17-plane, 10 res blocks) vs old ONNX model (10-plane, 6 res blocks).
Each model uses its own board encoding.
"""
import argparse
import logging
import numpy as np
from types import SimpleNamespace

from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS
from wallgo.WallGoGame import WallGoGame, board_to_tensor
from wallgo.pytorch.NNet import NNet

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s: %(message)s')
log = logging.getLogger(__name__)


def board_to_tensor_10plane(board, player):
    """Old 10-plane encoding matching the v1 ONNX model.
    Board is a Board object with .stones, .walls_top, .walls_left, .size.
    Canonical form has player=1 as 'us', player=-1 as 'opponent'.
    """
    n = board.size
    opp = -player
    tensor = np.zeros((10, n, n), dtype=np.float32)

    tensor[0] = (board.stones == player).astype(np.float32)
    tensor[1] = (board.stones == opp).astype(np.float32)
    tensor[2] = (board.walls_top == player).astype(np.float32)
    tensor[3] = (board.walls_top == opp).astype(np.float32)
    tensor[4] = (board.walls_left == player).astype(np.float32)
    tensor[5] = (board.walls_left == opp).astype(np.float32)

    # Plane 6: board edges
    tensor[6, 0, :] = 1; tensor[6, -1, :] = 1
    tensor[6, :, 0] = 1; tensor[6, :, -1] = 1

    # Planes 7-8: territory
    territory = board.get_territory_map()
    for (y, x) in territory.get(player, set()):
        tensor[7][y][x] = 1.0
    for (y, x) in territory.get(opp, set()):
        tensor[8][y][x] = 1.0

    # Plane 9: all zeros (placement indicator, unused in move phase)
    return tensor


class OnnxPlayer:
    """Player using ONNX model. Auto-detects plane count from model input shape."""

    def __init__(self, game, onnx_path, mcts_sims):
        import onnxruntime as ort
        self.game = game
        self.session = ort.InferenceSession(onnx_path)
        self.mcts_sims = mcts_sims
        # Detect plane count from model input shape
        input_shape = self.session.get_inputs()[0].shape
        self.num_planes = input_shape[1] if len(input_shape) >= 2 else 17
        log.info(f'ONNX model: {self.num_planes} input planes')
        # MCTS state
        self.Qsa = {}; self.Nsa = {}; self.Ns = {}
        self.Ps = {}; self.Es = {}; self.Vs = {}
        self.cpuct = 1.5

    def predict(self, board):
        if self.num_planes == 17:
            tensor = board_to_tensor(board, 1)
        else:
            tensor = board_to_tensor_10plane(board, 1)
        tensor = tensor.reshape(1, *tensor.shape).astype(np.float32)
        results = self.session.run(None, {'board': tensor})
        log_policy = results[0][0]
        value = results[1][0][0]
        policy = np.exp(log_policy - np.max(log_policy))
        policy /= policy.sum()
        return policy, float(value)

    def get_action_prob(self, canonicalBoard, temp=0):
        # Reset MCTS each call (stateless)
        self.Qsa = {}; self.Nsa = {}; self.Ns = {}
        self.Ps = {}; self.Es = {}; self.Vs = {}

        for _ in range(self.mcts_sims):
            self._search(canonicalBoard)

        s = self.game.stringRepresentation(canonicalBoard)
        counts = [self.Nsa.get((s, a), 0) for a in range(self.game.getActionSize())]

        if temp == 0:
            bestAs = np.array(np.argwhere(counts == np.max(counts))).flatten()
            bestA = np.random.choice(bestAs)
            probs = [0] * len(counts)
            probs[bestA] = 1
            return probs

        counts_sum = float(sum(counts))
        if counts_sum == 0:
            valids = self.game.getValidMoves(canonicalBoard, 1)
            return (valids / valids.sum()).tolist()
        return [x / counts_sum for x in counts]

    def _search(self, canonicalBoard):
        s = self.game.stringRepresentation(canonicalBoard)
        if s not in self.Es:
            self.Es[s] = self.game.getGameEnded(canonicalBoard, 1)
        if self.Es[s] != 0:
            return -self.Es[s]

        if s not in self.Ps:
            self.Ps[s], v = self.predict(canonicalBoard)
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
                    u = self.Qsa[(s, a)] + self.cpuct * self.Ps[s][a] * \
                        np.sqrt(self.Ns[s]) / (1 + self.Nsa[(s, a)])
                else:
                    u = self.cpuct * self.Ps[s][a] * np.sqrt(self.Ns[s] + 1e-8)
                if u > cur_best:
                    cur_best = u; best_act = a

        a = best_act
        next_s, next_player = self.game.getNextState(canonicalBoard, 1, a)
        next_s = self.game.getCanonicalForm(next_s, next_player)
        v = self._search(next_s)

        if (s, a) in self.Qsa:
            self.Qsa[(s, a)] = (self.Nsa[(s, a)] * self.Qsa[(s, a)] + v) / (self.Nsa[(s, a)] + 1)
            self.Nsa[(s, a)] += 1
        else:
            self.Qsa[(s, a)] = v; self.Nsa[(s, a)] = 1
        self.Ns[s] += 1
        return -v

    def play(self, board):
        return np.argmax(self.get_action_prob(board, temp=0))


def main():
    parser = argparse.ArgumentParser(description='Pit new checkpoint vs old ONNX')
    parser.add_argument('--checkpoint', type=str, default='checkpoints/baseline.pth.tar')
    parser.add_argument('--onnx-file', type=str, default='wallgo_7x7.onnx')
    parser.add_argument('--num-games', type=int, default=100)
    parser.add_argument('--num-mcts-sims', type=int, default=50)
    parser.add_argument('--factored-policy', action='store_true',
                        help='Checkpoint uses factored policy head')
    args_cli = parser.parse_args()

    args = SimpleNamespace(
        numMCTSSims=args_cli.num_mcts_sims, cpuct=1.5,
        num_channels=128, num_res_blocks=10,
        lr=0.001, dropout=0.3, epochs=10, batch_size=64, weight_decay=1e-4,
        gumbel_scale=0.0, gumbel_top_k=16, maxvisit_init=50.0, value_scale=0.1,
        factored_policy=args_cli.factored_policy,
    )

    game = WallGoGame(n=7)

    # New model (17 planes, 10 res blocks)
    folder = '/'.join(args_cli.checkpoint.split('/')[:-1]) or '.'
    filename = args_cli.checkpoint.split('/')[-1]
    nnet = NNet(game, args)
    nnet.load_checkpoint(folder, filename)
    mcts = MCTS(game, nnet, args)
    def new_player(board):
        return np.argmax(mcts.getActionProb(board, temp=0))

    # Old ONNX model (10 planes, 6 res blocks)
    onnx_player = OnnxPlayer(game, args_cli.onnx_file, args_cli.num_mcts_sims)

    arena = Arena(new_player, onnx_player.play, game)

    log.info(f'New model ({args_cli.checkpoint}) vs Old ONNX ({args_cli.onnx_file})')
    log.info(f'{args_cli.num_games} games, {args_cli.num_mcts_sims} MCTS sims each')
    wins, losses, draws = arena.playGames(args_cli.num_games, verbose=True)

    log.info(f'Results: New {wins} - {losses} Old ({draws} draws)')
    log.info(f'New model win rate: {wins / max(1, wins + losses + draws) * 100:.1f}%')


if __name__ == '__main__':
    main()
