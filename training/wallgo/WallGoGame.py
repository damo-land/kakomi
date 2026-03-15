"""
Wall Go Game interface for alpha-zero-general.

Action space: 784 = 4 stones × 49 destinations × 4 wall sides
Board tensor: 9 feature planes of 7×7
"""

import numpy as np
from alpha_zero.Game import Game
from wallgo.WallGoLogic import Board, create_initial_board, WALL_TOP, WALL_BOTTOM, WALL_LEFT, WALL_RIGHT

N = 7
NUM_STONES = 4
ACTION_SIZE = NUM_STONES * N * N * 4  # 784


def encode_action(stone_idx: int, dest_y: int, dest_x: int, wall_side: int) -> int:
    return stone_idx * (N * N * 4) + dest_y * (N * 4) + dest_x * 4 + wall_side


def decode_action(action: int) -> tuple[int, int, int, int]:
    wall_side = action % 4
    action //= 4
    dest_x = action % N
    action //= N
    dest_y = action % N
    action //= N
    stone_idx = action
    return stone_idx, dest_y, dest_x, wall_side


def board_to_tensor(board: Board, player: int) -> np.ndarray:
    """
    Convert board state to 9-plane tensor from player's perspective.

    Planes:
    0: current player stones
    1: opponent stones
    2: current player wallTop
    3: opponent wallTop
    4: current player wallLeft
    5: opponent wallLeft
    6: board edges (constant)
    7: current player territory
    8: opponent territory
    """
    n = board.size
    tensor = np.zeros((9, n, n), dtype=np.float32)

    opp = -player

    # Planes 0-1: stones
    tensor[0] = (board.stones == player).astype(np.float32)
    tensor[1] = (board.stones == opp).astype(np.float32)

    # Planes 2-3: wallTop
    tensor[2] = (board.walls_top == player).astype(np.float32)
    tensor[3] = (board.walls_top == opp).astype(np.float32)

    # Planes 4-5: wallLeft
    tensor[4] = (board.walls_left == player).astype(np.float32)
    tensor[5] = (board.walls_left == opp).astype(np.float32)

    # Plane 6: board edges (cells that border the grid boundary)
    for y in range(n):
        for x in range(n):
            if x == 0 or x == n - 1 or y == 0 or y == n - 1:
                tensor[6][y][x] = 1.0

    # Planes 7-8: territory
    territory = board.get_territory_map()
    for (y, x) in territory.get(player, set()):
        tensor[7][y][x] = 1.0
    for (y, x) in territory.get(opp, set()):
        tensor[8][y][x] = 1.0

    return tensor


