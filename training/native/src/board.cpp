#include "board.h"
#include <algorithm>

// --- Stone queries ---

int Board::get_player_stones(int player,
                             std::array<std::pair<int,int>, STONES_PER_PLAYER>& out) const {
    int count = 0;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (stones[y][x] == player && count < STONES_PER_PLAYER)
                out[count++] = {y, x};
    return count;
}

int Board::stone_count() const {
    int c = 0;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (stones[y][x] != 0) ++c;
    return c;
}

int Board::stone_count_player(int player) const {
    int c = 0;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (stones[y][x] == player) ++c;
    return c;
}

// --- Wall operations ---

bool Board::is_wall_between(int fx, int fy, int tx, int ty) const {
    int dx = tx - fx;
    int dy = ty - fy;
    if (dx == 1 && dy == 0) return walls_left[ty][tx] != 0;   // moving right
    if (dx == -1 && dy == 0) return walls_left[fy][fx] != 0;  // moving left
    if (dx == 0 && dy == 1) return walls_top[ty][tx] != 0;    // moving down
    if (dx == 0 && dy == -1) return walls_top[fy][fx] != 0;   // moving up
    return false;
}

bool Board::is_wall_occupied(int x, int y, int side) const {
    if (side == WALL_TOP)    return y == 0     || walls_top[y][x] != 0;
    if (side == WALL_BOTTOM) return y == N - 1 || walls_top[y + 1][x] != 0;
    if (side == WALL_LEFT)   return x == 0     || walls_left[y][x] != 0;
    if (side == WALL_RIGHT)  return x == N - 1 || walls_left[y][x + 1] != 0;
    return false;
}

void Board::place_wall(int x, int y, int side, int player) {
    if (side == WALL_TOP)                    walls_top[y][x] = player;
    else if (side == WALL_BOTTOM && y+1 < N) walls_top[y + 1][x] = player;
    else if (side == WALL_LEFT)              walls_left[y][x] = player;
    else if (side == WALL_RIGHT && x+1 < N)  walls_left[y][x + 1] = player;
}

int Board::get_legal_wall_sides(int x, int y, std::array<int, 4>& out) const {
    int count = 0;
    for (int s = 0; s < 4; ++s)
        if (!is_wall_occupied(x, y, s))
            out[count++] = s;
    return count;
}

int Board::get_walls_after_move(int from_x, int from_y, int to_x, int to_y,
                                std::array<int, 4>& out) {
    int8_t orig_src = stones[from_y][from_x];
    int8_t orig_dst = stones[to_y][to_x];
    stones[from_y][from_x] = 0;
    stones[to_y][to_x] = orig_src;
    int count = get_legal_wall_sides(to_x, to_y, out);
    stones[to_y][to_x] = orig_dst;
    stones[from_y][from_x] = orig_src;
    return count;
}

// --- BFS movement ---

int Board::get_legal_moves(int from_x, int from_y,
                           std::array<std::pair<int,int>, 25>& out) const {
    uint64_t visited = 0;
    visited |= (1ULL << bit_idx(from_y, from_x));
    out[0] = {from_y, from_x};
    int out_count = 1;

    // Ring buffer queue: (x, y, steps)
    struct QEntry { uint8_t x, y, steps; };
    std::array<QEntry, 49> queue;
    int q_head = 0, q_tail = 0;
    queue[q_tail++] = {static_cast<uint8_t>(from_x),
                       static_cast<uint8_t>(from_y), 0};

    while (q_head < q_tail) {
        auto [cx, cy, steps] = queue[q_head++];
        if (steps >= MAX_STEPS) continue;

        for (int d = 0; d < 4; ++d) {
            int nx = cx + DX[d];
            int ny = cy + DY[d];
            if (!in_bounds(nx, ny)) continue;
            if (visited & (1ULL << bit_idx(ny, nx))) continue;
            if (is_wall_between(cx, cy, nx, ny)) continue;
            if (stones[ny][nx] != 0) continue;

            visited |= (1ULL << bit_idx(ny, nx));
            out[out_count++] = {ny, nx};
            queue[q_tail++] = {static_cast<uint8_t>(nx),
                               static_cast<uint8_t>(ny),
                               static_cast<uint8_t>(steps + 1)};
        }
    }
    return out_count;
}

