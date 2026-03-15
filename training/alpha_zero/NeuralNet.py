"""
Base NeuralNet class for alpha-zero-general.
"""


class NeuralNet:
    """
    Abstract base class for neural network wrapper.
    """

    def __init__(self, game):
        pass

    def train(self, examples):
        """
        Train on list of (board, pi, v) examples.
        """
        raise NotImplementedError

    def predict(self, board):
        """
        Return (pi, v) where pi is policy vector and v is scalar value.
        """
        raise NotImplementedError

    def save_checkpoint(self, folder, filename):
        raise NotImplementedError

    def load_checkpoint(self, folder, filename):
        raise NotImplementedError