# Precompute symmetry permutation tables for the action space
def _build_symmetry_tables():
    """
    Build permutation tables for the 8 symmetries of a 7×7 board.

    Each symmetry transforms:
    1. Coordinates (y, x) → (y', x')
    2. Wall sides: rotation may swap top↔left etc.
    3. Stone ordering: re-sorted by (y, x) after transformation

    Returns list of 8 permutation arrays of shape (784,).
    """
    n = N

    # The 8 symmetries as coordinate transforms (y, x) → (y', x')
    # and wall side permutations
    def identity(y, x):
        return y, x

    def rot90(y, x):
        return x, n - 1 - y

    def rot180(y, x):
        return n - 1 - y, n - 1 - x

    def rot270(y, x):
        return n - 1 - x, y

    def flip_h(y, x):
        return y, n - 1 - x

    def flip_v(y, x):
        return n - 1 - y, x

    def flip_d(y, x):  # main diagonal
        return x, y

    def flip_ad(y, x):  # anti-diagonal
        return n - 1 - x, n - 1 - y

    # Wall side transforms under each symmetry
    # sides: 0=top, 1=bottom, 2=left, 3=right
    wall_transforms = {
        'identity': {0: 0, 1: 1, 2: 2, 3: 3},
        'rot90': {0: 3, 1: 2, 2: 0, 3: 1},      # top→right, bottom→left, left→top, right→bottom
        'rot180': {0: 1, 1: 0, 2: 3, 3: 2},      # top→bottom, left→right
        'rot270': {0: 2, 1: 3, 2: 1, 3: 0},      # top→left, bottom→right, left→bottom, right→top
        'flip_h': {0: 0, 1: 1, 2: 3, 3: 2},      # left↔right
        'flip_v': {0: 1, 1: 0, 2: 2, 3: 3},      # top↔bottom
        'flip_d': {0: 2, 1: 3, 2: 0, 3: 1},      # top↔left, bottom↔right
        'flip_ad': {0: 3, 1: 2, 2: 1, 3: 0},     # top↔right, bottom↔left
    }

    symmetries = [
        ('identity', identity),
        ('rot90', rot90),
        ('rot180', rot180),
        ('rot270', rot270),
        ('flip_h', flip_h),
        ('flip_v', flip_v),
        ('flip_d', flip_d),
        ('flip_ad', flip_ad),
    ]

    perm_tables = []

    for name, coord_fn in symmetries:
        wall_perm = wall_transforms[name]
        perm = np.zeros(ACTION_SIZE, dtype=np.int32)

        for action in range(ACTION_SIZE):
            stone_idx, dest_y, dest_x, wall_side = decode_action(action)

            # Transform destination coordinates
            new_dest_y, new_dest_x = coord_fn(dest_y, dest_x)

            # Transform wall side
            new_wall_side = wall_perm[wall_side]

            # Stone index stays the same in the permutation —
            # but stones will be re-sorted by (y,x) after board transform.
            # We handle this by building the permutation at the board level,
            # not at the action level for stone_idx.
            # For simplicity, keep stone_idx fixed in the permutation.
            # The getSymmetries method will handle stone re-indexing.
            perm[action] = encode_action(stone_idx, new_dest_y, new_dest_x, new_wall_side)

        perm_tables.append(perm)

    return perm_tables, symmetries


SYMMETRY_PERMS, SYMMETRY_FNS = _build_symmetry_tables()


