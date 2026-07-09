"""
Wall Go game logic — Python port of the TypeScript implementation.

Board uses numpy arrays with +1/-1 encoding for 2-player AlphaZero training.
Player 1 = +1, Player 2 = -1.

Rules (must match src/utils/*.ts):
- 2 players, 4 stones each. 2 are pre-placed as fixed positions; the other 2
  per player are placed during a snake-draft placement phase before movement.
- On 7x7: fixed positions are R=(1,1),(5,5) and B=(5,1),(1,5).
- Placement order (free stones, 2-player): R, B, B, R. Any empty cell is
  a legal placement.
- After placement, the player who did NOT place last moves first in the
  movement phase.
- Each movement turn: pick a stone → BFS move 0-2 steps → place a wall on
  one of the four sides of the destination cell.
- Territory: flood-fill empty regions bordered by a single player's stones.
- Game ends when every empty cell is resolved (owned or sealed neutral)
  AND no player can still cross into non-own territory.
"""

import numpy as np
from collections import deque

STONES_PER_PLAYER = 4
FIXED_PER_PLAYER = 2
FREE_PER_PLAYER = STONES_PER_PLAYER - FIXED_PER_PLAYER
MAX_STEPS = 2

DIRECTIONS = [(0, -1), (0, 1), (-1, 0), (1, 0)]  # up, down, left, right

# Wall sides indexed 0-3
WALL_TOP = 0
WALL_BOTTOM = 1
WALL_LEFT = 2
WALL_RIGHT = 3


