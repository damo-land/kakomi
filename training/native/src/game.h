#pragma once
#include "board.h"
#include <array>
#include <cstdint>

constexpr int NUM_STONES = STONES_PER_PLAYER;
constexpr int PLACE_ACTION_COUNT = N * N;                          // 49
constexpr int MOVE_ACTION_COUNT = NUM_STONES * N * N * 4;          // 784
constexpr int ACTION_SIZE = PLACE_ACTION_COUNT + MOVE_ACTION_COUNT; // 833
constexpr int NUM_PLANES = 17;
constexpr int TENSOR_SIZE = NUM_PLANES * N * N;                    // 833

// Next player sign after each free placement (index 0..3)
constexpr int NEXT_PLAYER_AFTER_PLACEMENT[4] = {-1, 1, -1, -1};

// --- Action encoding (must match Python exactly) ---

inline int encode_place(int y, int x) { return y * N + x; }
inline void decode_place(int action, int& y, int& x) { y = action / N; x = action % N; }

inline int encode_move(int stone_idx, int dest_y, int dest_x, int wall_side) {
    return PLACE_ACTION_COUNT + stone_idx * (N * N * 4) + dest_y * (N * 4) + dest_x * 4 + wall_side;
}

inline void decode_move(int action, int& stone_idx, int& dest_y, int& dest_x, int& wall_side) {
    int a = action - PLACE_ACTION_COUNT;
    wall_side = a % 4; a /= 4;
    dest_x = a % N; a /= N;
    dest_y = a % N; a /= N;
    stone_idx = a;
}

inline bool is_place_action(int action) { return action < PLACE_ACTION_COUNT; }

// --- Game interface ---

class WallGoGame {
public:
    Board getInitBoard() const { return create_initial_board(); }

    // Apply action, return (new_board, next_player)
    std::pair<Board, int> getNextState(const Board& board, int player, int action) const;

    // Write valid move mask to out[ACTION_SIZE]
    void getValidMoves(const Board& board, int player, float* out) const;

    // 0 = not ended, +1/-1 = player won/lost, 1e-4 = draw
    float getGameEnded(const Board& board, int player) const;

    // Canonical form: flip signs if player == -1
    Board getCanonicalForm(const Board& board, int player) const;

    // Encode board to 17-plane tensor. Writes to out[17][7][7].
    void boardToTensor(const Board& board, int player, float* out) const;

    // Compute all 8 symmetries of (board_tensor, policy).
    // tensors: float[8][TENSOR_SIZE], pis: float[8][ACTION_SIZE]
    void getSymmetries(const Board& board, const float* pi,
                       float* tensors, float* pis) const;

    // Raw bytes for Python compatibility (147 bytes)
    void stringRepresentation(const Board& board, uint8_t* out) const {
        board.string_representation(out);
    }

    uint64_t boardHash(const Board& board) const { return board.hash(); }

private:
    // BFS reachability helper for tensor planes 10-11
    void bfsReachability(const Board& board, int player, float* plane) const;

    // Sealed territory helper for tensor planes 12-13
    void sealedTerritory(const Board& board, int player, float* plane) const;

    // Mobility helper for tensor planes 14-15
    void mobilityPlane(const Board& board, int player, float* plane) const;

    // Transform a tensor with a coordinate function
    void transformTensor(const float* src, float* dst,
                         int sym_idx) const;
};

// Symmetry coordinate transforms
struct CoordTransform {
    // For each (y, x), returns (new_y, new_x)
    int map_y[N][N];
    int map_x[N][N];
    // Wall side mapping: wall_map[old_side] = new_side
    int wall_map[4];
};

// 8 symmetries: identity, rot90, rot180, rot270, flip_h, flip_v, flip_d, flip_ad
extern const std::array<CoordTransform, 8> SYMMETRY_TRANSFORMS;

// Precomputed placement action permutations for each symmetry
extern const std::array<std::array<int, ACTION_SIZE>, 8> SYMMETRY_PERMS;