class WallGoGame(Game):

    def __init__(self, n=7):
        self.n = n
        self.action_size = ACTION_SIZE

    def getInitBoard(self):
        """Return initial board with fixed 2-player stone placement."""
        return create_initial_board(self.n)

    def getBoardSize(self):
        return (self.n, self.n)

    def getActionSize(self):
        return self.action_size

    def getNextState(self, board: Board, player: int, action: int):
        """Apply action and return (new_board, next_player)."""
        b = board.clone()
        stone_idx, dest_y, dest_x, wall_side = decode_action(action)

        stones = b.get_player_stones(player)
        if stone_idx >= len(stones):
            # Invalid stone index — shouldn't happen with valid moves
            return b, -player

        src_y, src_x = stones[stone_idx]

        # Move stone
        b.stones[src_y][src_x] = 0
        b.stones[dest_y][dest_x] = player

        # Place wall
        b.place_wall(dest_x, dest_y, wall_side, player)

        return b, -player

    def getValidMoves(self, board: Board, player: int) -> np.ndarray:
        """Return binary mask of valid actions."""
        valids = np.zeros(self.action_size, dtype=np.float32)
        stones = board.get_player_stones(player)

        for stone_idx, (sy, sx) in enumerate(stones):
            if stone_idx >= NUM_STONES:
                break

            # Get legal destinations via BFS
            dests = board.get_legal_moves(sx, sy)

            for dest_y, dest_x in dests:
                if dest_y == sy and dest_x == sx:
                    # Stay in place — check walls at current position
                    legal_walls = board.get_legal_wall_sides(dest_x, dest_y)
                    for ws in legal_walls:
                        valids[encode_action(stone_idx, dest_y, dest_x, ws)] = 1
                else:
                    # Simulate move to get legal walls at destination
                    orig_src = board.stones[sy][sx]
                    orig_dst = board.stones[dest_y][dest_x]
                    board.stones[sy][sx] = 0
                    board.stones[dest_y][dest_x] = player

                    legal_walls = board.get_legal_wall_sides(dest_x, dest_y)
                    for ws in legal_walls:
                        valids[encode_action(stone_idx, dest_y, dest_x, ws)] = 1

                    # Restore
                    board.stones[sy][sx] = orig_src
                    board.stones[dest_y][dest_x] = orig_dst

        return valids

    def getGameEnded(self, board: Board, player: int):
        """
        Return 0 if not ended. +1 if player won, -1 if lost, 1e-4 for draw.
        """
        if not board.check_game_end():
            return 0

        winner = board.determine_winner()
        if winner == 0:
            return 1e-4  # draw
        if winner == player:
            return 1
        return -1

    def getCanonicalForm(self, board: Board, player: int) -> Board:
        """Return board from player's perspective (player is always +1)."""
        if player == 1:
            return board

        b = board.clone()
        # Swap stone ownership
        b.stones = b.stones * -1
        # Swap wall ownership
        b.walls_top = b.walls_top * -1
        b.walls_left = b.walls_left * -1
        return b

    def getSymmetries(self, board: Board, pi) -> list:
        """Return list of (board_tensor, pi) pairs for all 8 symmetries."""
        pi = np.array(pi)
        tensor = board_to_tensor(board, 1)  # canonical form assumed
        result = []

        for sym_idx, (name, coord_fn) in enumerate(SYMMETRY_FNS):
            perm = SYMMETRY_PERMS[sym_idx]

            # Transform board tensor planes
            new_tensor = np.zeros_like(tensor)
            for plane in range(9):
                for y in range(self.n):
                    for x in range(self.n):
                        ny, nx = coord_fn(y, x)
                        new_tensor[plane][ny][nx] = tensor[plane][y][x]

            # For wall planes (2-5), we need to handle the wallTop/wallLeft swap
            # under rotations that swap axes.
            if name in ('rot90', 'rot270', 'flip_d', 'flip_ad'):
                # Swap wallTop planes (2,3) with wallLeft planes (4,5)
                new_tensor[2], new_tensor[4] = new_tensor[4].copy(), new_tensor[2].copy()
                new_tensor[3], new_tensor[5] = new_tensor[5].copy(), new_tensor[3].copy()

            # Transform policy vector
            # Need to handle stone re-indexing: after transform, stones
            # are at different positions and need to be re-sorted by (y,x)
            new_pi = np.zeros_like(pi)

            # Get original stone positions and transform them
            stones_yx = []
            for y in range(self.n):
                for x in range(self.n):
                    if tensor[0][y][x] > 0:  # current player stone
                        stones_yx.append((y, x))

            # Transform stone positions
            new_stones = []
            for y, x in stones_yx:
                ny, nx = coord_fn(y, x)
                new_stones.append((ny, nx))

            # Build mapping from old stone index to new stone index
            old_sorted = sorted(range(len(stones_yx)), key=lambda i: stones_yx[i])
            new_sorted = sorted(range(len(new_stones)), key=lambda i: new_stones[i])

            # old_sorted[i] is the old stone at rank i (by y,x)
            # new_sorted[i] is the new stone at rank i (by y,x)
            # We need: for old rank j, what is new rank?
            old_rank = {old_sorted[i]: i for i in range(len(old_sorted))}
            new_rank = {new_sorted[i]: i for i in range(len(new_sorted))}

            # For each original action, find the transformed action
            for action in range(ACTION_SIZE):
                if pi[action] > 0:
                    stone_idx, _, _, _ = decode_action(action)

                    # Transform dest and wall side via perm table
                    transformed = perm[action]
                    _, new_dy, new_dx, new_ws = decode_action(transformed)

                    if stone_idx < len(stones_yx):
                        # Re-index stone based on new sorted order
                        rank_in_old = old_rank.get(stone_idx, stone_idx)
                        new_stone_at_rank = new_sorted[rank_in_old] if rank_in_old < len(new_sorted) else stone_idx
                        new_stone_rank = new_rank.get(new_stone_at_rank, stone_idx)
                    else:
                        # Stone index beyond actual stones — keep unchanged
                        new_stone_rank = stone_idx

                    new_action = encode_action(new_stone_rank, new_dy, new_dx, new_ws)
                    new_pi[new_action] = pi[action]

            result.append((new_tensor, list(new_pi)))

        return result

    def stringRepresentation(self, board: Board) -> str:
        """Return hashable string representation for MCTS caching."""
        return (
            board.stones.tobytes() +
            board.walls_top.tobytes() +
            board.walls_left.tobytes()
        ).hex()