class Board:
    """
    Game board for Wall Go.

    stones[y][x]: 0=empty, +1=player1, -1=player2
    walls_top[y][x]: wall on top edge of cell (y,x). 0=none, +1=p1, -1=p2
    walls_left[y][x]: wall on left edge of cell (y,x). 0=none, +1=p1, -1=p2
    """

    __slots__ = ('size', 'stones', 'walls_top', 'walls_left')

    def __init__(self, size: int = 7):
        self.size = size
        self.stones = np.zeros((size, size), dtype=np.int8)
        self.walls_top = np.zeros((size, size), dtype=np.int8)
        self.walls_left = np.zeros((size, size), dtype=np.int8)

    def clone(self) -> 'Board':
        b = Board.__new__(Board)
        b.size = self.size
        b.stones = self.stones.copy()
        b.walls_top = self.walls_top.copy()
        b.walls_left = self.walls_left.copy()
        return b

    def in_bounds(self, x: int, y: int) -> bool:
        return 0 <= x < self.size and 0 <= y < self.size

    def get_player_stones(self, player: int) -> list[tuple[int, int]]:
        """Return stone positions sorted by (y, x) for deterministic ordering."""
        positions = list(zip(*np.where(self.stones == player)))
        return positions  # list of (y, x)

    def stone_count(self, player: int | None = None) -> int:
        """Total stones on the board, or stones owned by a specific player."""
        if player is None:
            return int(np.count_nonzero(self.stones))
        return int(np.count_nonzero(self.stones == player))

    def is_wall_between(self, from_x: int, from_y: int, to_x: int, to_y: int) -> bool:
        """Check if a wall blocks movement between adjacent cells."""
        dx = to_x - from_x
        dy = to_y - from_y

        if dx == 1 and dy == 0:  # moving right
            return self.walls_left[to_y][to_x] != 0
        if dx == -1 and dy == 0:  # moving left
            return self.walls_left[from_y][from_x] != 0
        if dx == 0 and dy == 1:  # moving down
            return self.walls_top[to_y][to_x] != 0
        if dx == 0 and dy == -1:  # moving up
            return self.walls_top[from_y][from_x] != 0

        return False

    def is_wall_occupied(self, x: int, y: int, side: int) -> bool:
        """Check if a wall position is already occupied or is a board edge."""
        n = self.size

        if side == WALL_TOP:
            if y == 0:
                return True
            return self.walls_top[y][x] != 0
        elif side == WALL_BOTTOM:
            if y == n - 1:
                return True
            return self.walls_top[y + 1][x] != 0
        elif side == WALL_LEFT:
            if x == 0:
                return True
            return self.walls_left[y][x] != 0
        elif side == WALL_RIGHT:
            if x == n - 1:
                return True
            return self.walls_left[y][x + 1] != 0

        return False

    def place_wall(self, x: int, y: int, side: int, player: int) -> None:
        """Place a wall. Maps all 4 sides to the canonical wallTop/wallLeft storage."""
        n = self.size

        if side == WALL_TOP:
            self.walls_top[y][x] = player
        elif side == WALL_BOTTOM:
            if y + 1 < n:
                self.walls_top[y + 1][x] = player
        elif side == WALL_LEFT:
            self.walls_left[y][x] = player
        elif side == WALL_RIGHT:
            if x + 1 < n:
                self.walls_left[y][x + 1] = player

    def get_legal_wall_sides(self, x: int, y: int) -> list[int]:
        """Return list of wall sides (0-3) that can be placed at (x, y)."""
        return [s for s in range(4) if not self.is_wall_occupied(x, y, s)]

    def get_legal_moves(self, from_x: int, from_y: int) -> list[tuple[int, int]]:
        """BFS to find all reachable positions in ≤ MAX_STEPS, including start."""
        visited = set()
        visited.add((from_y, from_x))
        queue = deque([(from_x, from_y, 0)])
        reachable = [(from_y, from_x)]  # (y, x) format

        while queue:
            cx, cy, steps = queue.popleft()
            if steps >= MAX_STEPS:
                continue

            for dx, dy in DIRECTIONS:
                nx, ny = cx + dx, cy + dy
                if not self.in_bounds(nx, ny):
                    continue
                if (ny, nx) in visited:
                    continue
                if self.is_wall_between(cx, cy, nx, ny):
                    continue
                if self.stones[ny][nx] != 0:
                    continue

                visited.add((ny, nx))
                reachable.append((ny, nx))
                queue.append((nx, ny, steps + 1))

        return reachable  # list of (y, x)

    def flood_regions(self) -> list[tuple[set[tuple[int, int]], set[int]]]:
        """
        Flood fill to find connected empty regions.
        Returns list of (cells, border_colors) where:
          cells = set of (y, x) tuples
          border_colors = set of player values (+1, -1) bordering the region
        """
        n = self.size
        visited = set()
        regions = []

        for y in range(n):
            for x in range(n):
                if self.stones[y][x] != 0:
                    continue
                if (y, x) in visited:
                    continue

                cells = set()
                border_colors = set()
                queue = deque([(x, y)])
                visited.add((y, x))
                cells.add((y, x))

                while queue:
                    cx, cy = queue.popleft()

                    for dx, dy in DIRECTIONS:
                        nx, ny = cx + dx, cy + dy
                        if not self.in_bounds(nx, ny):
                            continue
                        if self.is_wall_between(cx, cy, nx, ny):
                            continue

                        if self.stones[ny][nx] != 0:
                            border_colors.add(int(self.stones[ny][nx]))
                            continue

                        if (ny, nx) in visited:
                            continue

                        visited.add((ny, nx))
                        cells.add((ny, nx))
                        queue.append((nx, ny))

                regions.append((cells, border_colors))

        return regions

    def get_territory_map(self) -> dict[int, set[tuple[int, int]]]:
        """Return {player: set of (y,x) empty cells} owned by each player.

        Empty-cell territory only (stone cells are not included). This matches
        the winner-determination semantics of src/utils/game.ts — the TS
        version adds stones to the map for scoring display, but the +4 offset
        is identical for both players and so does not affect winner or the
        largest-region tiebreak.
        """
        regions = self.flood_regions()
        territory: dict[int, set[tuple[int, int]]] = {1: set(), -1: set()}

        for cells, border_colors in regions:
            if len(border_colors) == 1:
                owner = next(iter(border_colors))
                territory[owner] |= cells

        return territory

    def get_resolved_cells(self) -> set[tuple[int, int]]:
        """Return all empty cells that are 'resolved' — owned or sealed neutral."""
        regions = self.flood_regions()
        resolved = set()

        for cells, border_colors in regions:
            if len(border_colors) == 1:
                resolved |= cells
            elif len(border_colors) == 0:
                resolved |= cells

        return resolved

    def get_scores(self) -> dict[int, int]:
        """Return {player: empty-territory count}. See get_territory_map note."""
        territory = self.get_territory_map()
        return {p: len(cells) for p, cells in territory.items()}

    def get_largest_territory(self, player: int) -> int:
        """Return size of player's largest contiguous empty-region territory."""
        regions = self.flood_regions()
        largest = 0
        for cells, border_colors in regions:
            if len(border_colors) == 1 and player in border_colors:
                largest = max(largest, len(cells))
        return largest

    def player_has_actions(self, player: int) -> bool:
        """Check if player can make at least one complete action (move + wall)."""
        stones = self.get_player_stones(player)
        for sy, sx in stones:
            moves = self.get_legal_moves(sx, sy)
            for dy, dx in moves:
                if dy == sy and dx == sx:
                    walls = self.get_legal_wall_sides(dx, dy)
                    if walls:
                        return True
                else:
                    walls = self._get_walls_after_move(sx, sy, dx, dy)
                    if walls:
                        return True
        return False

    def _get_walls_after_move(self, from_x: int, from_y: int, to_x: int, to_y: int) -> list[int]:
        """Get legal wall sides at destination after simulating a move."""
        orig_src = int(self.stones[from_y][from_x])
        orig_dest = int(self.stones[to_y][to_x])
        self.stones[from_y][from_x] = 0
        self.stones[to_y][to_x] = orig_src
        walls = self.get_legal_wall_sides(to_x, to_y)
        self.stones[to_y][to_x] = orig_dest
        self.stones[from_y][from_x] = orig_src
        return walls

    def check_game_end(self) -> bool:
        """
        Check if the game has ended.
        Game ends when all empty cells are resolved AND no player can move
        into non-owned territory. Matches src/utils/game.ts:checkGameEnd.
        """
        resolved = self.get_resolved_cells()
        n = self.size

        for y in range(n):
            for x in range(n):
                if self.stones[y][x] == 0:
                    if (y, x) not in resolved:
                        return False

        any_can_act = self.player_has_actions(1) or self.player_has_actions(-1)
        if any_can_act:
            territory = self.get_territory_map()
            for player in [1, -1]:
                stones = self.get_player_stones(player)
                for sy, sx in stones:
                    moves = self.get_legal_moves(sx, sy)
                    for dy, dx in moves:
                        if dy == sy and dx == sx:
                            continue
                        if (dy, dx) not in territory.get(player, set()):
                            return False

        return True

    def determine_winner(self, komi: float = 0.0) -> int:
        """
        Return +1 if player 1 wins, -1 if player 2 wins, 0 for draw.
        Winner by territory count, tiebreak by largest single region.
        komi defaults to 0 to match the app (src/utils/game.ts determineWinner
        has no komi) — training must optimize the exact game the app scores.
        """
        scores = self.get_scores()
        s1 = scores.get(1, 0)
        s2 = scores.get(-1, 0) + komi

        if s1 > s2:
            return 1
        if s2 > s1:
            return -1

        l1 = self.get_largest_territory(1)
        l2 = self.get_largest_territory(-1)
        if l1 > l2:
            return 1
        if l2 > l1:
            return -1

        return 0  # draw


