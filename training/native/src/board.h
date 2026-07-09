#pragma once
#include <array>
#include <cstdint>
#include <cstring>
#include <utility>

constexpr int N = 7;
constexpr int STONES_PER_PLAYER = 4;
constexpr int FIXED_PER_PLAYER = 2;
constexpr int FREE_PER_PLAYER = 2;
constexpr int MAX_STEPS = 2;

constexpr int WALL_TOP = 0;
constexpr int WALL_BOTTOM = 1;
constexpr int WALL_LEFT = 2;
constexpr int WALL_RIGHT = 3;

constexpr int DX[4] = {0, 0, -1, 1};
constexpr int DY[4] = {-1, 1, 0, 0};

// Bit index for cell (y, x) in a uint64_t bitset (49 cells fit in 64 bits)
inline constexpr int bit_idx(int y, int x) { return y * N + x; }

struct Region {
    uint64_t cells;        // bitset: bit y*7+x = 1 if cell is in region
    uint8_t border_colors; // bit 0 = has player +1, bit 1 = has player -1
    int cell_count;
};

struct Board {
    int8_t stones[N][N];
    int8_t walls_top[N][N];
    int8_t walls_left[N][N];

    Board() {
        std::memset(stones, 0, sizeof(stones));
        std::memset(walls_top, 0, sizeof(walls_top));
        std::memset(walls_left, 0, sizeof(walls_left));
    }

    Board clone() const {
        Board b;
        std::memcpy(&b, this, sizeof(Board));
        return b;
    }

    static bool in_bounds(int x, int y) {
        return static_cast<unsigned>(x) < N && static_cast<unsigned>(y) < N;
    }

    // Returns count, fills `out` with (y, x) pairs sorted by (y, x)
    int get_player_stones(int player, std::array<std::pair<int,int>, STONES_PER_PLAYER>& out) const;

    int stone_count() const;
    int stone_count_player(int player) const;

    bool is_wall_between(int fx, int fy, int tx, int ty) const;
    bool is_wall_occupied(int x, int y, int side) const;
    void place_wall(int x, int y, int side, int player);

    // Returns count of legal wall sides, fills `out`
    int get_legal_wall_sides(int x, int y, std::array<int, 4>& out) const;

    // BFS movement: returns count of reachable cells, fills `out` with (y, x)
    int get_legal_moves(int from_x, int from_y,
                        std::array<std::pair<int,int>, 25>& out) const;

    // Flood-fill all empty regions. Returns region count, fills `out`.
    int flood_regions(std::array<Region, 49>& out) const;

    // Territory: sets bits in p1/p2 bitsets for owned empty cells
    void get_territory_map(uint64_t& p1_territory, uint64_t& p2_territory) const;

    void get_scores(int& s1, int& s2) const;
    int get_largest_territory(int player) const;
    uint64_t get_resolved_cells() const;

    bool player_has_actions(int player) const;
    bool check_game_end() const;
    // komi = 0 to match the app's determineWinner (no komi in src/utils/game.ts)
    int determine_winner(float komi = 0.0f) const;

    // Hash for MCTS (FNV-1a on raw bytes — fast, good distribution)
    uint64_t hash() const;

    // Raw bytes representation (147 bytes, matches Python stringRepresentation)
    void string_representation(uint8_t* out) const {
        std::memcpy(out, stones, sizeof(stones));
        std::memcpy(out + sizeof(stones), walls_top, sizeof(walls_top));
        std::memcpy(out + sizeof(stones) + sizeof(walls_top), walls_left, sizeof(walls_left));
    }

    // Helpers for get_legal_wall_sides after a simulated move
    int get_walls_after_move(int from_x, int from_y, int to_x, int to_y,
                             std::array<int, 4>& out);
};

// Create the initial board with fixed stone placements
Board create_initial_board();

// Placement phase detection
inline bool is_placement_phase(const Board& b) {
    return b.stone_count() < STONES_PER_PLAYER * 2;
}

// Placement index (0-3 for next free placement, -1 if done)
inline int free_placement_index(const Board& b) {
    int idx = b.stone_count() - FIXED_PER_PLAYER * 2;
    if (idx < 0 || idx >= FREE_PER_PLAYER * 2) return -1;
    return idx;
}
