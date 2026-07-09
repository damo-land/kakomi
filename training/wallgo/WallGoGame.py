"""
Wall Go Game interface for alpha-zero-general.

Action space (833 total):
  0..48    : placement actions (placement phase only).
             action = y * 7 + x, places a stone at (y, x).
  49..832  : move+wall actions (movement phase only).
             = 4 stones × 49 destinations × 4 wall sides.

Tensor: 10 planes × 7 × 7.
"""

from collections import deque

import numpy as np

from alpha_zero.Game import Game
from wallgo.WallGoLogic import (
    Board,
    create_initial_board,
    free_placement_index,
    is_placement_phase,
    MAX_STEPS,
    STONES_PER_PLAYER,
    WALL_TOP, WALL_BOTTOM, WALL_LEFT, WALL_RIGHT,  # re-exported for callers
)

N = 7
NUM_STONES = STONES_PER_PLAYER  # 4

PLACE_ACTION_COUNT = N * N                          # 49
MOVE_ACTION_COUNT = NUM_STONES * N * N * 4          # 784
ACTION_SIZE = PLACE_ACTION_COUNT + MOVE_ACTION_COUNT  # 833

NUM_PLANES = 17


# -----------------------------------------------------------------------------
# Action encoding
# -----------------------------------------------------------------------------


def encode_place(y: int, x: int) -> int:
    return y * N + x


def decode_place(action: int) -> tuple[int, int]:
    return action // N, action % N


def encode_move(stone_idx: int, dest_y: int, dest_x: int, wall_side: int) -> int:
    return (
        PLACE_ACTION_COUNT
        + stone_idx * (N * N * 4)
        + dest_y * (N * 4)
        + dest_x * 4
        + wall_side
    )


def decode_move(action: int) -> tuple[int, int, int, int]:
    a = action - PLACE_ACTION_COUNT
    wall_side = a % 4
    a //= 4
    dest_x = a % N
    a //= N
    dest_y = a % N
    a //= N
    stone_idx = a
    return stone_idx, dest_y, dest_x, wall_side


def is_place_action(action: int) -> bool:
    return 0 <= action < PLACE_ACTION_COUNT


# Back-compat shims used by older call sites / tests.
def encode_action(stone_idx: int, dest_y: int, dest_x: int, wall_side: int) -> int:
    """Encode a move+wall action (movement phase). For placement, call encode_place."""
    return encode_move(stone_idx, dest_y, dest_x, wall_side)


def decode_action(action: int):
    """Return ('place', y, x) or ('move', stone_idx, dest_y, dest_x, wall_side)."""
    if is_place_action(action):
        y, x = decode_place(action)
        return ('place', y, x)
    return ('move',) + decode_move(action)


# -----------------------------------------------------------------------------
# Tensor encoding
# -----------------------------------------------------------------------------


def _bfs_reachability(board: Board, player: int) -> np.ndarray:
    """BFS distance from nearest stone of `player` to every cell, respecting walls.
    Returns normalized distances (0=stone here, 1=max distance). Unreachable = 1.0."""
    n = board.size
    dist = np.full((n, n), float('inf'), dtype=np.float32)
    queue = deque()

    for y in range(n):
        for x in range(n):
            if board.stones[y][x] == player:
                dist[y][x] = 0.0
                queue.append((x, y, 0))

    while queue:
        cx, cy, d = queue.popleft()
        for dx, dy in [(0, -1), (0, 1), (-1, 0), (1, 0)]:
            nx, ny = cx + dx, cy + dy
            if not board.in_bounds(nx, ny):
                continue
            if board.is_wall_between(cx, cy, nx, ny):
                continue
            if dist[ny][nx] <= d + 1:
                continue
            dist[ny][nx] = d + 1
            queue.append((nx, ny, d + 1))

    # Normalize: 0 = stone, 1 = max or unreachable
    max_dist = dist[dist < float('inf')].max() if np.any(dist < float('inf')) else 1.0
    if max_dist == 0:
        max_dist = 1.0
    result = np.minimum(dist / max_dist, 1.0)
    return result


