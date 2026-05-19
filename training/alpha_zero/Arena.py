"""
Arena for pitting two players against each other.
Vendored from alpha-zero-general.
"""

import logging
from tqdm import trange

log = logging.getLogger(__name__)


class Arena:
    """
    Plays games between two players and tallies results.
    """

    def __init__(self, player1, player2, game, display=None):
        """
        player1, player2: functions that take (board) and return action index.
        game: Game instance.
        display: optional function to display board state.
        """
        self.player1 = player1
        self.player2 = player2
        self.game = game
        self.display = display

    def playGame(self, verbose=False, max_moves=250):
        """
        Play one game. Returns 1 if player1 wins, -1 if player2 wins, 1e-4 for draw.
        """
        players = [self.player2, None, self.player1]
        curPlayer = 1
        board = self.game.getInitBoard()
        it = 0

        while True:
            it += 1
            if it > max_moves:
                return 1e-4  # safety: count as draw if game never ends

            canonicalBoard = self.game.getCanonicalForm(board, curPlayer)

            if verbose and self.display:
                self.display(board)

            valids = self.game.getValidMoves(canonicalBoard, 1)
            if valids.sum() == 0:
                return 1e-4  # no valid moves — treat as draw rather than crash

            action = players[curPlayer + 1](canonicalBoard)

            if valids[action] == 0:
                log.error(f'Action {action} is not valid!')
                log.error(f'valids = {valids}')
                assert valids[action] > 0

            board, curPlayer = self.game.getNextState(board, curPlayer, action)

            r = self.game.getGameEnded(board, curPlayer)
            if r != 0:
                if verbose and self.display:
                    self.display(board)
                    log.info(f"Game over: Turn {it}, Result {r} for player {curPlayer}")
                return curPlayer * r  # return from player1's perspective

    def playGames(self, num, verbose=False):
        """
        Play num games. Half with player1 going first, half with player2 first.
        Returns (oneWon, twoWon, draws).
        """
        num = int(num / 2)
        oneWon = 0
        twoWon = 0
        draws = 0

        for _ in trange(num, desc="Arena.playGames (1)"):
            gameResult = self.playGame(verbose=verbose)
            if gameResult == 1:
                oneWon += 1
            elif gameResult == -1:
                twoWon += 1
            else:
                draws += 1

        self.player1, self.player2 = self.player2, self.player1

        for _ in trange(num, desc="Arena.playGames (2)"):
            gameResult = self.playGame(verbose=verbose)
            if gameResult == -1:
                oneWon += 1
            elif gameResult == 1:
                twoWon += 1
            else:
                draws += 1

        self.player1, self.player2 = self.player2, self.player1

        return oneWon, twoWon, draws
