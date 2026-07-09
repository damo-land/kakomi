"""
Tests for the Phase 1 pipeline fixes:
  1. Negamax sign handling on non-alternating edges (placement B,B).
  2. Komi 0 + largest-region tiebreak (app parity).
  3. Blocked-player invariant: a fully blocked player implies game end.
  4. Policy targets are full distributions at every move (no one-hot after
     tempThreshold).
"""

import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alpha_zero.MCTS import MCTS
from wallgo.WallGoGame import WallGoGame, encode_place
from wallgo.WallGoLogic import Board, create_initial_board


class StubNNet:
    """Uniform policy, constant value — isolates sign propagation."""

    def __init__(self, value: float):
        self.value = value

    def predict(self, board):
        pi = np.ones(833, dtype=np.float32) / 833
        return pi, self.value


def mcts_args(**overrides):
    base = dict(
        numMCTSSims=20, cpuct=1.5, gumbel_top_k=8, gumbel_scale=1.0,
        maxvisit_init=50.0, value_scale=0.1,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


# ---------------------------------------------------------------------------
# 1. Negamax sign on the B,B placement edge
# ---------------------------------------------------------------------------

def board_at_placement(n_placed: int) -> Board:
    """Board mid-placement: fixed stones + n_placed free stones (order R,B,B,R)."""
    board = create_initial_board(7)
    free_cells = [(3, 3), (3, 2), (2, 3), (2, 2)]
    order = [1, -1, -1, 1]
    for i in range(n_placed):
        y, x = free_cells[i]
        board.stones[y][x] = order[i]
    return board


def q_sign_at_placement(n_placed: int, stub_value: float) -> float:
    """Run one forced simulation of a placement action, return its Q."""
    game = WallGoGame(n=7)
    mcts = MCTS(game, StubNNet(stub_value), mcts_args(), rng=np.random.default_rng(0))
    board = board_at_placement(n_placed)
    player = [1, -1, -1, 1][n_placed]
    canonical = game.getCanonicalForm(board, player)

    s = game.stringRepresentation(canonical)
    mcts._search(canonical)  # expand root
    action = encode_place(0, 3)  # an empty cell
    mcts._search(canonical, forced_action=action)
    return mcts.Qsa[(s, action)]


def test_placement_same_player_edge_keeps_sign():
    """B's first free placement (idx 1) leads to B again (idx 2).

    The child leaf value is from B's own perspective and must NOT be negated.
    With a stub net returning +0.8 everywhere, Q must be positive.
    (The pre-fix negamax stored -0.8 here — the root cause of anti-optimized
    placements.)
    """
    q = q_sign_at_placement(n_placed=1, stub_value=0.8)
    assert q > 0.5, f'same-player edge flipped the sign: Q={q}'


def test_placement_alternating_edge_flips_sign():
    """R's first placement (idx 0) leads to B: value must be negated."""
    q = q_sign_at_placement(n_placed=0, stub_value=0.8)
    assert q < -0.5, f'alternating edge did not flip the sign: Q={q}'


def test_movement_alternating_edge_flips_sign():
    """Movement phase alternates: child value must be negated."""
    game = WallGoGame(n=7)
    mcts = MCTS(game, StubNNet(0.8), mcts_args(), rng=np.random.default_rng(0))
    board = board_at_placement(4)  # movement phase
    canonical = game.getCanonicalForm(board, -1)  # B moves first

    s = game.stringRepresentation(canonical)
    mcts._search(canonical)
    valids = game.getValidMoves(canonical, 1)
    action = int(np.argmax(valids))
    mcts._search(canonical, forced_action=action)
    assert mcts.Qsa[(s, action)] < -0.5


# ---------------------------------------------------------------------------
# 2. Komi / tiebreak app parity
# ---------------------------------------------------------------------------

def walled_split_board() -> Board:
    """Vertical wall down the middle; R owns left region, B owns right."""
    board = Board(7)
    for y in range(7):
        board.walls_left[y][4] = 1  # wall between x=3 and x=4
    # R stones in left region, B in right
    board.stones[0][0] = 1
    board.stones[6][0] = 1
    board.stones[0][6] = -1
    board.stones[6][6] = -1
    return board


def test_no_komi_equal_score_goes_to_tiebreak():
    """Equal territory must NOT be a P2 win (komi is gone)."""
    board = Board(7)
    # Symmetric: R's stones seal the (0,0) corner cell, B's seal (6,6).
    board.stones[0][1] = 1
    board.stones[1][0] = 1
    board.stones[6][5] = -1
    board.stones[5][6] = -1
    scores = board.get_scores()
    assert scores[1] == scores[-1] == 1
    # Equal score and equal largest region -> draw (komi would say B wins)
    assert board.determine_winner() == 0


def test_one_point_lead_wins():
    """A 1-point lead wins for either side (komi 1.5 flipped this for P1)."""
    board = walled_split_board()
    # Left region (R): x 0-3 => 4 cols * 7 - 2 stones = 26 cells
    # Right region (B): x 4-6 => 3 cols * 7 - 2 stones = 19 cells
    assert board.determine_winner() == 1

    flipped = Board(7)
    flipped.stones = board.stones * -1
    flipped.walls_top = board.walls_top * -1
    flipped.walls_left = board.walls_left * -1
    assert flipped.determine_winner() == -1


# ---------------------------------------------------------------------------
# 3. Blocked-player invariant
# ---------------------------------------------------------------------------

def sealed_b_board() -> Board:
    """All four B stones sealed in corners; R free in the middle."""
    board = Board(7)
    for (y, x), walls in {
        (0, 0): [('left', 0, 1), ('top', 1, 0)],
        (0, 6): [('left', 0, 6), ('top', 1, 6)],
        (6, 0): [('top', 6, 0), ('left', 6, 1)],
        (6, 6): [('top', 6, 6), ('left', 6, 6)],
    }.items():
        board.stones[y][x] = -1
        for kind, wy, wx in walls:
            if kind == 'top':
                board.walls_top[wy][wx] = 1
            else:
                board.walls_left[wy][wx] = 1
    board.stones[3][3] = 1
    board.stones[3][4] = 1
    board.stones[2][3] = 1
    board.stones[2][4] = 1
    return board


def test_blocked_player_implies_game_end():
    """A fully blocked player has all stones sealed, so every region is
    single-colored and the territorial end condition already holds. This is
    why the app's skip loop and the engine's pass-back are unreachable in
    2-player games — but both exist and agree, keeping the engines aligned."""
    board = sealed_b_board()
    assert not board.player_has_actions(-1)
    assert board.player_has_actions(1)
    assert board.check_game_end()

    game = WallGoGame(n=7)
    assert game.getGameEnded(board, 1) == 1  # R owns everything


def test_pass_back_when_opponent_blocked_mid_game():
    """getNextState hands the turn back if the opponent is blocked and the
    game somehow continues (defensive path, unreachable in 2p — see above).
    Verified via getGameEnded consistency instead: both-blocked is terminal."""
    board = sealed_b_board()
    # Seal R too -> nobody can act -> terminal even without empty resolution
    for (y, x) in [(3, 3), (3, 4), (2, 3), (2, 4)]:
        for side, (wy, wx) in {
            'top': (y, x), 'bottom': (y + 1, x),
            'left': (y, x), 'right': (y, x + 1),
        }.items():
            if side in ('top', 'bottom'):
                if 0 <= wy < 7 and board.walls_top[wy][wx] == 0:
                    board.walls_top[wy][wx] = 1
            else:
                if 0 <= wx < 7 and board.walls_left[wy][wx] == 0:
                    board.walls_left[wy][wx] = 1
    assert not board.player_has_actions(1)
    assert not board.player_has_actions(-1)
    game = WallGoGame(n=7)
    assert game.getGameEnded(board, 1) != 0


# ---------------------------------------------------------------------------
# 4. Policy targets are full distributions
# ---------------------------------------------------------------------------

def test_action_prob_temp1_is_distribution():
    game = WallGoGame(n=7)
    mcts = MCTS(game, StubNNet(0.0), mcts_args(numMCTSSims=30),
                rng=np.random.default_rng(1))
    board = board_at_placement(4)
    canonical = game.getCanonicalForm(board, -1)
    pi = mcts.getActionProb(canonical, temp=1, num_sims=30)
    assert abs(pi.sum() - 1.0) < 1e-5
    # Full improved policy: many actions carry probability mass
    assert (pi > 1e-6).sum() > 10, 'temp=1 target collapsed to near one-hot'


def test_episode_stores_full_targets_after_temp_threshold():
    """_run_episode must store distribution targets even past tempThreshold."""
    from alpha_zero.Coach import _run_episode

    game = WallGoGame(n=7)
    args = mcts_args(numMCTSSims=16, tempThreshold=3, playout_cap_prob=1.0)
    examples = _run_episode(game, StubNNet(0.0), args,
                            rng=np.random.default_rng(2))
    assert len(examples) > 10
    late = examples[8:]  # comfortably past tempThreshold=3
    for ex in late:
        pi = ex[1]
        if pi is None:
            continue
        assert (np.asarray(pi) > 1e-6).sum() > 1, \
            'late-move policy target is one-hot'