# -----------------------------------------------------------------------------
# Initial placements + placement-phase scheduling
# -----------------------------------------------------------------------------


def get_fixed_placements(size: int) -> dict[int, list[tuple[int, int]]]:
    """Return the pre-placed (fixed) stones for each player, matching TS.

    src/utils/board.ts:getInitialPlacements — on 7x7 uses offset=1.
    R: (offset, offset), (max, max); B: (max, offset), (offset, max)
    Coordinates here are (y, x).
    """
    offset = 1 if size == 7 else 2
    max_pos = size - 1 - offset
    return {
        1:  [(offset, offset),   (max_pos, max_pos)],   # player 1 (R)
        -1: [(max_pos, offset),  (offset, max_pos)],    # player -1 (B)
    }


def create_initial_board(size: int = 7) -> Board:
    """Board with only the 2 fixed stones per player placed.

    The remaining 2 stones per player are added during the placement phase
    handled by WallGoGame.
    """
    board = Board(size)
    for player, positions in get_fixed_placements(size).items():
        for y, x in positions:
            board.stones[y][x] = player
    return board


# Placement order for 2-player: [R, B, B, R] encoded in canonical signs as
# [+1, -1, -1, +1]. This mirrors src/utils/board.ts:placingOrder with
# players=[R,B] and freePerPlayer=2.
PLACEMENT_ORDER_2P: list[int] = [1, -1, -1, 1]

# First mover after placement: the player who did NOT place last.
# Last placer in [R,B,B,R] is R, so B moves first → -1.
FIRST_MOVER_AFTER_PLACEMENT_2P: int = -1


def is_placement_phase(board: Board) -> bool:
    """True while fewer than the full complement of stones are on the board."""
    return board.stone_count() < STONES_PER_PLAYER * 2


def free_placement_index(board: Board) -> int:
    """Zero-based index into PLACEMENT_ORDER_2P for the NEXT placement turn.

    Returns -1 if placement is complete.
    """
    fixed_total = FIXED_PER_PLAYER * 2
    idx = board.stone_count() - fixed_total
    if idx < 0 or idx >= len(PLACEMENT_ORDER_2P):
        return -1
    return idx
