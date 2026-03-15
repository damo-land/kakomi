"""
Base Game class for alpha-zero-general.
"""


class Game:
    """
    Abstract base class specifying the interface for alpha-zero-general.
    """

    def getInitBoard(self):
        """Return the initial board state."""
        raise NotImplementedError

    def getBoardSize(self):
        """Return (x, y) tuple of board dimensions."""
        raise NotImplementedError

    def getActionSize(self):
        """Return number of all possible actions."""
        raise NotImplementedError

    def getNextState(self, board, player, action):
        """
        Apply action to board for player.
        Returns (next_board, next_player).
        """
        raise NotImplementedError

    def getValidMoves(self, board, player):
        """Return binary vector of length getActionSize() marking valid moves."""
        raise NotImplementedError

    def getGameEnded(self, board, player):
        """
        Return 0 if game has not ended.
        Return 1 if player has won, -1 if player has lost.
        Return small non-zero value for draw (e.g. 1e-4).
        """
        raise NotImplementedError

    def getCanonicalForm(self, board, player):
        """Return board from perspective of player (canonical form)."""
        raise NotImplementedError

    def getSymmetries(self, board, pi):
        """Return list of (board, pi) pairs for symmetric positions."""
        raise NotImplementedError

    def stringRepresentation(self, board):
        """Return a hashable string representation of the board."""
        raise NotImplementedError