def _sealed_territory(board: Board, player: int) -> np.ndarray:
    """Binary plane: 1 for cells in fully enclosed regions owned by `player`."""
    n = board.size
    plane = np.zeros((n, n), dtype=np.float32)
    regions = board.flood_regions()
    for cells, border_colors in regions:
        if len(border_colors) == 1 and player in border_colors:
            for (y, x) in cells:
                plane[y][x] = 1.0
    return plane


def _mobility_plane(board: Board, player: int) -> np.ndarray:
    """For each cell with a stone of `player`, encode legal move count (normalized)."""
    n = board.size
    plane = np.zeros((n, n), dtype=np.float32)
    stones = board.get_player_stones(player)
    max_moves = (2 * MAX_STEPS + 1) ** 2  # theoretical max reachable cells
    for (y, x) in stones:
        moves = board.get_legal_moves(x, y)
        plane[y][x] = len(moves) / max_moves
    return plane


def board_to_tensor(board: Board, player: int) -> np.ndarray:
    """
    Convert board state to a 17-plane tensor from `player`'s perspective.

    Planes:
      0:  my stones
      1:  opponent stones
      2:  my wallTop
      3:  opponent wallTop
      4:  my wallLeft
      5:  opponent wallLeft
      6:  board edges (constant 1 on border cells)
      7:  my empty-cell territory
      8:  opponent empty-cell territory
      9:  placement-phase indicator (all 1.0 if placement, else 0.0)
      10: my stone reachability (BFS distance, normalized 0-1)
      11: opponent stone reachability
      12: my sealed territory (fully enclosed, permanent)
      13: opponent sealed territory
      14: my stone mobility (legal move count, normalized)
      15: opponent stone mobility
      16: game progress (turn number / max turns, continuous 0-1)
    """
    n = board.size
    tensor = np.zeros((NUM_PLANES, n, n), dtype=np.float32)

    opp = -player

    # Planes 0-9: same as before
    tensor[0] = (board.stones == player).astype(np.float32)
    tensor[1] = (board.stones == opp).astype(np.float32)

    tensor[2] = (board.walls_top == player).astype(np.float32)
    tensor[3] = (board.walls_top == opp).astype(np.float32)

    tensor[4] = (board.walls_left == player).astype(np.float32)
    tensor[5] = (board.walls_left == opp).astype(np.float32)

    tensor[6][0, :] = 1.0
    tensor[6][n - 1, :] = 1.0
    tensor[6][:, 0] = 1.0
    tensor[6][:, n - 1] = 1.0

    territory = board.get_territory_map()
    for (y, x) in territory.get(player, set()):
        tensor[7][y][x] = 1.0
    for (y, x) in territory.get(opp, set()):
        tensor[8][y][x] = 1.0

    if is_placement_phase(board):
        tensor[9].fill(1.0)

    # Planes 10-11: stone reachability (BFS distance)
    tensor[10] = 1.0 - _bfs_reachability(board, player)   # 1=close, 0=far
    tensor[11] = 1.0 - _bfs_reachability(board, opp)

    # Planes 12-13: sealed territory
    tensor[12] = _sealed_territory(board, player)
    tensor[13] = _sealed_territory(board, opp)

    # Planes 14-15: mobility
    tensor[14] = _mobility_plane(board, player)
    tensor[15] = _mobility_plane(board, opp)

    # Plane 16: game progress
    # Estimate progress from wall count (each turn places 1 wall, max ~80 walls in a game)
    total_walls = int(np.count_nonzero(board.walls_top) + np.count_nonzero(board.walls_left))
    max_walls = 2 * n * (n - 1)  # 84 for 7x7
    tensor[16].fill(min(total_walls / max_walls, 1.0))

    return tensor


# -----------------------------------------------------------------------------
# Symmetry tables — cover both placement and move halves of the action space.
# Stone-index re-mapping for move actions is applied per-board in getSymmetries
# because it depends on the actual stone positions.
# -----------------------------------------------------------------------------


