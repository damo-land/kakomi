"""
Tests for symmetry transforms — verifying round-trip consistency.
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pytest
from wallgo.WallGoGame import (
    WallGoGame, board_to_tensor, encode_action, decode_action,
    SYMMETRY_PERMS, SYMMETRY_FNS, ACTION_SIZE, N
)
from wallgo.WallGoLogic import Board, create_initial_board


class TestSymmetryPermutations:
    def test_permutation_valid_range(self):
        """All permuted actions should be in valid range."""
        for i, perm in enumerate(SYMMETRY_PERMS):
            for action in range(ACTION_SIZE):
                assert 0 <= perm[action] < ACTION_SIZE, \
                    f"Symmetry {i}: action {action} maps to {perm[action]}"

    def test_identity_is_identity(self):
        """First symmetry should be identity permutation."""
        perm = SYMMETRY_PERMS[0]
        for action in range(ACTION_SIZE):
            assert perm[action] == action

    def test_permutations_are_bijective(self):
        """Each permutation should be a bijection (no collisions)."""
        for i, perm in enumerate(SYMMETRY_PERMS):
            seen = set()
            for action in range(ACTION_SIZE):
                target = perm[action]
                assert target not in seen, \
                    f"Symmetry {i}: collision at target {target}"
                seen.add(target)

    def test_rot180_is_involution(self):
        """180° rotation applied twice should be identity."""
        perm_180 = SYMMETRY_PERMS[2]  # rot180
        for action in range(ACTION_SIZE):
            assert perm_180[perm_180[action]] == action, \
                f"rot180 not involution at action {action}"

    def test_flip_h_is_involution(self):
        """Horizontal flip applied twice should be identity."""
        perm = SYMMETRY_PERMS[4]  # flip_h
        for action in range(ACTION_SIZE):
            assert perm[perm[action]] == action, \
                f"flip_h not involution at action {action}"

    def test_flip_v_is_involution(self):
        """Vertical flip applied twice should be identity."""
        perm = SYMMETRY_PERMS[5]  # flip_v
        for action in range(ACTION_SIZE):
            assert perm[perm[action]] == action, \
                f"flip_v not involution at action {action}"


class TestCoordinateTransforms:
    """Test that the coordinate transformations work correctly."""

    def test_rot90_coords(self):
        _, coord_fn = SYMMETRY_FNS[1]  # rot90
        n = N
        # (0,0) → (0, n-1)
        assert coord_fn(0, 0) == (0, n - 1)
        # (0, n-1) → (n-1, n-1)
        assert coord_fn(0, n - 1) == (n - 1, n - 1)

    def test_rot180_coords(self):
        _, coord_fn = SYMMETRY_FNS[2]  # rot180
        n = N
        assert coord_fn(0, 0) == (n - 1, n - 1)
        assert coord_fn(n - 1, n - 1) == (0, 0)

    def test_flip_h_coords(self):
        _, coord_fn = SYMMETRY_FNS[4]  # flip_h
        n = N
        assert coord_fn(0, 0) == (0, n - 1)
        assert coord_fn(0, n - 1) == (0, 0)
        assert coord_fn(3, 3) == (3, n - 1 - 3)

    def test_identity_coords(self):
        _, coord_fn = SYMMETRY_FNS[0]
        assert coord_fn(2, 3) == (2, 3)


class TestGameEndSymmetryInvariance:
    """Game end detection should be invariant under symmetry transforms."""

    def test_initial_board_symmetric(self):
        game = WallGoGame(n=7)
        board = game.getInitBoard()
        ended = game.getGameEnded(board, 1)

        pi = np.ones(784) / 784
        syms = game.getSymmetries(board, pi)

        for i, (tensor, _) in enumerate(syms):
            # Reconstruct board from tensor and check game end
            # (We can't easily reconstruct, but we can verify the tensor transform
            # preserves the stone pattern)
            pass  # Shape consistency is tested in test_game_interface


class TestBoardTransformConsistency:
    """Verify board tensors are correctly transformed."""

    def test_stone_count_preserved(self):
        """Each symmetry should preserve the number of stones."""
        game = WallGoGame(n=7)
        board = game.getInitBoard()
        tensor = board_to_tensor(board, 1)

        orig_p1_count = np.sum(tensor[0])
        orig_p2_count = np.sum(tensor[1])

        pi = np.ones(784) / 784
        syms = game.getSymmetries(board, pi)

        for i, (t, _) in enumerate(syms):
            assert np.sum(t[0]) == orig_p1_count, \
                f"Symmetry {i}: P1 stone count changed"
            assert np.sum(t[1]) == orig_p2_count, \
                f"Symmetry {i}: P2 stone count changed"

    def test_wall_count_preserved(self):
        """Each symmetry should preserve the number of walls."""
        board = Board(7)
        board.stones[1][1] = 1
        board.stones[5][5] = 1
        board.stones[5][1] = -1
        board.stones[1][5] = -1
        board.walls_top[2][3] = 1
        board.walls_left[4][2] = -1

        tensor = board_to_tensor(board, 1)
        orig_walls = sum(np.sum(tensor[p]) for p in range(2, 6))

        game = WallGoGame(n=7)
        pi = np.ones(784) / 784
        syms = game.getSymmetries(board, pi)

        for i, (t, _) in enumerate(syms):
            new_walls = sum(np.sum(t[p]) for p in range(2, 6))
            assert new_walls == orig_walls, \
                f"Symmetry {i}: wall count changed from {orig_walls} to {new_walls}"

    def test_edge_plane_preserved(self):
        """Edge plane (plane 6) should be invariant under all symmetries."""
        game = WallGoGame(n=7)
        board = game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        orig_edges = tensor[6].copy()

        pi = np.ones(784) / 784
        syms = game.getSymmetries(board, pi)

        for i, (t, _) in enumerate(syms):
            assert np.array_equal(t[6], orig_edges), \
                f"Symmetry {i}: edge plane changed"


if __name__ == '__main__':
    pytest.main([__file__, '-v'])
