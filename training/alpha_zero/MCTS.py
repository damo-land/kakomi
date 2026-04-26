"""
Monte Carlo Tree Search for alpha-zero-general.
Vendored and patched for Wall Go training.
"""

import math
import numpy as np

EPS = 1e-8


class MCTS:
    """
    Monte Carlo Tree Search.

    Uses the neural network to guide search via PUCT selection.
    """

    def __init__(self, game, nnet, args):
        self.game = game
        self.nnet = nnet
        self.args = args

        self.Qsa = {}   # Q values for (s, a)
        self.Nsa = {}   # visit counts for (s, a)
        self.Ns = {}    # visit counts for state s
        self.Ps = {}    # policy from neural net for state s

        self.Es = {}    # game ended cache
        self.Vs = {}    # valid moves cache

    def getActionProb(self, canonicalBoard, temp=1):
        """
        Run MCTS simulations and return action probabilities.
        temp=1 for exploration, temp→0 for greedy.
        """
        for _ in range(self.args.numMCTSSims):
            self.search(canonicalBoard)

        s = self.game.stringRepresentation(canonicalBoard)
        counts = [
            self.Nsa.get((s, a), 0)
            for a in range(self.game.getActionSize())
        ]

        counts = np.array(counts, dtype=np.float32)

        if temp == 0:
            bestAs = np.flatnonzero(counts == counts.max())
            bestA = np.random.choice(bestAs)
            probs = np.zeros(len(counts), dtype=np.float32)
            probs[bestA] = 1.0
            return probs

        counts_temp = counts ** (1.0 / temp)
        probs = counts_temp / counts_temp.sum()
        return probs

    def search(self, canonicalBoard):
        """
        Recursive MCTS search. Returns -v (negated for opponent's perspective).
        """
        s = self.game.stringRepresentation(canonicalBoard)

        # Check terminal state
        if s not in self.Es:
            self.Es[s] = self.game.getGameEnded(canonicalBoard, 1)
        if self.Es[s] != 0:
            return -self.Es[s]

        # Leaf node — expand with neural network
        if s not in self.Ps:
            self.Ps[s], v = self.nnet.predict(canonicalBoard)
            valids = self.game.getValidMoves(canonicalBoard, 1)
            self.Ps[s] = self.Ps[s] * valids  # mask invalid
            sum_ps = np.sum(self.Ps[s])
            if sum_ps > 0:
                self.Ps[s] /= sum_ps
            else:
                # All valid moves had zero prob — use uniform
                self.Ps[s] = valids / np.sum(valids)

            self.Vs[s] = valids
            self.Ns[s] = 0
            return -v

        # Pick action using PUCT
        valids = self.Vs[s]
        cur_best = -float('inf')
        best_act = -1

        for a in range(self.game.getActionSize()):
            if valids[a]:
                if (s, a) in self.Qsa:
                    u = self.Qsa[(s, a)] + self.args.cpuct * self.Ps[s][a] * \
                        math.sqrt(self.Ns[s]) / (1 + self.Nsa[(s, a)])
                else:
                    u = self.args.cpuct * self.Ps[s][a] * \
                        math.sqrt(self.Ns[s] + EPS)

                if u > cur_best:
                    cur_best = u
                    best_act = a

        a = best_act
        next_board, next_player = self.game.getNextState(canonicalBoard, 1, a)
        next_board = self.game.getCanonicalForm(next_board, next_player)

        v = self.search(next_board)

        # Update stats
        if (s, a) in self.Qsa:
            self.Qsa[(s, a)] = (self.Nsa[(s, a)] * self.Qsa[(s, a)] + v) / \
                               (self.Nsa[(s, a)] + 1)
            self.Nsa[(s, a)] += 1
        else:
            self.Qsa[(s, a)] = v
            self.Nsa[(s, a)] = 1

        self.Ns[s] += 1
        return -v
