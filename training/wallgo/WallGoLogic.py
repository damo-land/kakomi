"""
Wall Go game logic — Python port of the TypeScript implementation.

Board uses numpy arrays with +1/-1 encoding for 2-player AlphaZero training.
Player 1 = +1, Player 2 = -1.
"""

import numpy as np
from collections import deque
from typing import Optional

STONES_PER_PLAYER = 4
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
        # np.where returns (rows, cols) = (ys, xs), already sorted by y then x
        return positions  # list of (y, x)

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
        """Return {player: set of (y,x) cells} for owned territory."""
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
                # Owned by one player
                resolved |= cells
            elif len(border_colors) == 0:
                # Sealed off, no stones — dead space
                resolved |= cells
            # Contested (2+ colors) — not resolved

        return resolved

    def get_scores(self) -> dict[int, int]:
        """Return {player: territory_count}."""
        territory = self.get_territory_map()
        return {p: len(cells) for p, cells in territory.items()}

    def get_largest_territory(self, player: int) -> int:
        """Return size of player's largest contiguous territory region."""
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
                # Simulate move
                if dy == sy and dx == sx:
                    # Staying in place — check walls at current position
                    walls = self.get_legal_wall_sides(dx, dy)
                    if walls:
                        return True
                else:
                    # Clone and simulate
                    walls = self._get_walls_after_move(sx, sy, dx, dy)
                    if walls:
                        return True
        return False

    def _get_walls_after_move(self, from_x: int, from_y: int, to_x: int, to_y: int) -> list[int]:
        """Get legal wall sides at destination after simulating a move."""
        orig_src = int(self.stones[from_y][from_x])
        orig_dest = int(self.stones[to_y][to_x])
        # Temporarily move the stone
        self.stones[from_y][from_x] = 0
        self.stones[to_y][to_x] = orig_src
        walls = self.get_legal_wall_sides(to_x, to_y)
        # Restore
        self.stones[to_y][to_x] = orig_dest
        self.stones[from_y][from_x] = orig_src
        return walls

    def check_game_end(self) -> bool:
        """
        Check if the game has ended.
        Game ends when all empty cells are resolved AND no player can move
        into non-owned territory.
        """
        resolved = self.get_resolved_cells()
        n = self.size

        # Every empty cell must be resolved
        for y in range(n):
            for x in range(n):
                if self.stones[y][x] == 0:
                    if (y, x) not in resolved:
                        return False

        # Check if any player can move into non-own territory
        any_can_act = self.player_has_actions(1) or self.player_has_actions(-1)
        if any_can_act:
            territory = self.get_territory_map()
            for player in [1, -1]:
                stones = self.get_player_stones(player)
                for sy, sx in stones:
                    moves = self.get_legal_moves(sx, sy)
                    for dy, dx in moves:
                        if dy == sy and dx == sx:
                            continue  # skip stay-in-place
                        if (dy, dx) not in territory.get(player, set()):
                            return False

        return True

    def determine_winner(self) -> int:
        """
        Return +1 if player 1 wins, -1 if player 2 wins, 0 for draw.
        Winner by territory count, tiebreak by largest single region.
        """
        scores = self.get_scores()
        s1, s2 = scores.get(1, 0), scores.get(-1, 0)

        if s1 > s2:
            return 1
        if s2 > s1:
            return -1

        # Tiebreak: largest single territory
        l1 = self.get_largest_territory(1)
        l2 = self.get_largest_territory(-1)
        if l1 > l2:
            return 1
        if l2 > l1:
            return -1

        return 0  # draw


def create_initial_board(size: int = 7) -> Board:
    """Create a board with initial 2-player stone placements."""
    board = Board(size)

    offset = 1 if size == 7 else 2
    max_pos = size - 1 - offset

    # Player 1 (+1): diagonal corners
    board.stones[offset][offset] = 1
    board.stones[max_pos][max_pos] = 1
    # Additional stones for 4-stone setup
    board.stones[offset][max_pos] = 1
    board.stones[max_pos][offset] = 1

    # Player 2 (-1): opposite diagonal corners
    board.stones[offset][max_pos] = -1  # overwrites p1
    board.stones[max_pos][offset] = -1  # overwrites p1

    # Wait — for 2 players with 4 stones each, that's 8 stones.
    # Let me re-read the TS logic.
    # getInitialPlacements for 2 players returns:
    #   R: [(offset, offset), (max, max)]
    #   B: [(max, offset), (offset, max)]
    # That's 2 fixed per player. Then 2 more are placed during placement phase.
    # For AlphaZero we skip placement and use fixed positions for all 4 stones.

    # Fixed 4-stone placement for each player on a 7x7 board:
    # Player 1: (1,1), (5,5), (1,3), (3,1) — or symmetric positions
    # Actually, the plan says: "Fixed 2-player placement, skip placement phase"
    # with stones at (1,1),(5,5) and (5,1),(1,5)
    # That's only 2 stones per player. Let me use that.

    board.stones = np.zeros((size, size), dtype=np.int8)
    board.stones[offset][offset] = 1
    board.stones[max_pos][max_pos] = 1
    board.stones[max_pos][offset] = -1
    board.stones[offset][max_pos] = -1

    return board


def create_initial_board_4stones(size: int = 7) -> Board:
    """
    Create a board with 4 stones per player for AlphaZero training.
    Uses symmetric placement to give both players equal starting positions.
    """
    board = Board(size)

    offset = 1 if size == 7 else 2
    max_pos = size - 1 - offset
    mid = size // 2

    # Player 1 (+1): 4 stones
    board.stones[offset][offset] = 1
    board.stones[max_pos][max_pos] = 1
    board.stones[mid][offset] = 1
    board.stones[mid][max_pos] = 1

    # Player 2 (-1): 4 stones
    board.stones[offset][max_pos] = -1
    board.stones[max_pos][offset] = -1
    board.stones[offset][mid] = -1
    board.stones[max_pos][mid] = -1

    return board