// --- Flood fill ---

int Board::flood_regions(std::array<Region, 49>& out) const {
    uint64_t global_visited = 0;
    int region_count = 0;

    for (int y = 0; y < N; ++y) {
        for (int x = 0; x < N; ++x) {
            if (stones[y][x] != 0) continue;
            int bit = bit_idx(y, x);
            if (global_visited & (1ULL << bit)) continue;

            // BFS this empty region
            Region& r = out[region_count];
            r.cells = 0;
            r.border_colors = 0;
            r.cell_count = 0;

            struct QEntry { uint8_t x, y; };
            std::array<QEntry, 49> queue;
            int q_head = 0, q_tail = 0;

            global_visited |= (1ULL << bit);
            r.cells |= (1ULL << bit);
            r.cell_count = 1;
            queue[q_tail++] = {static_cast<uint8_t>(x), static_cast<uint8_t>(y)};

            while (q_head < q_tail) {
                auto [cx, cy] = queue[q_head++];
                for (int d = 0; d < 4; ++d) {
                    int nx = cx + DX[d];
                    int ny = cy + DY[d];
                    if (!in_bounds(nx, ny)) continue;
                    if (is_wall_between(cx, cy, nx, ny)) continue;

                    if (stones[ny][nx] != 0) {
                        // Border stone
                        if (stones[ny][nx] == 1)  r.border_colors |= 1;
                        if (stones[ny][nx] == -1) r.border_colors |= 2;
                        continue;
                    }

                    int nbit = bit_idx(ny, nx);
                    if (global_visited & (1ULL << nbit)) continue;

                    global_visited |= (1ULL << nbit);
                    r.cells |= (1ULL << nbit);
                    r.cell_count++;
                    queue[q_tail++] = {static_cast<uint8_t>(nx), static_cast<uint8_t>(ny)};
                }
            }
            region_count++;
        }
    }
    return region_count;
}

// --- Territory ---

void Board::get_territory_map(uint64_t& p1_territory, uint64_t& p2_territory) const {
    std::array<Region, 49> regions;
    int n_regions = flood_regions(regions);
    p1_territory = 0;
    p2_territory = 0;
    for (int i = 0; i < n_regions; ++i) {
        if (regions[i].border_colors == 1)       // only player +1
            p1_territory |= regions[i].cells;
        else if (regions[i].border_colors == 2)  // only player -1
            p2_territory |= regions[i].cells;
    }
}

void Board::get_scores(int& s1, int& s2) const {
    uint64_t t1, t2;
    get_territory_map(t1, t2);
    s1 = __builtin_popcountll(t1);
    s2 = __builtin_popcountll(t2);
}

int Board::get_largest_territory(int player) const {
    std::array<Region, 49> regions;
    int n_regions = flood_regions(regions);
    uint8_t target = (player == 1) ? 1 : 2;
    int largest = 0;
    for (int i = 0; i < n_regions; ++i)
        if (regions[i].border_colors == target)
            largest = std::max(largest, regions[i].cell_count);
    return largest;
}

uint64_t Board::get_resolved_cells() const {
    std::array<Region, 49> regions;
    int n_regions = flood_regions(regions);
    uint64_t resolved = 0;
    for (int i = 0; i < n_regions; ++i) {
        // Single-border (owned) or no-border (sealed neutral)
        int pop = __builtin_popcount(regions[i].border_colors);
        if (pop <= 1) resolved |= regions[i].cells;
    }
    return resolved;
}

// --- Game end ---

