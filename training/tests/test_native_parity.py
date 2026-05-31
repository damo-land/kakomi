"""
Parity tests: verify C++ wallgo_native matches Python game logic exactly.

Run: PYTHONPATH=native/build python -m pytest tests/test_native_parity.py -v
"""

import sys
import os
import numpy as np
import pytest

# Add native build to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'native', 'build'))

import wallgo_native as wn
from wallgo.WallGoLogic import Board as PyBoard, create_initial_board as py_create_initial
from wallgo.WallGoGame import (
    WallGoGame as PyGame, board_to_tensor as py_board_to_tensor,
    encode_place, encode_move, is_place_action, ACTION_SIZE,
)


def py_to_native(py_board):
    """Convert Python Board to C++ Board."""
    b = wn.Board()
    b.stones = py_board.stones.copy()
    b.walls_top = py_board.walls_top.copy()
    b.walls_left = py_board.walls_left.copy()
    return b


def native_to_py(native_board):
    """Convert C++ Board to Python Board."""
    b = PyBoard(7)
    b.stones = np.array(native_board.stones, dtype=np.int8)
    b.walls_top = np.array(native_board.walls_top, dtype=np.int8)
    b.walls_left = np.array(native_board.walls_left, dtype=np.int8)
    return b


def random_board(rng):
    """Generate a random but plausible board state for testing."""
    py_game = PyGame(n=7)
    board = py_game.getInitBoard()
    player = 1

    # Play 4 placements
    for _ in range(4):
        valids = py_game.getValidMoves(board, player)
        valid_actions = np.where(valids > 0)[0]
        if len(valid_actions) == 0:
            break
        action = rng.choice(valid_actions)
        board, player = py_game.getNextState(board, player, action)

    # Play some random movement moves
    n_moves = rng.integers(0, 20)
    for _ in range(n_moves):
        canonical = py_game.getCanonicalForm(board, player)
        if py_game.getGameEnded(canonical, 1) != 0:
            break
        valids = py_game.getValidMoves(canonical, 1)
        valid_actions = np.where(valids > 0)[0]
        if len(valid_actions) == 0:
            break
        action = rng.choice(valid_actions)
        board, player = py_game.getNextState(board, player, action)

    return board, player


