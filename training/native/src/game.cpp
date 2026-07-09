#include "game.h"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <queue>

// -------------------------------------------------------------------------
// Symmetry tables (precomputed at static init)
// -------------------------------------------------------------------------

static CoordTransform build_transform(int idx) {
    CoordTransform t;
    for (int y = 0; y < N; ++y) {
        for (int x = 0; x < N; ++x) {
            int ny = y, nx = x;
            switch (idx) {
                case 0: ny = y; nx = x; break;                       // identity
                case 1: ny = x; nx = N - 1 - y; break;               // rot90
                case 2: ny = N - 1 - y; nx = N - 1 - x; break;      // rot180
                case 3: ny = N - 1 - x; nx = y; break;               // rot270
                case 4: ny = y; nx = N - 1 - x; break;               // flip_h
                case 5: ny = N - 1 - y; nx = x; break;               // flip_v
                case 6: ny = x; nx = y; break;                       // flip_d (main diagonal)
                case 7: ny = N - 1 - x; nx = N - 1 - y; break;      // flip_ad (anti-diagonal)
            }
            t.map_y[y][x] = ny;
            t.map_x[y][x] = nx;
        }
    }
    // Wall side mappings: {top, bottom, left, right}
    const int wall_maps[8][4] = {
        {0, 1, 2, 3},  // identity
        {3, 2, 0, 1},  // rot90
        {1, 0, 3, 2},  // rot180
        {2, 3, 1, 0},  // rot270
        {0, 1, 3, 2},  // flip_h
        {1, 0, 2, 3},  // flip_v
        {2, 3, 0, 1},  // flip_d
        {3, 2, 1, 0},  // flip_ad
    };
    for (int i = 0; i < 4; ++i) t.wall_map[i] = wall_maps[idx][i];
    return t;
}

static std::array<CoordTransform, 8> build_all_transforms() {
    std::array<CoordTransform, 8> transforms;
    for (int i = 0; i < 8; ++i) transforms[i] = build_transform(i);
    return transforms;
}

const std::array<CoordTransform, 8> SYMMETRY_TRANSFORMS = build_all_transforms();

static std::array<std::array<int, ACTION_SIZE>, 8> build_symmetry_perms() {
    std::array<std::array<int, ACTION_SIZE>, 8> perms;
    for (int sym = 0; sym < 8; ++sym) {
        auto& t = SYMMETRY_TRANSFORMS[sym];
        auto& perm = perms[sym];

        // Placement actions
        for (int y = 0; y < N; ++y)
            for (int x = 0; x < N; ++x)
                perm[encode_place(y, x)] = encode_place(t.map_y[y][x], t.map_x[y][x]);

        // Move actions (stone_idx preserved in perm; re-indexed at runtime)
        for (int si = 0; si < NUM_STONES; ++si) {
            for (int dy = 0; dy < N; ++dy) {
                for (int dx = 0; dx < N; ++dx) {
                    for (int ws = 0; ws < 4; ++ws) {
                        int nd_y = t.map_y[dy][dx];
                        int nd_x = t.map_x[dy][dx];
                        int nws = t.wall_map[ws];
                        perm[encode_move(si, dy, dx, ws)] =
                            encode_move(si, nd_y, nd_x, nws);
                    }
                }
            }
        }
    }
    return perms;
}

const std::array<std::array<int, ACTION_SIZE>, 8> SYMMETRY_PERMS = build_symmetry_perms();

// -------------------------------------------------------------------------
// Game interface
// -------------------------------------------------------------------------

std::pair<Board, int> WallGoGame::getNextState(const Board& board, int player, int action) const {
    Board b = board.clone();

    if (is_place_action(action)) {
        int idx_before = free_placement_index(board);
        int y, x;
        decode_place(action, y, x);
        b.stones[y][x] = player;
        if (idx_before < 0 || idx_before >= 4)
            return {b, -player};
        int next_sign = NEXT_PLAYER_AFTER_PLACEMENT[idx_before];
        return {b, (next_sign > 0) ? player : -player};
    }

    int si, dy, dx, ws;
    decode_move(action, si, dy, dx, ws);

    std::array<std::pair<int,int>, STONES_PER_PLAYER> stones;
    int n_stones = b.get_player_stones(player, stones);
    if (si >= n_stones) return {b, -player};

    auto [sy, sx] = stones[si];
    b.stones[sy][sx] = 0;
    b.stones[dy][dx] = player;
    b.place_wall(dx, dy, ws, player);

    // Turn sequencing matches the app (gameStore.advanceTurn):
    // game-end check first, then a blocked opponent passes back.
    // Both blocked is terminal — getGameEnded handles that case.
    if (b.check_game_end())
        return {b, -player};
    if (!b.player_has_actions(-player) && b.player_has_actions(player))
        return {b, player};
    return {b, -player};
}