bool Board::player_has_actions(int player) const {
    std::array<std::pair<int,int>, STONES_PER_PLAYER> player_stones;
    int n_stones = get_player_stones(player, player_stones);

    for (int si = 0; si < n_stones; ++si) {
        auto [sy, sx] = player_stones[si];
        std::array<std::pair<int,int>, 25> moves;
        int n_moves = get_legal_moves(sx, sy, moves);

        for (int mi = 0; mi < n_moves; ++mi) {
            auto [dy, dx] = moves[mi];
            if (dy == sy && dx == sx) {
                std::array<int, 4> walls;
                if (get_legal_wall_sides(dx, dy, walls) > 0) return true;
            } else {
                // Temporarily simulate the move
                Board tmp = *this;  // stack copy
                tmp.stones[sy][sx] = 0;
                tmp.stones[dy][dx] = player;
                std::array<int, 4> walls;
                if (tmp.get_legal_wall_sides(dx, dy, walls) > 0) return true;
            }
        }
    }
    return false;
}

bool Board::check_game_end() const {
    // Check all empty cells are resolved
    std::array<Region, 49> regions;
    int n_regions = flood_regions(regions);

    uint64_t resolved = 0;
    uint64_t p1_terr = 0, p2_terr = 0;
    for (int i = 0; i < n_regions; ++i) {
        int pop = __builtin_popcount(regions[i].border_colors);
        if (pop <= 1) resolved |= regions[i].cells;
        if (regions[i].border_colors == 1) p1_terr |= regions[i].cells;
        if (regions[i].border_colors == 2) p2_terr |= regions[i].cells;
    }

    // Any unresolved empty cell means game continues
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (stones[y][x] == 0 && !(resolved & (1ULL << bit_idx(y, x))))
                return false;

    // Check if any player can move into non-own territory
    bool any_can_act = player_has_actions(1) || player_has_actions(-1);
    if (!any_can_act) return true;

    for (int player : {1, -1}) {
        uint64_t own_terr = (player == 1) ? p1_terr : p2_terr;
        std::array<std::pair<int,int>, STONES_PER_PLAYER> player_stones;
        int n_stones = get_player_stones(player, player_stones);

        for (int si = 0; si < n_stones; ++si) {
            auto [sy, sx] = player_stones[si];
            std::array<std::pair<int,int>, 25> moves;
            int n_moves = get_legal_moves(sx, sy, moves);

            for (int mi = 0; mi < n_moves; ++mi) {
                auto [dy, dx] = moves[mi];
                if (dy == sy && dx == sx) continue;
                if (!(own_terr & (1ULL << bit_idx(dy, dx))))
                    return false; // can move into non-own territory
            }
        }
    }
    return true;
}

int Board::determine_winner(float komi) const {
    int s1, s2;
    get_scores(s1, s2);
    float fs1 = static_cast<float>(s1);
    float fs2 = static_cast<float>(s2) + komi;

    if (fs1 > fs2) return 1;
    if (fs2 > fs1) return -1;

    // Tiebreak: largest single territory
    int l1 = get_largest_territory(1);
    int l2 = get_largest_territory(-1);
    if (l1 > l2) return 1;
    if (l2 > l1) return -1;
    return 0;
}

// --- Hash (FNV-1a 64-bit) ---

uint64_t Board::hash() const {
    uint64_t h = 14695981039346656037ULL;
    const uint8_t* data = reinterpret_cast<const uint8_t*>(this);
    for (size_t i = 0; i < sizeof(stones) + sizeof(walls_top) + sizeof(walls_left); ++i) {
        h ^= data[i];
        h *= 1099511628211ULL;
    }
    return h;
}

// --- Initial board ---

Board create_initial_board() {
    Board b;
    // Fixed placements for 7x7: offset=1, max_pos=5
    // Player +1 (R): (1,1), (5,5)
    // Player -1 (B): (5,1), (1,5)
    b.stones[1][1] = 1;
    b.stones[5][5] = 1;
    b.stones[5][1] = -1;
    b.stones[1][5] = -1;
    return b;
}
