"""
Full-width minimax analysis — parallelized across all CPU cores.
Evaluates the starting position at increasing depths to check for
first-mover advantage or forced winning strategy.
"""

import numpy as np
import time
import os
import multiprocessing as mp
from wallgo.WallGoGame import WallGoGame

NUM_WORKERS = max(os.cpu_count() - 2, 4)


def _evaluate_action(args):
    """Evaluate one root action via full-width minimax. Runs in worker process."""
    board_stones, board_walls_top, board_walls_left, size, action, depth = args
    from wallgo.WallGoLogic import Board
    from wallgo.WallGoGame import WallGoGame
    import numpy as np

    game = WallGoGame(n=size)
    board = Board(size)
    board.stones = np.frombuffer(board_stones, dtype=np.int8).reshape(size, size).copy()
    board.walls_top = np.frombuffer(board_walls_top, dtype=np.int8).reshape(size, size).copy()
    board.walls_left = np.frombuffer(board_walls_left, dtype=np.int8).reshape(size, size).copy()

    nb, np_ = game.getNextState(board, 1, action)
    nodes = [0]
    score = -_minimax(game, nb, np_, depth - 1, -float('inf'), float('inf'), nodes)
    return action, score, nodes[0]


def _minimax(game, board, player, depth, alpha, beta, nodes):
    nodes[0] += 1
    ended = game.getGameEnded(board, 1)
    if ended != 0:
        return ended * 1000
    if depth == 0:
        return _evaluate(board, 1)

    canon = game.getCanonicalForm(board, player)
    valids = game.getValidMoves(canon, 1)
    valid_actions = np.where(valids > 0)[0]
    if len(valid_actions) == 0:
        return _evaluate(board, 1)

    best = -float('inf')
    for a in valid_actions:
        nb, np_ = game.getNextState(canon, 1, a)
        if player == -1:
            nb = game.getCanonicalForm(nb, -1)
            np_ = -np_
        val = -_minimax(game, nb, np_, depth - 1, -beta, -alpha, nodes)
        if val > best:
            best = val
        if best > alpha:
            alpha = best
        if alpha >= beta:
            break
    return best


def _evaluate(board, player):
    scores = board.get_scores()
    my_t = scores.get(player, 0)
    opp_t = scores.get(-player, 0)
    stones_my = board.get_player_stones(player)
    stones_opp = board.get_player_stones(-player)
    mob_my = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in stones_my)
    mob_opp = sum(len(board.get_legal_moves(sx, sy)) for sy, sx in stones_opp)
    return (my_t - opp_t) * 10 + (mob_my - mob_opp)


def evaluate_position(game, board, depth, pool):
    """Evaluate a position using parallel full-width minimax.
    Returns (best_score, best_action, total_nodes)."""
    valids = game.getValidMoves(board, 1)
    valid_actions = np.where(valids > 0)[0]

    board_data = (
        board.stones.tobytes(),
        board.walls_top.tobytes(),
        board.walls_left.tobytes(),
        board.size,
    )

    tasks = [(*board_data, int(a), depth) for a in valid_actions]
    results = pool.map(_evaluate_action, tasks)

    total_nodes = sum(r[2] for r in results)
    best = max(results, key=lambda x: x[1])
    return best[1], best[0], total_nodes, len(valid_actions)


def play_one(game, depth, pool):
    """Play a full game with both sides using parallel full-width minimax."""
    board = game.getInitBoard()
    player = 1
    moves = 0
    while moves < 200:
        moves += 1
        canon = game.getCanonicalForm(board, player)
        valids = game.getValidMoves(canon, 1)
        valid_actions = np.where(valids > 0)[0]

        board_data = (
            canon.stones.tobytes(),
            canon.walls_top.tobytes(),
            canon.walls_left.tobytes(),
            canon.size,
        )
        tasks = [(*board_data, int(a), depth) for a in valid_actions]
        results = pool.map(_evaluate_action, tasks)
        best_action = max(results, key=lambda x: x[1])[0]

        board, player = game.getNextState(board, player, best_action)
        r = game.getGameEnded(board, player)
        if r != 0:
            break
    winner = board.determine_winner()
    s = board.get_scores()
    return moves, winner, s.get(1, 0), s.get(-1, 0)