void WallGoGame::getValidMoves(const Board& board, int player, float* out) const {
    std::memset(out, 0, ACTION_SIZE * sizeof(float));

    if (is_placement_phase(board)) {
        for (int y = 0; y < N; ++y)
            for (int x = 0; x < N; ++x)
                if (board.stones[y][x] == 0)
                    out[encode_place(y, x)] = 1.0f;
        return;
    }

    std::array<std::pair<int,int>, STONES_PER_PLAYER> stones;
    int n_stones = board.get_player_stones(player, stones);

    // Mutable copy for temporary move simulation
    Board tmp = board;

    for (int si = 0; si < n_stones && si < NUM_STONES; ++si) {
        auto [sy, sx] = stones[si];
        std::array<std::pair<int,int>, 25> dests;
        int n_dests = tmp.get_legal_moves(sx, sy, dests);

        for (int di = 0; di < n_dests; ++di) {
            auto [dy, dx] = dests[di];
            if (dy == sy && dx == sx) {
                std::array<int, 4> walls;
                int n_walls = tmp.get_legal_wall_sides(dx, dy, walls);
                for (int wi = 0; wi < n_walls; ++wi)
                    out[encode_move(si, dy, dx, walls[wi])] = 1.0f;
            } else {
                // Temporarily apply move
                int8_t orig_src = tmp.stones[sy][sx];
                int8_t orig_dst = tmp.stones[dy][dx];
                tmp.stones[sy][sx] = 0;
                tmp.stones[dy][dx] = player;

                std::array<int, 4> walls;
                int n_walls = tmp.get_legal_wall_sides(dx, dy, walls);
                for (int wi = 0; wi < n_walls; ++wi)
                    out[encode_move(si, dy, dx, walls[wi])] = 1.0f;

                tmp.stones[sy][sx] = orig_src;
                tmp.stones[dy][dx] = orig_dst;
            }
        }
    }
}

float WallGoGame::getGameEnded(const Board& board, int player) const {
    // Ends on the territorial condition, or when NO player can act
    // (matches gameStore.advanceTurn's all-blocked finish).
    // Placement phase never ends the game.
    if (is_placement_phase(board)) return 0.0f;
    if (!board.check_game_end()) {
        if (board.player_has_actions(1) || board.player_has_actions(-1))
            return 0.0f;
    }
    int winner = board.determine_winner();
    if (winner == 0) return 1e-4f;
    return (winner == player) ? 1.0f : -1.0f;
}

Board WallGoGame::getCanonicalForm(const Board& board, int player) const {
    if (player == 1) return board;
    Board b = board.clone();
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            b.stones[y][x] = -b.stones[y][x];
            b.walls_top[y][x] = -b.walls_top[y][x];
            b.walls_left[y][x] = -b.walls_left[y][x];
        }
    return b;
}

// -------------------------------------------------------------------------
// Tensor encoding (17 planes)
// -------------------------------------------------------------------------

void WallGoGame::bfsReachability(const Board& board, int player, float* plane) const {
    float dist[N][N];
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            dist[y][x] = 1e9f;

    struct QEntry { uint8_t x, y; int d; };
    std::array<QEntry, 49> queue;
    int q_head = 0, q_tail = 0;

    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (board.stones[y][x] == player) {
                dist[y][x] = 0.0f;
                queue[q_tail++] = {static_cast<uint8_t>(x), static_cast<uint8_t>(y), 0};
            }

    while (q_head < q_tail) {
        auto [cx, cy, d] = queue[q_head++];
        for (int dir = 0; dir < 4; ++dir) {
            int nx = cx + DX[dir];
            int ny = cy + DY[dir];
            if (!Board::in_bounds(nx, ny)) continue;
            if (board.is_wall_between(cx, cy, nx, ny)) continue;
            if (dist[ny][nx] <= d + 1) continue;
            dist[ny][nx] = static_cast<float>(d + 1);
            queue[q_tail++] = {static_cast<uint8_t>(nx), static_cast<uint8_t>(ny), d + 1};
        }
    }

    // Normalize: find max finite distance
    float max_dist = 1.0f;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (dist[y][x] < 1e9f && dist[y][x] > max_dist)
                max_dist = dist[y][x];

    // Output: 1.0 - normalized distance (1 = close, 0 = far/unreachable)
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            float d = dist[y][x] < 1e9f ? dist[y][x] / max_dist : 1.0f;
            plane[y * N + x] = 1.0f - d;
        }
}