def _build_symmetry_tables():
    n = N

    def identity(y, x): return y, x
    def rot90(y, x): return x, n - 1 - y
    def rot180(y, x): return n - 1 - y, n - 1 - x
    def rot270(y, x): return n - 1 - x, y
    def flip_h(y, x): return y, n - 1 - x
    def flip_v(y, x): return n - 1 - y, x
    def flip_d(y, x): return x, y           # main diagonal
    def flip_ad(y, x): return n - 1 - x, n - 1 - y  # anti-diagonal

    # sides: 0=top, 1=bottom, 2=left, 3=right
    wall_transforms = {
        'identity': {0: 0, 1: 1, 2: 2, 3: 3},
        'rot90':    {0: 3, 1: 2, 2: 0, 3: 1},
        'rot180':   {0: 1, 1: 0, 2: 3, 3: 2},
        'rot270':   {0: 2, 1: 3, 2: 1, 3: 0},
        'flip_h':   {0: 0, 1: 1, 2: 3, 3: 2},
        'flip_v':   {0: 1, 1: 0, 2: 2, 3: 3},
        'flip_d':   {0: 2, 1: 3, 2: 0, 3: 1},
        'flip_ad':  {0: 3, 1: 2, 2: 1, 3: 0},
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

        # Placement actions: (y, x) → (y', x')
        for y in range(n):
            for x in range(n):
                ny, nx = coord_fn(y, x)
                perm[encode_place(y, x)] = encode_place(ny, nx)

        # Move actions: stone_idx preserved in perm; dest and wall side transformed.
        # stone_idx re-indexing is applied at runtime per board.
        for stone_idx in range(NUM_STONES):
            for dy in range(n):
                for dx in range(n):
                    for ws in range(4):
                        nd_y, nd_x = coord_fn(dy, dx)
                        nws = wall_perm[ws]
                        perm[encode_move(stone_idx, dy, dx, ws)] = encode_move(
                            stone_idx, nd_y, nd_x, nws
                        )

        perm_tables.append(perm)

    return perm_tables, symmetries


SYMMETRY_PERMS, SYMMETRY_FNS = _build_symmetry_tables()


# -----------------------------------------------------------------------------
# Placement-phase turn sequencing (canonical view)
#
# free_placement_index (0..3) is the index of the placement that was JUST
# applied. Entry is the canonical next-player sign after that placement:
#   +1 = the same canonical player plays again (i.e. B placing twice in a row)
#   -1 = swap to opponent (standard alternation or movement-phase start)
#
# Derived from placingOrder=[R,B,B,R] in src/utils/board.ts, and
# firstMoverAfterPlacement=B in src/store/gameStore.ts.
# -----------------------------------------------------------------------------

_NEXT_PLAYER_AFTER_PLACEMENT = [-1, +1, -1, -1]


# -----------------------------------------------------------------------------
# Game interface
# -----------------------------------------------------------------------------


class WallGoGame(Game):

    def __init__(self, n: int = 7):
        self.n = n
        self.action_size = ACTION_SIZE

    def getInitBoard(self):
        """Board with the 2 fixed stones per player pre-placed.

        Initial phase is placement — stones count is 4 of 8; the network will
        choose 4 more placements (snake draft R,B,B,R) before movement starts.
        """
        return create_initial_board(self.n)

    def getBoardSize(self):
        return (self.n, self.n)

    def getActionSize(self):
        return self.action_size

    def getNextState(self, board: Board, player: int, action: int):
        b = board.clone()

        if is_place_action(action):
            idx_before = free_placement_index(board)  # 0..3 during placement
            y, x = decode_place(action)
            # Overwrites if somehow a stone was there; getValidMoves prevents that.
            b.stones[y][x] = player
            if idx_before < 0 or idx_before >= len(_NEXT_PLAYER_AFTER_PLACEMENT):
                return b, -player
            next_sign = _NEXT_PLAYER_AFTER_PLACEMENT[idx_before]
            return b, (player if next_sign > 0 else -player)

        # Movement action: move a stone then place a wall on one side of the
        # destination cell.
        stone_idx, dest_y, dest_x, wall_side = decode_move(action)
        stones = b.get_player_stones(player)
        if stone_idx >= len(stones):
            return b, -player

        src_y, src_x = stones[stone_idx]
        b.stones[src_y][src_x] = 0
        b.stones[dest_y][dest_x] = player
        b.place_wall(dest_x, dest_y, wall_side, player)

        # Turn sequencing matches the app (gameStore.advanceTurn):
        # game-end check first, then a blocked opponent passes back.
        # Both blocked is terminal — getGameEnded handles that case.
        if b.check_game_end():
            return b, -player
        if not b.player_has_actions(-player) and b.player_has_actions(player):
            return b, player
        return b, -player

    def getValidMoves(self, board: Board, player: int) -> np.ndarray:
        valids = np.zeros(self.action_size, dtype=np.float32)

        if is_placement_phase(board):
            # During placement, every empty cell is a legal placement.
            empties = board.stones == 0
            for y in range(self.n):
                for x in range(self.n):
                    if empties[y][x]:
                        valids[encode_place(y, x)] = 1.0
            return valids

        # Movement phase
        stones = board.get_player_stones(player)
        for stone_idx, (sy, sx) in enumerate(stones):
            if stone_idx >= NUM_STONES:
                break

            dests = board.get_legal_moves(sx, sy)
            for dest_y, dest_x in dests:
                if dest_y == sy and dest_x == sx:
                    legal_walls = board.get_legal_wall_sides(dest_x, dest_y)
                    for ws in legal_walls:
                        valids[encode_move(stone_idx, dest_y, dest_x, ws)] = 1.0
                else:
                    orig_src = board.stones[sy][sx]
                    orig_dst = board.stones[dest_y][dest_x]
                    board.stones[sy][sx] = 0
                    board.stones[dest_y][dest_x] = player
                    legal_walls = board.get_legal_wall_sides(dest_x, dest_y)
                    for ws in legal_walls:
                        valids[encode_move(stone_idx, dest_y, dest_x, ws)] = 1.0
                    board.stones[sy][sx] = orig_src
                    board.stones[dest_y][dest_x] = orig_dst

        return valids

    def getGameEnded(self, board: Board, player: int):
        """0 if not ended; +1 / -1 if player won/lost; 1e-4 for draw.

        Ends on the territorial condition, or when NO player can act
        (matches gameStore.advanceTurn's all-blocked finish).
        Placement phase never ends the game.
        """
        if is_placement_phase(board):
            return 0
        if not board.check_game_end():
            if board.player_has_actions(1) or board.player_has_actions(-1):
                return 0
        winner = board.determine_winner()
        if winner == 0:
            return 1e-4
        if winner == player:
            return 1
        return -1

    def getCanonicalForm(self, board: Board, player: int) -> Board:
        if player == 1:
            return board
        b = board.clone()
        b.stones = b.stones * -1
        b.walls_top = b.walls_top * -1
        b.walls_left = b.walls_left * -1
        return b

    def getSymmetries(self, board: Board, pi) -> list:
        """Return [(tensor, pi)] for all 8 board symmetries.

        `board` is assumed to be in canonical form (current player = +1) and
        `pi` is a policy vector of length ACTION_SIZE.
        """
        pi = np.array(pi, dtype=np.float64)
        tensor = board_to_tensor(board, 1)
        result = []

        # Current-player stone positions, already in (y, x) row-major order.
        stones_yx = [
            (y, x)
            for y in range(self.n)
            for x in range(self.n)
            if tensor[0][y][x] > 0
        ]

        for sym_idx, (name, coord_fn) in enumerate(SYMMETRY_FNS):
            new_tensor = self._transform_tensor(tensor, coord_fn, name)

            # Stone re-indexing for move actions under this symmetry
            new_stones = [coord_fn(y, x) for (y, x) in stones_yx]
            new_sorted = sorted(range(len(new_stones)), key=lambda i: new_stones[i])
            new_rank = [0] * len(new_stones)
            for rank, orig_idx in enumerate(new_sorted):
                new_rank[orig_idx] = rank

            perm = SYMMETRY_PERMS[sym_idx]
            new_pi = np.zeros_like(pi)

            for action in range(ACTION_SIZE):
                p_val = pi[action]
                if p_val == 0:
                    continue

                if is_place_action(action):
                    new_pi[int(perm[action])] = p_val
                    continue

                # Move action: perm handles dest + wall side, now re-map stone_idx.
                stone_idx = (action - PLACE_ACTION_COUNT) // (N * N * 4)
                perm_action = int(perm[action])
                _, nd_y, nd_x, nws = decode_move(perm_action)
                if 0 <= stone_idx < len(new_rank):
                    mapped_stone = new_rank[stone_idx]
                else:
                    mapped_stone = stone_idx
                if not (0 <= mapped_stone < NUM_STONES):
                    continue  # safety: skip if stone re-indexing produces an invalid index
                new_pi[encode_move(mapped_stone, nd_y, nd_x, nws)] = p_val

            result.append((new_tensor, new_pi.astype(np.float32)))

        return result

    @staticmethod
    def _transform_tensor(tensor: np.ndarray, coord_fn, name: str) -> np.ndarray:
        new_tensor = np.zeros_like(tensor)
        n = tensor.shape[1]

        # Cell-centered planes: transform with coord_fn directly.
        # Planes 0,1 = stones; 6-16 = edges, territory, reachability, sealed, mobility, progress
        for plane in (0, 1, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16):
            for y in range(n):
                for x in range(n):
                    ny, nx = coord_fn(y, x)
                    new_tensor[plane][ny][nx] = tensor[plane][y][x]

        # Wall planes need edge-aware transformation.
        # wallTop[y][x] sits on the boundary between cells (y-1,x) and (y,x).
        # wallLeft[y][x] sits on the boundary between cells (y,x-1) and (y,x).
        # After transformation a horizontal boundary may become vertical and
        # vice versa, so wallTop values can land in wallLeft planes and the
        # grid index must reflect the half-cell offset.

        # wallTop planes (2=my, 3=opp)
        for src, dst_top, dst_left in ((2, 2, 4), (3, 3, 5)):
            for y in range(1, n):  # y=0 is board edge, never player-owned
                for x in range(n):
                    v = tensor[src][y][x]
                    if v == 0:
                        continue
                    a = coord_fn(y - 1, x)
                    b = coord_fn(y, x)
                    if a[1] == b[1]:  # same column → still horizontal → wallTop
                        new_tensor[dst_top][max(a[0], b[0])][a[1]] = v
                    else:             # same row → now vertical → wallLeft
                        new_tensor[dst_left][a[0]][max(a[1], b[1])] = v

        # wallLeft planes (4=my, 5=opp)
        for src, dst_top, dst_left in ((4, 2, 4), (5, 3, 5)):
            for y in range(n):
                for x in range(1, n):  # x=0 is board edge
                    v = tensor[src][y][x]
                    if v == 0:
                        continue
                    a = coord_fn(y, x - 1)
                    b = coord_fn(y, x)
                    if a[1] == b[1]:  # same column → now horizontal → wallTop
                        new_tensor[dst_top][max(a[0], b[0])][a[1]] = v
                    else:             # same row → still vertical → wallLeft
                        new_tensor[dst_left][a[0]][max(a[1], b[1])] = v

        return new_tensor

    def stringRepresentation(self, board: Board) -> bytes:
        """Hashable key for MCTS state caching.

        Raw bytes (147 B on 7×7) — ~47% smaller than the hex-string
        representation and faster to hash. bytes is hashable in Python.

        Stones + walls uniquely determine the state. The total stone count
        also implicitly distinguishes placement-phase from movement-phase
        boards (placement has <8 stones, movement has exactly 8).
        """
        return (
            board.stones.tobytes()
            + board.walls_top.tobytes()
            + board.walls_left.tobytes()
        )