if __name__ == '__main__':
    game = WallGoGame(n=7)
    ctx = mp.get_context('spawn')

    print("=" * 70, flush=True)
    print(f"WALL GO POSITION ANALYSIS ({NUM_WORKERS} cores)", flush=True)
    print("=" * 70, flush=True)

    with ctx.Pool(NUM_WORKERS) as pool:

        # Part 1: Evaluate starting position at increasing depths
        # This is the key experiment — does the minimax value converge
        # to one side as depth increases?
        print("\n--- Starting position evaluation at increasing depths ---", flush=True)
        print("Positive = P1 advantage, Negative = P2 advantage", flush=True)
        print(f"{'Depth':>5} {'Value':>8} {'Best move':>10} {'Nodes':>12} {'Time':>8}", flush=True)

        board = game.getInitBoard()
        canon = game.getCanonicalForm(board, 1)

        for depth in range(1, 9):
            t0 = time.time()
            value, best_action, nodes, n_actions = evaluate_position(
                game, canon, depth, pool
            )
            elapsed = time.time() - t0
            print(
                f"  {depth:>3}   {value:>+8.1f}   action={best_action:>4d}   "
                f"{nodes:>12,}   {elapsed:>7.1f}s",
                flush=True,
            )
            # Stop if a single depth takes more than 12 hours
            if elapsed > 43200:
                print("  (stopping — exceeded 12h for one depth)", flush=True)
                break

        # Part 2: Full game at depth 5
        print("\n--- Full game: D5 vs D5 (full-width, all moves) ---", flush=True)
        t0 = time.time()
        mv, w, s1, s2 = play_one(game, 5, pool)
        elapsed = time.time() - t0
        wstr = 'P1' if w == 1 else 'P2' if w == -1 else 'Draw'
        print(f"  {mv:2d}mv {elapsed:8.1f}s | {wstr} | P1={s1:2d} P2={s2:2d}+komi", flush=True)

        # Part 3: Full-width vs 8-cap at depth 5
        print("\n--- Full-width D5 vs 8-cap D5 ---", flush=True)
        from wallgo.WallGoPlayers import MinimaxPlayer

        for label, p1_full, p2_full in [
            ("Full(P1) vs 8cap(P2)", True, False),
            ("8cap(P1) vs Full(P2)", False, True),
        ]:
            t0 = time.time()
            board = game.getInitBoard()
            player = 1
            moves = 0
            p_8cap = MinimaxPlayer(game, depth=5)

            while moves < 200:
                moves += 1
                canon = game.getCanonicalForm(board, player)

                use_full = (player == 1 and p1_full) or (player == -1 and p2_full)
                if use_full:
                    valids = game.getValidMoves(canon, 1)
                    valid_actions = np.where(valids > 0)[0]
                    board_data = (
                        canon.stones.tobytes(),
                        canon.walls_top.tobytes(),
                        canon.walls_left.tobytes(),
                        canon.size,
                    )
                    tasks = [(*board_data, int(a), 5) for a in valid_actions]
                    results = pool.map(_evaluate_action, tasks)
                    action = max(results, key=lambda x: x[1])[0]
                else:
                    action = p_8cap.play(canon)

                board, player = game.getNextState(board, player, action)
                r = game.getGameEnded(board, player)
                if r != 0:
                    break

            elapsed = time.time() - t0
            winner = board.determine_winner()
            s = board.get_scores()
            s1, s2 = s.get(1, 0), s.get(-1, 0)
            wstr = label.split('(')[0].strip()
            if winner == 1:
                wstr = label.split(' vs ')[0]
            elif winner == -1:
                wstr = label.split(' vs ')[1]
            else:
                wstr = 'Draw'
            print(f"  {label}: {moves:2d}mv {elapsed:8.1f}s | {wstr} | P1={s1:2d} P2={s2:2d}+k", flush=True)

    print("\n" + "=" * 70, flush=True)
    print("ANALYSIS COMPLETE", flush=True)
    print("=" * 70, flush=True)