void WallGoGame::sealedTerritory(const Board& board, int player, float* plane) const {
    std::array<Region, 49> regions;
    int n_regions = board.flood_regions(regions);
    std::memset(plane, 0, N * N * sizeof(float));

    uint8_t target = (player == 1) ? 1 : 2;
    for (int i = 0; i < n_regions; ++i) {
        if (regions[i].border_colors != target) continue;
        // Mark all cells in this sealed region
        uint64_t cells = regions[i].cells;
        while (cells) {
            int bit = __builtin_ctzll(cells);
            plane[bit] = 1.0f;
            cells &= cells - 1; // clear lowest set bit
        }
    }
}

void WallGoGame::mobilityPlane(const Board& board, int player, float* plane) const {
    std::memset(plane, 0, N * N * sizeof(float));
    constexpr float max_moves = static_cast<float>((2 * MAX_STEPS + 1) * (2 * MAX_STEPS + 1)); // 25

    std::array<std::pair<int,int>, STONES_PER_PLAYER> stones;
    int n_stones = board.get_player_stones(player, stones);

    for (int si = 0; si < n_stones; ++si) {
        auto [sy, sx] = stones[si];
        std::array<std::pair<int,int>, 25> moves;
        int n_moves = board.get_legal_moves(sx, sy, moves);
        plane[sy * N + sx] = static_cast<float>(n_moves) / max_moves;
    }
}

void WallGoGame::boardToTensor(const Board& board, int player, float* out) const {
    std::memset(out, 0, TENSOR_SIZE * sizeof(float));
    int opp = -player;

    // Helper to index into flat tensor: plane * N*N + y * N + x
    auto P = [&](int plane, int y, int x) -> float& {
        return out[plane * N * N + y * N + x];
    };

    // Planes 0-1: stones
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            if (board.stones[y][x] == player) P(0, y, x) = 1.0f;
            if (board.stones[y][x] == opp)    P(1, y, x) = 1.0f;
        }

    // Planes 2-3: walls_top (my, opp)
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            if (board.walls_top[y][x] == player) P(2, y, x) = 1.0f;
            if (board.walls_top[y][x] == opp)    P(3, y, x) = 1.0f;
        }

    // Planes 4-5: walls_left (my, opp)
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            if (board.walls_left[y][x] == player) P(4, y, x) = 1.0f;
            if (board.walls_left[y][x] == opp)    P(5, y, x) = 1.0f;
        }

    // Plane 6: board edges
    for (int i = 0; i < N; ++i) {
        P(6, 0, i) = 1.0f;
        P(6, N-1, i) = 1.0f;
        P(6, i, 0) = 1.0f;
        P(6, i, N-1) = 1.0f;
    }

    // Planes 7-8: territory
    uint64_t t_player, t_opp;
    // We need territory from player's perspective
    if (player == 1) {
        board.get_territory_map(t_player, t_opp);
    } else {
        board.get_territory_map(t_opp, t_player);
    }
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            int bit = bit_idx(y, x);
            if (t_player & (1ULL << bit)) P(7, y, x) = 1.0f;
            if (t_opp    & (1ULL << bit)) P(8, y, x) = 1.0f;
        }

    // Plane 9: placement phase indicator
    if (is_placement_phase(board))
        for (int y = 0; y < N; ++y)
            for (int x = 0; x < N; ++x)
                P(9, y, x) = 1.0f;

    // Planes 10-11: BFS reachability (1=close, 0=far)
    bfsReachability(board, player, out + 10 * N * N);
    bfsReachability(board, opp, out + 11 * N * N);

    // Planes 12-13: sealed territory
    sealedTerritory(board, player, out + 12 * N * N);
    sealedTerritory(board, opp, out + 13 * N * N);

    // Planes 14-15: mobility
    mobilityPlane(board, player, out + 14 * N * N);
    mobilityPlane(board, opp, out + 15 * N * N);

    // Plane 16: game progress (wall count / max walls)
    int total_walls = 0;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x) {
            if (board.walls_top[y][x] != 0) total_walls++;
            if (board.walls_left[y][x] != 0) total_walls++;
        }
    float max_walls = static_cast<float>(2 * N * (N - 1)); // 84
    float progress = std::min(static_cast<float>(total_walls) / max_walls, 1.0f);
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            P(16, y, x) = progress;
}

// -------------------------------------------------------------------------
// Symmetries
// -------------------------------------------------------------------------