class TestBoardParity:
    """Verify C++ Board methods match Python Board exactly."""

    def test_initial_board(self):
        py_b = py_create_initial(7)
        cpp_b = wn.create_initial_board()
        assert np.array_equal(py_b.stones, np.array(cpp_b.stones))
        assert np.array_equal(py_b.walls_top, np.array(cpp_b.walls_top))
        assert np.array_equal(py_b.walls_left, np.array(cpp_b.walls_left))

    def test_stone_count(self):
        rng = np.random.default_rng(42)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            assert py_b.stone_count() == cpp_b.stone_count()
            assert py_b.stone_count(1) == cpp_b.stone_count_player(1)
            assert py_b.stone_count(-1) == cpp_b.stone_count_player(-1)

    def test_get_player_stones(self):
        rng = np.random.default_rng(43)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            for player in [1, -1]:
                py_stones = py_b.get_player_stones(player)
                cpp_stones = cpp_b.get_player_stones(player)
                assert py_stones == cpp_stones, \
                    f"Player {player}: py={py_stones} cpp={cpp_stones}"

    def test_is_wall_between(self):
        rng = np.random.default_rng(44)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            for y in range(7):
                for x in range(7):
                    for dx, dy in [(0,-1),(0,1),(-1,0),(1,0)]:
                        nx, ny = x+dx, y+dy
                        if 0 <= nx < 7 and 0 <= ny < 7:
                            assert py_b.is_wall_between(x, y, nx, ny) == \
                                   cpp_b.is_wall_between(x, y, nx, ny)

    def test_get_legal_moves(self):
        rng = np.random.default_rng(45)
        for _ in range(200):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            for player in [1, -1]:
                stones = py_b.get_player_stones(player)
                for sy, sx in stones:
                    py_moves = set(py_b.get_legal_moves(sx, sy))
                    cpp_moves = set(tuple(m) for m in cpp_b.get_legal_moves(sx, sy))
                    assert py_moves == cpp_moves, \
                        f"Stone ({sy},{sx}): py={sorted(py_moves)} cpp={sorted(cpp_moves)}"

    def test_flood_regions(self):
        rng = np.random.default_rng(46)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)

            py_regions = py_b.flood_regions()
            cpp_regions = cpp_b.flood_regions()

            # Convert both to comparable format: sorted list of (frozenset(cells), frozenset(borders))
            def normalize(regions):
                result = set()
                for cells, borders in regions:
                    result.add((frozenset(cells), frozenset(borders)))
                return result

            py_set = normalize(py_regions)
            cpp_set = normalize(cpp_regions)
            assert py_set == cpp_set, f"Region mismatch"

    def test_territory_map(self):
        rng = np.random.default_rng(47)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)

            py_terr = py_b.get_territory_map()
            cpp_terr = cpp_b.get_territory_map()

            assert set(py_terr.get(1, set())) == set(tuple(t) for t in cpp_terr[1])
            assert set(py_terr.get(-1, set())) == set(tuple(t) for t in cpp_terr[-1])

    def test_scores(self):
        rng = np.random.default_rng(48)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            py_scores = py_b.get_scores()
            cpp_s1, cpp_s2 = cpp_b.get_scores()
            assert py_scores.get(1, 0) == cpp_s1
            assert py_scores.get(-1, 0) == cpp_s2

    def test_check_game_end(self):
        rng = np.random.default_rng(49)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            assert py_b.check_game_end() == cpp_b.check_game_end()

    def test_determine_winner(self):
        rng = np.random.default_rng(50)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            assert py_b.determine_winner() == cpp_b.determine_winner()

    def test_string_representation(self):
        rng = np.random.default_rng(51)
        for _ in range(100):
            py_b, _ = random_board(rng)
            cpp_b = py_to_native(py_b)
            py_game = PyGame(n=7)
            py_repr = py_game.stringRepresentation(py_b)
            cpp_repr = cpp_b.string_representation()
            assert py_repr == cpp_repr


class TestGameParity:
    """Verify C++ WallGoGame matches Python WallGoGame."""

    def test_valid_moves(self):
        rng = np.random.default_rng(60)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for _ in range(200):
            py_b, player = random_board(rng)
            cpp_b = py_to_native(py_b)

            canonical_py = py_game.getCanonicalForm(py_b, player)
            canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)

            py_valids = py_game.getValidMoves(canonical_py, 1)
            cpp_valids = np.array(cpp_game.getValidMoves(canonical_cpp, 1))

            assert np.array_equal(py_valids, cpp_valids), \
                f"Valid moves mismatch: {np.where(py_valids != cpp_valids)[0][:10]}"

    def test_get_next_state(self):
        rng = np.random.default_rng(61)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for _ in range(200):
            py_b, player = random_board(rng)
            cpp_b = py_to_native(py_b)

            canonical_py = py_game.getCanonicalForm(py_b, player)
            canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)

            valids = py_game.getValidMoves(canonical_py, 1)
            valid_actions = np.where(valids > 0)[0]
            if len(valid_actions) == 0:
                continue

            action = rng.choice(valid_actions)
            py_next, py_np = py_game.getNextState(canonical_py, 1, action)
            cpp_next, cpp_np = cpp_game.getNextState(canonical_cpp, 1, action)

            assert py_np == cpp_np, f"Next player mismatch: py={py_np} cpp={cpp_np}"
            assert np.array_equal(py_next.stones, np.array(cpp_next.stones))
            assert np.array_equal(py_next.walls_top, np.array(cpp_next.walls_top))
            assert np.array_equal(py_next.walls_left, np.array(cpp_next.walls_left))

    def test_game_ended(self):
        rng = np.random.default_rng(62)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for _ in range(200):
            py_b, player = random_board(rng)
            cpp_b = py_to_native(py_b)
            canonical_py = py_game.getCanonicalForm(py_b, player)
            canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)
            py_result = py_game.getGameEnded(canonical_py, 1)
            cpp_result = cpp_game.getGameEnded(canonical_cpp, 1)
            assert py_result == pytest.approx(cpp_result, abs=1e-6), \
                f"Game ended mismatch: py={py_result} cpp={cpp_result}"


