"""
C++ native engine parity check — replays the same traces used by the TS
validator through wallgo_native, comparing against the Python engine at
every step:

  - board state bytes (stringRepresentation)
  - 833-action valid mask
  - check_game_end / determine_winner
  - input tensor planes (boardToTensor vs board_to_tensor)

Run: PYTHONPATH=native/build .venv/bin/python parity/check_native.py
"""

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'native' / 'build'))

import wallgo_native as wn  # noqa: E402

from wallgo.WallGoLogic import Board, create_initial_board  # noqa: E402
from wallgo.WallGoGame import (  # noqa: E402
    WallGoGame, board_to_tensor, encode_place, encode_move,
)

SIDE_NAMES = ['top', 'bottom', 'left', 'right']
NAME_PLAYER = {'R': 1, 'B': -1}


def py_board_from_strings(bs: dict) -> Board:
    b = Board(7)
    for i, ch in enumerate(bs['stones']):
        if ch != '.':
            b.stones[i // 7][i % 7] = NAME_PLAYER[ch]
    for i, ch in enumerate(bs['walls_top']):
        if ch != '.':
            b.walls_top[i // 7][i % 7] = NAME_PLAYER[ch]
    for i, ch in enumerate(bs['walls_left']):
        if ch != '.':
            b.walls_left[i // 7][i % 7] = NAME_PLAYER[ch]
    return b


def action_to_index(action: str, py_board: Board, player: int) -> int:
    if action.startswith('P '):
        y, x = map(int, action[2:].split(','))
        return encode_place(y, x)
    _, coords, side = action.split(' ')
    frm, to = coords.split('->')
    fy, fx = map(int, frm.split(','))
    ty, tx = map(int, to.split(','))
    stones = py_board.get_player_stones(player)
    stone_idx = stones.index((fy, fx))
    return encode_move(stone_idx, ty, tx, SIDE_NAMES.index(side))


def main():
    trace_path = Path(__file__).resolve().parent / 'traces.json'
    with open(trace_path) as f:
        data = json.load(f)

    py_game = WallGoGame(n=7)
    cpp_game = wn.WallGoGame()

    counts = {'state': 0, 'valid': 0, 'ended': 0, 'winner': 0, 'tensor': 0}
    samples = []
    steps = 0

    for game in data['games']:
        # Drive BOTH engines forward by applying the trace actions.
        py_b = create_initial_board(7)
        cpp_b = wn.create_initial_board()

        for si, step in enumerate(game['steps']):
            steps += 1
            player = NAME_PLAYER[step['player']]
            a = action_to_index(step['action'], py_b, player)

            # valid masks on board BEFORE the action
            pv = py_game.getValidMoves(py_b, player)
            cv = np.array(cpp_game.getValidMoves(cpp_b, player))
            if not np.array_equal(pv, cv):
                counts['valid'] += 1
                if len(samples) < 5:
                    samples.append(f'valid seed={game["seed"]} step={si}')

            # input tensors on board before action
            pt = board_to_tensor(py_b, player)
            ct = np.array(cpp_game.boardToTensor(cpp_b, player)).reshape(pt.shape)
            if not np.allclose(pt, ct, atol=1e-5):
                counts['tensor'] += 1
                if len(samples) < 5:
                    planes = np.where(~np.all(np.isclose(pt, ct, atol=1e-5), axis=(1, 2)))[0]
                    samples.append(f'tensor seed={game["seed"]} step={si} planes={planes.tolist()}')

            # apply
            py_b, _ = py_game.getNextState(py_b, player, a)
            cpp_b, _ = cpp_game.getNextState(cpp_b, player, a)

            # state bytes
            if py_game.stringRepresentation(py_b) != bytes(cpp_game.stringRepresentation(cpp_b)):
                counts['state'] += 1
                if len(samples) < 5:
                    samples.append(f'state seed={game["seed"]} step={si} action={step["action"]}')

            # end + winner on board after action
            p_end = py_b.check_game_end()
            c_end = cpp_b.check_game_end()
            if p_end != c_end:
                counts['ended'] += 1
                if len(samples) < 5:
                    samples.append(f'ended seed={game["seed"]} step={si} py={p_end} cpp={c_end}')
            elif p_end:
                pw = py_b.determine_winner()
                cw = cpp_b.determine_winner()
                if pw != cw:
                    counts['winner'] += 1
                    if len(samples) < 5:
                        samples.append(f'winner seed={game["seed"]} step={si} py={pw} cpp={cw}')

    print(f'checked {steps} steps across {len(data["games"])} games')
    failed = False
    for cat, n in counts.items():
        status = 'OK' if n == 0 else 'MISMATCH'
        if n:
            failed = True
        print(f'  {cat:8s} {status}  ({n})')
    for s in samples:
        print(f'      {s}')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
