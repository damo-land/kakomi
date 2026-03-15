"""
Tests for WallGoGame — verifying the alpha-zero-general interface contract.
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pytest
from wallgo.WallGoGame import WallGoGame, encode_action, decode_action, board_to_tensor, ACTION_SIZE


class TestActionEncoding:
    def test_encode_decode_roundtrip(self):
        for stone_idx in range(4):
            for dy in range(7):
                for dx in range(7):
                    for ws in range(4):
                        action = encode_action(stone_idx, dy, dx, ws)
                        s, y, x, w = decode_action(action)
                        assert s == stone_idx
                        assert y == dy
                        assert x == dx
                        assert w == ws

    def test_action_size(self):
        assert ACTION_SIZE == 784

    def test_action_range(self):
        """All encoded actions should be in [0, 784)."""
        for stone_idx in range(4):
            for dy in range(7):
                for dx in range(7):
                    for ws in range(4):
                        action = encode_action(stone_idx, dy, dx, ws)
                        assert 0 <= action < 784


class TestGameInterface:
    def setup_method(self):
        self.game = WallGoGame(n=7)

    def test_init_board(self):
        board = self.game.getInitBoard()
        assert board.size == 7
        assert np.count_nonzero(board.stones) == 4  # 2 per player

    def test_board_size(self):
        assert self.game.getBoardSize() == (7, 7)

    def test_action_size(self):
        assert self.game.getActionSize() == 784

    def test_valid_moves_not_empty(self):
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        assert np.sum(valids) > 0

    def test_valid_moves_shape(self):
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        assert valids.shape == (784,)

    def test_next_state_changes_player(self):
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        action = np.where(valids > 0)[0][0]
        next_board, next_player = self.game.getNextState(board, 1, action)
        assert next_player == -1

    def test_next_state_places_wall(self):
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        action = np.where(valids > 0)[0][0]
        next_board, _ = self.game.getNextState(board, 1, action)
        # At least one wall should have been placed
        total_walls = np.count_nonzero(next_board.walls_top) + np.count_nonzero(next_board.walls_left)
        assert total_walls >= 1

    def test_canonical_form_player1(self):
        board = self.game.getInitBoard()
        canonical = self.game.getCanonicalForm(board, 1)
        # For player 1, canonical is identical
        assert np.array_equal(canonical.stones, board.stones)

    def test_canonical_form_player2(self):
        board = self.game.getInitBoard()
        canonical = self.game.getCanonicalForm(board, -1)
        # For player -1, stones are negated
        assert np.array_equal(canonical.stones, -board.stones)

    def test_game_not_ended_initially(self):
        board = self.game.getInitBoard()
        assert self.game.getGameEnded(board, 1) == 0

    def test_string_representation(self):
        board = self.game.getInitBoard()
        s = self.game.stringRepresentation(board)
        assert isinstance(s, str)
        assert len(s) > 0

    def test_string_representation_unique(self):
        board1 = self.game.getInitBoard()
        board2 = self.game.getInitBoard()
        board2.stones[3][3] = 1
        s1 = self.game.stringRepresentation(board1)
        s2 = self.game.stringRepresentation(board2)
        assert s1 != s2


class TestBoardTensor:
    def setup_method(self):
        self.game = WallGoGame(n=7)

    def test_tensor_shape(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        assert tensor.shape == (9, 7, 7)

    def test_tensor_dtype(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        assert tensor.dtype == np.float32

    def test_tensor_stone_planes(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        # Plane 0: P1 stones
        assert tensor[0][1][1] == 1.0  # P1 stone at (1,1)
        assert tensor[0][5][5] == 1.0  # P1 stone at (5,5)
        # Plane 1: P2 stones
        assert tensor[1][5][1] == 1.0  # P2 stone
        assert tensor[1][1][5] == 1.0  # P2 stone

    def test_tensor_edge_plane(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        # Plane 6: edges
        assert tensor[6][0][0] == 1.0
        assert tensor[6][0][3] == 1.0
        assert tensor[6][3][0] == 1.0
        assert tensor[6][3][3] == 0.0  # interior cell
        assert tensor[6][6][6] == 1.0

    def test_tensor_canonical_swap(self):
        board = self.game.getInitBoard()
        t1 = board_to_tensor(board, 1)
        t2 = board_to_tensor(board, -1)
        # Stone planes should be swapped
        assert np.array_equal(t1[0], t2[1])
        assert np.array_equal(t1[1], t2[0])


class TestSymmetries:
    def setup_method(self):
        self.game = WallGoGame(n=7)

    def test_symmetry_count(self):
        board = self.game.getInitBoard()
        pi = np.random.dirichlet(np.ones(784))
        syms = self.game.getSymmetries(board, pi)
        assert len(syms) == 8

    def test_identity_symmetry(self):
        board = self.game.getInitBoard()
        pi = np.random.dirichlet(np.ones(784))
        syms = self.game.getSymmetries(board, pi)
        # First symmetry should be identity
        tensor, new_pi = syms[0]
        orig_tensor = board_to_tensor(board, 1)
        assert np.allclose(tensor, orig_tensor)
        assert np.allclose(new_pi, pi)

    def test_policy_sums_preserved(self):
        """Each symmetry should preserve the sum of the policy vector."""
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        pi = valids / np.sum(valids)  # uniform over valid moves
        syms = self.game.getSymmetries(board, pi)
        for tensor, new_pi in syms:
            assert abs(sum(new_pi) - 1.0) < 1e-5, f"Policy sum: {sum(new_pi)}"


if __name__ == '__main__':
    pytest.main([__file__, '-v'])
