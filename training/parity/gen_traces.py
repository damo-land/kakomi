"""
Parity trace generator — plays seeded random games with the Python training
engine and dumps per-step JSON traces for cross-validation against the
TypeScript app engine (scripts/parity-check.ts) and the C++ native engine.

Each step is self-contained (board_before included), so a single divergence
does not cascade into noise for later steps.

Turn sequencing follows the APP semantics (src/store/gameStore.ts):
  placement: placingOrder R,B,B,R then first mover = B
  movement:  apply action -> checkGameEnd -> winner
             else alternate, skip blocked players, all blocked -> end

Usage:
    .venv/bin/python parity/gen_traces.py --games 200 --out parity/traces.json
"""

import argparse
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from wallgo.WallGoLogic import (  # noqa: E402
    Board,
    create_initial_board,
    is_placement_phase,
    PLACEMENT_ORDER_2P,
    FIRST_MOVER_AFTER_PLACEMENT_2P,
    FIXED_PER_PLAYER,
)
from wallgo.WallGoGame import (  # noqa: E402
    WallGoGame, decode_move, is_place_action, decode_place, encode_move,
)

MAX_STEPS_PER_GAME = 300

SIDE_NAMES = ['top', 'bottom', 'left', 'right']
PLAYER_NAME = {1: 'R', -1: 'B'}


def board_to_strings(board: Board) -> dict:
    def grid(arr):
        return ''.join(
            PLAYER_NAME.get(int(arr[y][x]), '.')
            for y in range(board.size) for x in range(board.size)
        )
    return {
        'stones': grid(board.stones),
        'walls_top': grid(board.walls_top),
        'walls_left': grid(board.walls_left),
    }


def canonical_actions(game: WallGoGame, board: Board, player: int) -> list[str]:
    """Decode the 833-action valid mask into engine-independent strings."""
    valids = game.getValidMoves(board, player)
    stones = board.get_player_stones(player)  # row-major (y, x)
    out = []
    for a in range(len(valids)):
        if not valids[a]:
            continue
        if is_place_action(a):
            y, x = decode_place(a)
            out.append(f'P {y},{x}')
        else:
            si, dy, dx, ws = decode_move(a)
            sy, sx = stones[si]
            out.append(f'M {sy},{sx}->{dy},{dx} {SIDE_NAMES[ws]}')
    return sorted(out)


def winner_name(board: Board) -> str:
    w = board.determine_winner()  # engine default komi — parity target
    if w == 0:
        return 'draw'
    return PLAYER_NAME[w]


def next_player_app_semantics(board: Board, mover: int) -> tuple[str | None, bool, str | None]:
    """Return (next_player, ended, winner) following gameStore.advanceTurn.

    Placement sequencing handled by caller; this is movement-phase only.
    """
    if board.check_game_end():
        return None, True, winner_name(board)

    nxt = -mover
    checked = 0
    while not board.player_has_actions(nxt) and checked < 2:
        nxt = -nxt
        checked += 1
    if checked >= 2:
        return None, True, winner_name(board)
    return PLAYER_NAME[nxt], False, None


def play_game(seed: int) -> dict:
    rng = random.Random(seed)
    game = WallGoGame(n=7)
    board = create_initial_board(7)
    steps = []

    # ---- placement phase (app: placingOrder, no end checks) ----
    place_idx = 0
    while is_placement_phase(board):
        player = PLACEMENT_ORDER_2P[place_idx]
        valid = canonical_actions(game, board, player)
        action = rng.choice(valid)
        _, ys, xs = action.replace(',', ' ').split()
        y, x = int(ys), int(xs)

        before = board_to_strings(board)
        board.stones[y][x] = player
        place_idx += 1

        if place_idx >= len(PLACEMENT_ORDER_2P):
            nxt = PLAYER_NAME[FIRST_MOVER_AFTER_PLACEMENT_2P]
        else:
            nxt = PLAYER_NAME[PLACEMENT_ORDER_2P[place_idx]]

        steps.append({
            'phase': 'placing',
            'player': PLAYER_NAME[player],
            'board_before': before,
            'valid': valid,
            'action': action,
            'board_after': board_to_strings(board),
            'ended': False,
            'winner': None,
            'next_player': nxt,
        })

    # ---- movement phase ----
    mover = FIRST_MOVER_AFTER_PLACEMENT_2P
    truncated = False
    for _ in range(MAX_STEPS_PER_GAME):
        valid = canonical_actions(game, board, mover)
        if not valid:
            # Should be unreachable: sequencing skips blocked players.
            raise RuntimeError(f'blocked mover reached in seed {seed}')
        action = rng.choice(valid)

        # Decode canonical move string: "M fy,fx->ty,tx side"
        _, coords, side = action.split(' ')
        frm_part, to_part = coords.split('->')
        fy, fx = map(int, frm_part.split(','))
        ty, tx = map(int, to_part.split(','))
        ws = SIDE_NAMES.index(side)

        before = board_to_strings(board)
        stones = board.get_player_stones(mover)
        action_idx = encode_move(stones.index((fy, fx)), ty, tx, ws)
        engine_board, engine_next = game.getNextState(board, mover, action_idx)
        board.stones[fy][fx] = 0
        board.stones[ty][tx] = mover
        board.place_wall(tx, ty, ws, mover)

        nxt, ended, winner = next_player_app_semantics(board, mover)

        # Engine sequencing must agree with the app-semantics driver:
        # pass-back when the opponent is blocked, terminal on end/all-blocked.
        engine_r = game.getGameEnded(engine_board, mover)
        engine_ended = engine_r != 0
        if engine_ended != ended:
            raise RuntimeError(
                f'engine ended={engine_ended} vs app {ended} (seed {seed})')
        if ended:
            if engine_r == 1:
                engine_winner = PLAYER_NAME[mover]
            elif engine_r == -1:
                engine_winner = PLAYER_NAME[-mover]
            else:
                engine_winner = 'draw'
            if engine_winner != winner:
                raise RuntimeError(
                    f'engine winner={engine_winner} vs app {winner} (seed {seed})')
        elif PLAYER_NAME[engine_next] != nxt:
            raise RuntimeError(
                f'engine next={PLAYER_NAME[engine_next]} vs app {nxt} (seed {seed})')

        steps.append({
            'phase': 'moving',
            'player': PLAYER_NAME[mover],
            'board_before': before,
            'valid': valid,
            'action': action,
            'board_after': board_to_strings(board),
            'ended': ended,
            'winner': winner,
            'next_player': nxt,
        })

        if ended:
            break
        mover = 1 if nxt == 'R' else -1
    else:
        truncated = True

    return {'seed': seed, 'truncated': truncated, 'steps': steps}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--games', type=int, default=200)
    ap.add_argument('--out', type=str, default='parity/traces.json')
    args = ap.parse_args()

    games = []
    for seed in range(args.games):
        games.append(play_game(seed))

    n_steps = sum(len(g['steps']) for g in games)
    n_trunc = sum(g['truncated'] for g in games)
    out_path = Path(__file__).resolve().parents[1] / args.out
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, 'w') as f:
        json.dump({'games': games}, f)
    print(f'wrote {len(games)} games, {n_steps} steps ({n_trunc} truncated) -> {out_path}')


if __name__ == '__main__':
    main()