void WallGoGame::getSymmetries(const Board& board, const float* pi,
                               float* tensors, float* pis) const {
    // Get canonical board tensor (player = +1)
    float base_tensor[TENSOR_SIZE];
    boardToTensor(board, 1, base_tensor);

    // Current-player stone positions in (y, x) order
    std::array<std::pair<int,int>, STONES_PER_PLAYER> stones_yx;
    int n_stones = 0;
    for (int y = 0; y < N; ++y)
        for (int x = 0; x < N; ++x)
            if (board.stones[y][x] == 1 && n_stones < STONES_PER_PLAYER)
                stones_yx[n_stones++] = {y, x};

    for (int sym = 0; sym < 8; ++sym) {
        auto& t = SYMMETRY_TRANSFORMS[sym];
        auto& perm = SYMMETRY_PERMS[sym];

        float* out_tensor = tensors + sym * TENSOR_SIZE;
        float* out_pi = pis + sym * ACTION_SIZE;

        // --- Transform tensor ---
        std::memset(out_tensor, 0, TENSOR_SIZE * sizeof(float));

        // Cell-centered planes: 0,1, 6-16
        const int cell_planes[] = {0, 1, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16};
        for (int p : cell_planes) {
            for (int y = 0; y < N; ++y)
                for (int x = 0; x < N; ++x) {
                    int ny = t.map_y[y][x];
                    int nx = t.map_x[y][x];
                    out_tensor[p * N * N + ny * N + nx] =
                        base_tensor[p * N * N + y * N + x];
                }
        }

        // Wall planes need edge-aware transformation
        // wallTop (planes 2,3): boundary between (y-1,x) and (y,x)
        for (int src_plane : {2, 3}) {
            int dst_top = src_plane;       // same ownership plane for wallTop
            int dst_left = src_plane + 2;  // corresponding wallLeft plane
            for (int y = 1; y < N; ++y) {
                for (int x = 0; x < N; ++x) {
                    float v = base_tensor[src_plane * N * N + y * N + x];
                    if (v == 0.0f) continue;
                    int ay = t.map_y[y-1][x], ax = t.map_x[y-1][x];
                    int by = t.map_y[y][x],   bx = t.map_x[y][x];
                    if (ax == bx) { // same column → still horizontal → wallTop
                        int wy = std::max(ay, by);
                        out_tensor[dst_top * N * N + wy * N + ax] = v;
                    } else { // same row → now vertical → wallLeft
                        int wx = std::max(ax, bx);
                        out_tensor[dst_left * N * N + ay * N + wx] = v;
                    }
                }
            }
        }

        // wallLeft (planes 4,5): boundary between (y,x-1) and (y,x)
        for (int src_plane : {4, 5}) {
            int dst_top = src_plane - 2;  // corresponding wallTop plane
            int dst_left = src_plane;     // same ownership plane for wallLeft
            for (int y = 0; y < N; ++y) {
                for (int x = 1; x < N; ++x) {
                    float v = base_tensor[src_plane * N * N + y * N + x];
                    if (v == 0.0f) continue;
                    int ay = t.map_y[y][x-1], ax = t.map_x[y][x-1];
                    int by = t.map_y[y][x],   bx = t.map_x[y][x];
                    if (ax == bx) { // same column → now horizontal → wallTop
                        int wy = std::max(ay, by);
                        out_tensor[dst_top * N * N + wy * N + ax] = v;
                    } else { // same row → still vertical → wallLeft
                        int wx = std::max(ax, bx);
                        out_tensor[dst_left * N * N + ay * N + wx] = v;
                    }
                }
            }
        }

        // --- Transform policy ---
        std::memset(out_pi, 0, ACTION_SIZE * sizeof(float));

        // Stone re-indexing: transform stone positions, re-sort, build rank map
        std::array<std::pair<int,int>, STONES_PER_PLAYER> new_stones;
        for (int i = 0; i < n_stones; ++i) {
            auto [sy, sx] = stones_yx[i];
            new_stones[i] = {t.map_y[sy][sx], t.map_x[sy][sx]};
        }
        // new_rank[orig_idx] = rank in sorted new_stones
        std::array<int, STONES_PER_PLAYER> sorted_indices;
        for (int i = 0; i < n_stones; ++i) sorted_indices[i] = i;
        std::sort(sorted_indices.begin(), sorted_indices.begin() + n_stones,
                  [&](int a, int b) { return new_stones[a] < new_stones[b]; });
        std::array<int, STONES_PER_PLAYER> new_rank;
        for (int rank = 0; rank < n_stones; ++rank)
            new_rank[sorted_indices[rank]] = rank;

        for (int action = 0; action < ACTION_SIZE; ++action) {
            float p_val = pi[action];
            if (p_val == 0.0f) continue;

            if (is_place_action(action)) {
                out_pi[perm[action]] = p_val;
                continue;
            }

            int si, dy, dx, ws;
            decode_move(action, si, dy, dx, ws);
            // Apply coordinate/wall perm via perm table
            int perm_action = perm[action];
            int _, nd_y, nd_x, nws;
            decode_move(perm_action, _, nd_y, nd_x, nws);
            // Re-map stone index
            int mapped_stone = (si >= 0 && si < n_stones) ? new_rank[si] : si;
            if (mapped_stone >= 0 && mapped_stone < NUM_STONES)
                out_pi[encode_move(mapped_stone, nd_y, nd_x, nws)] = p_val;
        }
    }
}
