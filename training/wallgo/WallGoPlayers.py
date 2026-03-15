"""
Baseline players for testing and pitting.
"""

import numpy as np
from wallgo.WallGoGame import WallGoGame, decode_action, board_to_tensor
from wallgo.WallGoLogic import Board


class RandomPlayer:
    """Picks a random valid action."""

    def __init__(self, game: WallGoGame):
        self.game = game

    def play(self, board: Board) -> int:
        valids = self.game.getValidMoves(board, 1)
        valid_actions = np.where(valids > 0)[0]
        return np.random.choice(valid_actions)


class GreedyPlayer:
    """
    Depth-1 greedy player. Evaluates all valid moves and picks the best.
    Port of the TypeScript beginner AI evaluation.
    """

    def __init__(self, game: WallGoGame):
        self.game = game

    def play(self, board: Board) -> int:
        valids = self.game.getValidMoves(board, 1)
        valid_actions = np.where(valids > 0)[0]

        best_score = -float('inf')
        best_action = valid_actions[0]

        for action in valid_actions:
            next_board, _ = self.game.getNextState(board, 1, action)
            score = self._evaluate(next_board, 1)
            if score > best_score:
                best_score = score
                best_action = action

        return best_action

    def _evaluate(self, board: Board, player: int) -> float:
        """Simple evaluation: territory difference + mobility."""
        scores = board.get_scores()
        my_territory = scores.get(player, 0)
        opp_territory = scores.get(-player, 0)

        # Mobility: count legal moves
        my_stones = board.get_player_stones(player)
        my_mobility = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in my_stones)

        opp_stones = board.get_player_stones(-player)
        opp_mobility = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in opp_stones)

        return (my_territory - opp_territory) * 10 + (my_mobility - opp_mobility)


class MinimaxPlayer:
    """
    Depth-2 minimax player. Port of the TypeScript advanced AI.
    """

    def __init__(self, game: WallGoGame, depth: int = 2):
        self.game = game
        self.depth = depth

    def play(self, board: Board) -> int:
        valids = self.game.getValidMoves(board, 1)
        valid_actions = np.where(valids > 0)[0]

        # First pass: quick eval to find top candidates
        scored = []
        for action in valid_actions:
            next_board, _ = self.game.getNextState(board, 1, action)
            score = self._evaluate(next_board, 1)
            scored.append((score, action))

        scored.sort(reverse=True)
        candidates = scored[:8]  # top 8 for deeper search

        if self.depth <= 1:
            return candidates[0][1]

        # Depth-2: minimax on top candidates
        best_score = -float('inf')
        best_action = candidates[0][1]

        for _, action in candidates:
            next_board, next_player = self.game.getNextState(board, 1, action)
            score = self._minimax(next_board, next_player, self.depth - 1, False,
                                  -float('inf'), float('inf'))
            if score > best_score:
                best_score = score
                best_action = action

        return best_action

    def _minimax(self, board: Board, player: int, depth: int, maximizing: bool,
                 alpha: float, beta: float) -> float:
        ended = self.game.getGameEnded(board, 1)
        if ended != 0:
            return ended * 1000

        if depth == 0:
            return self._evaluate(board, 1)

        canonical = self.game.getCanonicalForm(board, player)
        valids = self.game.getValidMoves(canonical, 1)
        valid_actions = np.where(valids > 0)[0]

        if len(valid_actions) == 0:
            return self._evaluate(board, 1)

        if maximizing:
            max_eval = -float('inf')
            for action in valid_actions[:8]:
                next_board, next_player = self.game.getNextState(canonical, 1, action)
                # Un-canonicalize for the recursive call
                if player == -1:
                    next_board = self.game.getCanonicalForm(next_board, -1)
                    next_player = -next_player
                val = self._minimax(next_board, next_player, depth - 1, False, alpha, beta)
                max_eval = max(max_eval, val)
                alpha = max(alpha, val)
                if beta <= alpha:
                    break
            return max_eval
        else:
            min_eval = float('inf')
            for action in valid_actions[:8]:
                next_board, next_player = self.game.getNextState(canonical, 1, action)
                if player == -1:
                    next_board = self.game.getCanonicalForm(next_board, -1)
                    next_player = -next_player
                val = self._minimax(next_board, next_player, depth - 1, True, alpha, beta)
                min_eval = min(min_eval, val)
                beta = min(beta, val)
                if beta <= alpha:
                    break
            return min_eval

    def _evaluate(self, board: Board, player: int) -> float:
        """Evaluation from player's perspective."""
        scores = board.get_scores()
        my_territory = scores.get(player, 0)
        opp_territory = scores.get(-player, 0)

        my_stones = board.get_player_stones(player)
        my_mobility = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in my_stones)

        opp_stones = board.get_player_stones(-player)
        opp_mobility = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in opp_stones)

        return (my_territory - opp_territory) * 10 + (my_mobility - opp_mobility)
