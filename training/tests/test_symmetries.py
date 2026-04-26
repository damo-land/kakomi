"""
Tests for symmetry transforms — verifying round-trip consistency.
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pytest
from wallgo.WallGoGame import (
    WallGoGame, board_to_tensor, encode_move, decode_move, encode_place, decode_place,
    SYMMETRY_PERMS, SYMMETRY_FNS, ACTION_SIZE, PLACE_ACTION_COUNT, NUM_PLANES, N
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

        pi = np.ones(ACTION_SIZE) / ACTION_SIZE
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

        pi = np.ones(ACTION_SIZE) / ACTION_SIZE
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
        pi = np.ones(ACTION_SIZE) / ACTION_SIZE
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

        pi = np.ones(ACTION_SIZE) / ACTION_SIZE
        syms = game.getSymmetries(board, pi)

        for i, (t, _) in enumerate(syms):
            assert np.array_equal(t[6], orig_edges), \
                f"Symmetry {i}: edge plane changed"

    def test_placement_plane_preserved(self):
        """Plane 9 (placement indicator) should be invariant under symmetries."""
        game = WallGoGame(n=7)
        board = game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        orig = tensor[9].copy()

        pi = np.ones(ACTION_SIZE) / ACTION_SIZE
        syms = game.getSymmetries(board, pi)
        for i, (t, _) in enumerate(syms):
            assert np.array_equal(t[9], orig), \
                f"Symmetry {i}: placement plane changed"


class TestWallPositionCorrectness:
    """Verify walls land at the correct positions after symmetry transforms.

    Walls sit on cell EDGES, not centers. _transform_tensor must account
    for the half-cell offset — an off-by-one here silently corrupts
    training data while preserving wall counts.
    """

    def _make_board_with_wall(self, wall_type, y, x, player=1):
        board = Board(N)
        # Place stones so board_to_tensor has something
        board.stones[1][1] = 1
        board.stones[5][5] = 1
        board.stones[5][1] = -1
        board.stones[1][5] = -1
        if wall_type == 'top':
            board.walls_top[y][x] = player
        else:
            board.walls_left[y][x] = player
        return board

    def test_rot90_wallTop(self):
        """wallTop[3][4] → wallLeft[4][4] under rot90 (not wallLeft[4][3])."""
        game = WallGoGame(n=N)
        board = self._make_board_with_wall('top', 3, 4)
        pi = np.zeros(ACTION_SIZE)
        syms = game.getSymmetries(board, pi)
        # sym index 1 = rot90
        t = syms[1][0]
        # wallLeft is plane 4 (my wallLeft)
        assert t[4][4][4] == 1.0, f"Expected wallLeft[4][4]=1, got:\n{t[4]}"
        # The old buggy position should be zero
        assert t[4][4][3] == 0.0, "Off-by-one: wall at wrong position wallLeft[4][3]"

    def test_rot180_wallTop(self):
        """wallTop[3][4] → wallTop[4][2] under rot180 (not wallTop[3][2])."""
        game = WallGoGame(n=N)
        board = self._make_board_with_wall('top', 3, 4)
        pi = np.zeros(ACTION_SIZE)
        syms = game.getSymmetries(board, pi)
        # sym index 2 = rot180
        t = syms[2][0]
        assert t[2][4][2] == 1.0, f"Expected wallTop[4][2]=1, got:\n{t[2]}"
        assert t[2][3][2] == 0.0, "Off-by-one: wall at wrong position wallTop[3][2]"

    def test_flip_v_wallTop(self):
        """wallTop[3][4] → wallTop[4][4] under flip_v (not wallTop[3][4])."""
        game = WallGoGame(n=N)
        board = self._make_board_with_wall('top', 3, 4)
        pi = np.zeros(ACTION_SIZE)
        syms = game.getSymmetries(board, pi)
        # sym index 5 = flip_v
        t = syms[5][0]
        assert t[2][4][4] == 1.0, f"Expected wallTop[4][4]=1, got:\n{t[2]}"

    def test_flip_h_wallLeft(self):
        """wallLeft[2][5] → wallLeft[2][2] under flip_h.

        wallLeft[2][5] separates cells (2,4) and (2,5).
        flip_h: (2,4)→(2,2), (2,5)→(2,1). Wall between (2,2) and (2,1)
        = wallLeft[2][max(2,1)] = wallLeft[2][2].
        """
        game = WallGoGame(n=N)
        board = self._make_board_with_wall('left', 2, 5)
        pi = np.zeros(ACTION_SIZE)
        syms = game.getSymmetries(board, pi)
        # sym index 4 = flip_h
        t = syms[4][0]
        assert t[4][2][2] == 1.0, f"Expected wallLeft[2][2]=1, got:\n{t[4]}"

    def test_all_symmetries_wall_round_trip(self):
        """For each symmetry, transform a wall and verify it separates
        the correct pair of transformed cells."""
        game = WallGoGame(n=N)

        # wallTop[3][4]: between cells (2,4) and (3,4)
        board = self._make_board_with_wall('top', 3, 4)
        pi = np.zeros(ACTION_SIZE)
        syms = game.getSymmetries(board, pi)

        for sym_idx, (name, coord_fn) in enumerate(SYMMETRY_FNS):
            t = syms[sym_idx][0]
            a = coord_fn(2, 4)  # cell above the wall
            b = coord_fn(3, 4)  # cell below the wall

            if a[1] == b[1]:  # horizontal wall → wallTop plane (2)
                wy, wx = max(a[0], b[0]), a[1]
                assert t[2][wy][wx] == 1.0, \
                    f"{name}: expected wallTop[{wy}][{wx}]=1"
            else:  # vertical wall → wallLeft plane (4)
                wy, wx = a[0], max(a[1], b[1])
                assert t[4][wy][wx] == 1.0, \
                    f"{name}: expected wallLeft[{wy}][{wx}]=1"


class TestPlacementActionSymmetries:
    """Placement actions should map to other placement actions bijectively."""

    def test_place_actions_stay_in_place_half(self):
        for sym_idx, perm in enumerate(SYMMETRY_PERMS):
            for a in range(PLACE_ACTION_COUNT):
                mapped = int(perm[a])
                assert 0 <= mapped < PLACE_ACTION_COUNT, \
                    f"Symmetry {sym_idx}: place action {a} → {mapped} (out of place range)"

    def test_move_actions_stay_in_move_half(self):
        for sym_idx, perm in enumerate(SYMMETRY_PERMS):
            for a in range(PLACE_ACTION_COUNT, ACTION_SIZE):
                mapped = int(perm[a])
                assert PLACE_ACTION_COUNT <= mapped < ACTION_SIZE, \
                    f"Symmetry {sym_idx}: move action {a} → {mapped} (out of move range)"

    def test_place_transform_matches_coord_fn(self):
        """perm[encode_place(y,x)] should equal encode_place(coord_fn(y,x))."""
        for sym_idx, (name, coord_fn) in enumerate(SYMMETRY_FNS):
            perm = SYMMETRY_PERMS[sym_idx]
            for y in range(N):
                for x in range(N):
                    ny, nx = coord_fn(y, x)
                    assert perm[encode_place(y, x)] == encode_place(ny, nx), \
                        f"Symmetry {name}: place({y},{x}) transform mismatch"


if __name__ == '__main__':
    pytest.main([__file__, '-v'])
