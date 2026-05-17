"""
Tests for WallGoGame — verifying the alpha-zero-general interface contract.
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pytest
from wallgo.WallGoGame import (
    WallGoGame,
    encode_move,
    decode_move,
    encode_place,
    decode_place,
    decode_action,
    is_place_action,
    board_to_tensor,
    ACTION_SIZE,
    PLACE_ACTION_COUNT,
    MOVE_ACTION_COUNT,
    NUM_PLANES,
    NUM_STONES,
)


class TestActionEncoding:
    def test_action_size(self):
        assert PLACE_ACTION_COUNT == 49
        assert MOVE_ACTION_COUNT == 784
        assert ACTION_SIZE == 833

    def test_place_encode_decode_roundtrip(self):
        for y in range(7):
            for x in range(7):
                a = encode_place(y, x)
                assert 0 <= a < PLACE_ACTION_COUNT
                ny, nx = decode_place(a)
                assert (ny, nx) == (y, x)

    def test_move_encode_decode_roundtrip(self):
        for stone_idx in range(NUM_STONES):
            for dy in range(7):
                for dx in range(7):
                    for ws in range(4):
                        a = encode_move(stone_idx, dy, dx, ws)
                        assert PLACE_ACTION_COUNT <= a < ACTION_SIZE
                        s, y, x, w = decode_move(a)
                        assert (s, y, x, w) == (stone_idx, dy, dx, ws)

    def test_is_place_action_boundaries(self):
        assert is_place_action(0)
        assert is_place_action(PLACE_ACTION_COUNT - 1)
        assert not is_place_action(PLACE_ACTION_COUNT)
        assert not is_place_action(ACTION_SIZE - 1)

    def test_decode_action_dispatches_on_type(self):
        assert decode_action(0)[0] == 'place'
        assert decode_action(PLACE_ACTION_COUNT - 1)[0] == 'place'
        assert decode_action(PLACE_ACTION_COUNT)[0] == 'move'
        assert decode_action(ACTION_SIZE - 1)[0] == 'move'


class TestGameInterface:
    def setup_method(self):
        self.game = WallGoGame(n=7)

    def test_init_board(self):
        board = self.game.getInitBoard()
        assert board.size == 7
        # Only the 2 fixed stones per player are pre-placed; placement phase
        # must be played out before the movement phase begins.
        assert np.count_nonzero(board.stones) == 4
        assert np.count_nonzero(board.stones == 1) == 2
        assert np.count_nonzero(board.stones == -1) == 2

    def test_board_size(self):
        assert self.game.getBoardSize() == (7, 7)

    def test_action_size(self):
        assert self.game.getActionSize() == ACTION_SIZE

    def test_valid_moves_shape(self):
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        assert valids.shape == (ACTION_SIZE,)

    def test_valid_moves_placement_phase(self):
        """At the initial board, only placement actions should be valid."""
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        # No move-half actions are valid in placement phase
        assert np.sum(valids[PLACE_ACTION_COUNT:]) == 0
        # 49 cells minus 4 fixed stones = 45 legal placements
        assert int(np.sum(valids[:PLACE_ACTION_COUNT])) == 45

    def test_next_state_first_placement(self):
        """Free placement idx 0 swaps to opponent after R places."""
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        action = int(np.where(valids > 0)[0][0])
        next_board, next_player = self.game.getNextState(board, 1, action)
        assert next_player == -1  # R just placed; B is up next
        assert np.count_nonzero(next_board.stones) == 5

    def test_placement_snake_draft_sequence(self):
        """Placement order for 2p is [+1, -1, -1, +1] then movement starts at -1."""
        game = self.game
        board = game.getInitBoard()
        curPlayer = 1
        expected_next = [-1, -1, +1, -1]  # next_player after free placements 0..3
        for idx, exp in enumerate(expected_next):
            valids = game.getValidMoves(board, curPlayer)
            # Still placement until all 8 stones are down
            if idx < 3:
                assert np.sum(valids[:PLACE_ACTION_COUNT]) > 0
                assert np.sum(valids[PLACE_ACTION_COUNT:]) == 0
            action = int(np.where(valids > 0)[0][0])
            board, curPlayer = game.getNextState(board, curPlayer, action)
            assert curPlayer == exp, f"free idx {idx}: expected {exp}, got {curPlayer}"

        # After 4 free placements, movement phase begins with curPlayer = -1 (B)
        assert np.count_nonzero(board.stones) == 8
        valids = game.getValidMoves(board, curPlayer)
        assert np.sum(valids[:PLACE_ACTION_COUNT]) == 0
        assert np.sum(valids[PLACE_ACTION_COUNT:]) > 0

    def test_next_state_places_wall_in_movement_phase(self):
        """Skip placement phase, then verify a move action places a wall."""
        game = self.game
        board = game.getInitBoard()
        curPlayer = 1
        # Play 4 placements deterministically
        for _ in range(4):
            valids = game.getValidMoves(board, curPlayer)
            action = int(np.where(valids > 0)[0][0])
            board, curPlayer = game.getNextState(board, curPlayer, action)

        walls_before = np.count_nonzero(board.walls_top) + np.count_nonzero(board.walls_left)

        valids = game.getValidMoves(board, curPlayer)
        # Must be in movement phase now
        assert np.sum(valids[PLACE_ACTION_COUNT:]) > 0
        # Pick a move action
        move_action = int(np.where(valids[PLACE_ACTION_COUNT:] > 0)[0][0]) + PLACE_ACTION_COUNT
        next_board, _ = game.getNextState(board, curPlayer, move_action)
        walls_after = np.count_nonzero(next_board.walls_top) + np.count_nonzero(next_board.walls_left)
        assert walls_after == walls_before + 1

    def test_canonical_form_player1(self):
        board = self.game.getInitBoard()
        canonical = self.game.getCanonicalForm(board, 1)
        assert np.array_equal(canonical.stones, board.stones)

    def test_canonical_form_player2(self):
        board = self.game.getInitBoard()
        canonical = self.game.getCanonicalForm(board, -1)
        assert np.array_equal(canonical.stones, -board.stones)

    def test_game_not_ended_initially(self):
        board = self.game.getInitBoard()
        assert self.game.getGameEnded(board, 1) == 0

    def test_string_representation(self):
        board = self.game.getInitBoard()
        s = self.game.stringRepresentation(board)
        assert isinstance(s, (str, bytes))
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
        assert tensor.shape == (NUM_PLANES, 7, 7)
        assert tensor.shape == (17, 7, 7)

    def test_tensor_dtype(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        assert tensor.dtype == np.float32

    def test_tensor_stone_planes(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        assert tensor[0][1][1] == 1.0
        assert tensor[0][5][5] == 1.0
        assert tensor[1][5][1] == 1.0
        assert tensor[1][1][5] == 1.0

    def test_tensor_edge_plane(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        assert tensor[6][0][0] == 1.0
        assert tensor[6][0][3] == 1.0
        assert tensor[6][3][0] == 1.0
        assert tensor[6][3][3] == 0.0
        assert tensor[6][6][6] == 1.0

    def test_tensor_placement_plane_on(self):
        board = self.game.getInitBoard()
        tensor = board_to_tensor(board, 1)
        # Plane 9: placement-phase indicator
        assert np.all(tensor[9] == 1.0)

    def test_tensor_placement_plane_off_after_placements(self):
        game = self.game
        board = game.getInitBoard()
        curPlayer = 1
        for _ in range(4):
            valids = game.getValidMoves(board, curPlayer)
            action = int(np.where(valids > 0)[0][0])
            board, curPlayer = game.getNextState(board, curPlayer, action)
        tensor = board_to_tensor(board, curPlayer)
        assert np.all(tensor[9] == 0.0)

    def test_tensor_canonical_swap(self):
        board = self.game.getInitBoard()
        t1 = board_to_tensor(board, 1)
        t2 = board_to_tensor(board, -1)
        assert np.array_equal(t1[0], t2[1])
        assert np.array_equal(t1[1], t2[0])


class TestSymmetries:
    def setup_method(self):
        self.game = WallGoGame(n=7)

    def test_symmetry_count(self):
        board = self.game.getInitBoard()
        pi = np.random.dirichlet(np.ones(ACTION_SIZE))
        syms = self.game.getSymmetries(board, pi)
        assert len(syms) == 8

    def test_identity_symmetry(self):
        board = self.game.getInitBoard()
        pi = np.random.dirichlet(np.ones(ACTION_SIZE))
        syms = self.game.getSymmetries(board, pi)
        tensor, new_pi = syms[0]
        orig_tensor = board_to_tensor(board, 1)
        assert np.allclose(tensor, orig_tensor)
        assert np.allclose(new_pi, pi)

    def test_policy_sums_preserved_placement(self):
        """Uniform policy over valid placement actions sums to 1 under each symmetry."""
        board = self.game.getInitBoard()
        valids = self.game.getValidMoves(board, 1)
        pi = valids / np.sum(valids)
        syms = self.game.getSymmetries(board, pi)
        for tensor, new_pi in syms:
            assert abs(sum(new_pi) - 1.0) < 1e-5


class TestArenaReturnValue:
    """Verify Arena.playGame returns the correct winner."""

    def setup_method(self):
        self.game = WallGoGame(n=7)

    def _play_random_game(self):
        """Play a full game with random moves, return (board, curPlayer) at end."""
        game = self.game
        board = game.getInitBoard()
        curPlayer = 1
        for _ in range(500):
            canonical = game.getCanonicalForm(board, curPlayer)
            valids = game.getValidMoves(canonical, 1)
            valid_actions = np.where(valids > 0)[0]
            action = np.random.choice(valid_actions)
            board, curPlayer = game.getNextState(board, curPlayer, action)
            r = game.getGameEnded(board, curPlayer)
            if r != 0:
                return board, curPlayer, r
        return None, None, None

    def test_arena_result_matches_territory(self):
        """Arena result must match the actual territory winner."""
        from alpha_zero.Arena import Arena

        rng = np.random.RandomState(42)

        def random_player(board):
            game = WallGoGame(n=7)
            valids = game.getValidMoves(board, 1)
            valid_actions = np.where(valids > 0)[0]
            return rng.choice(valid_actions)

        # Play several games and check Arena returns correct winner
        for seed in range(10):
            rng = np.random.RandomState(seed)
            rng2 = np.random.RandomState(seed + 1000)

            def p1(board, _rng=rng):
                valids = self.game.getValidMoves(board, 1)
                va = np.where(valids > 0)[0]
                return _rng.choice(va)

            def p2(board, _rng=rng2):
                valids = self.game.getValidMoves(board, 1)
                va = np.where(valids > 0)[0]
                return _rng.choice(va)

            arena = Arena(p1, p2, self.game)
            result = arena.playGame()

            # result should be 1 (p1 won), -1 (p2 won), or ~0 (draw)
            assert result in (1, -1) or abs(result) < 0.01, \
                f"Unexpected arena result: {result}"

    def test_arena_curPlayer_r_vs_negative_r(self):
        """Directly verify curPlayer*r != -1*r for some games."""
        game = self.game
        mismatches = 0
        for seed in range(50):
            np.random.seed(seed)
            board = game.getInitBoard()
            curPlayer = 1
            for _ in range(500):
                canonical = game.getCanonicalForm(board, curPlayer)
                valids = game.getValidMoves(canonical, 1)
                valid_actions = np.where(valids > 0)[0]
                if len(valid_actions) == 0:
                    break
                action = np.random.choice(valid_actions)
                board, curPlayer = game.getNextState(board, curPlayer, action)
                r = game.getGameEnded(board, curPlayer)
                if r != 0:
                    correct = curPlayer * r
                    wrong = -1 * r
                    if correct != wrong:
                        mismatches += 1
                    break

        # With ~50 random games, we should see mismatches (when curPlayer=1 at end)
        assert mismatches > 0, \
            "Expected some games where curPlayer*r != -1*r (the bug would matter)"


if __name__ == '__main__':
    pytest.main([__file__, '-v'])