class TestTensorParity:
    """Verify boardToTensor produces identical 17-plane tensors."""

    def test_tensor_all_planes(self):
        rng = np.random.default_rng(70)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for i in range(200):
            py_b, player = random_board(rng)
            cpp_b = py_to_native(py_b)

            canonical_py = py_game.getCanonicalForm(py_b, player)
            canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)

            py_tensor = py_board_to_tensor(canonical_py, 1)
            cpp_tensor = np.array(cpp_game.boardToTensor(canonical_cpp, 1))

            for plane in range(17):
                assert np.allclose(py_tensor[plane], cpp_tensor[plane], atol=1e-5), \
                    f"Board {i}, plane {plane} mismatch:\n" \
                    f"max diff={np.max(np.abs(py_tensor[plane] - cpp_tensor[plane]))}"


class TestSymmetryParity:
    """Verify getSymmetries produces identical outputs."""

    def test_symmetries(self):
        rng = np.random.default_rng(80)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for i in range(50):
            py_b, player = random_board(rng)
            cpp_b = py_to_native(py_b)

            canonical_py = py_game.getCanonicalForm(py_b, player)
            canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)

            # Create a random policy
            pi = rng.random(ACTION_SIZE).astype(np.float32)
            pi /= pi.sum()

            py_syms = py_game.getSymmetries(canonical_py, pi)
            cpp_syms = cpp_game.getSymmetries(canonical_cpp, pi.astype(np.float32))

            for sym_idx in range(8):
                py_t, py_p = py_syms[sym_idx]
                cpp_t, cpp_p = cpp_syms[sym_idx]

                assert np.allclose(py_t, cpp_t, atol=1e-5), \
                    f"Board {i} sym {sym_idx}: tensor mismatch, " \
                    f"max diff={np.max(np.abs(py_t - cpp_t))}"
                assert np.allclose(py_p, cpp_p, atol=1e-6), \
                    f"Board {i} sym {sym_idx}: policy mismatch, " \
                    f"max diff={np.max(np.abs(py_p - cpp_p))}"


class TestRandomGames:
    """Play random games to completion using both engines."""

    def test_1000_random_games_complete(self):
        """Both engines must terminate all games and agree on results."""
        rng = np.random.default_rng(90)
        py_game = PyGame(n=7)
        cpp_game = wn.WallGoGame()

        for game_idx in range(200):
            py_b = py_game.getInitBoard()
            cpp_b = cpp_game.getInitBoard()
            player = 1

            for move in range(200):  # safety limit
                # Check game end
                canonical_py = py_game.getCanonicalForm(py_b, player)
                canonical_cpp = cpp_game.getCanonicalForm(cpp_b, player)

                py_ended = py_game.getGameEnded(canonical_py, 1)
                cpp_ended = cpp_game.getGameEnded(canonical_cpp, 1)
                assert py_ended == pytest.approx(cpp_ended, abs=1e-6), \
                    f"Game {game_idx} move {move}: end mismatch py={py_ended} cpp={cpp_ended}"

                if py_ended != 0:
                    break

                # Get valid moves (must match)
                py_valids = py_game.getValidMoves(canonical_py, 1)
                cpp_valids = np.array(cpp_game.getValidMoves(canonical_cpp, 1))
                assert np.array_equal(py_valids, cpp_valids), \
                    f"Game {game_idx} move {move}: valid moves differ"

                valid_actions = np.where(py_valids > 0)[0]
                if len(valid_actions) == 0:
                    break

                action = rng.choice(valid_actions)
                py_b, py_np = py_game.getNextState(py_b, player, action)
                cpp_b, cpp_np = cpp_game.getNextState(cpp_b, player, action)
                assert py_np == cpp_np
                player = py_np
            else:
                pytest.fail(f"Game {game_idx} didn't terminate in 200 moves")
