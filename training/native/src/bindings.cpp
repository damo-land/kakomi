#include <pybind11/pybind11.h>
#include <pybind11/numpy.h>
#include <pybind11/stl.h>
#include "board.h"
#include "game.h"

namespace py = pybind11;

PYBIND11_MODULE(wallgo_native, m) {
    m.doc() = "C++ accelerated Wall Go game logic and MCTS";

    // --- Board class ---
    py::class_<Board>(m, "Board")
        .def(py::init<>())
        .def("clone", &Board::clone)
        .def("stone_count", &Board::stone_count)
        .def("stone_count_player", &Board::stone_count_player)
        .def("is_wall_between", &Board::is_wall_between)
        .def("is_wall_occupied", &Board::is_wall_occupied)
        .def("place_wall", &Board::place_wall)
        .def("hash", &Board::hash)
        .def("check_game_end", &Board::check_game_end)
        .def("determine_winner", &Board::determine_winner,
             py::arg("komi") = 1.5f)

        // Expose arrays as numpy views
        .def_property("stones",
            [](Board& b) {
                return py::array_t<int8_t>({N, N}, b.stones[0], py::cast(b));
            },
            [](Board& b, py::array_t<int8_t> arr) {
                auto r = arr.unchecked<2>();
                for (int y = 0; y < N; ++y)
                    for (int x = 0; x < N; ++x)
                        b.stones[y][x] = r(y, x);
            })
        .def_property("walls_top",
            [](Board& b) {
                return py::array_t<int8_t>({N, N}, b.walls_top[0], py::cast(b));
            },
            [](Board& b, py::array_t<int8_t> arr) {
                auto r = arr.unchecked<2>();
                for (int y = 0; y < N; ++y)
                    for (int x = 0; x < N; ++x)
                        b.walls_top[y][x] = r(y, x);
            })
        .def_property("walls_left",
            [](Board& b) {
                return py::array_t<int8_t>({N, N}, b.walls_left[0], py::cast(b));
            },
            [](Board& b, py::array_t<int8_t> arr) {
                auto r = arr.unchecked<2>();
                for (int y = 0; y < N; ++y)
                    for (int x = 0; x < N; ++x)
                        b.walls_left[y][x] = r(y, x);
            })

        .def("get_player_stones", [](const Board& b, int player) {
            std::array<std::pair<int,int>, STONES_PER_PLAYER> stones;
            int count = b.get_player_stones(player, stones);
            py::list result;
            for (int i = 0; i < count; ++i)
                result.append(py::make_tuple(stones[i].first, stones[i].second));
            return result;
        })
        .def("get_legal_moves", [](const Board& b, int from_x, int from_y) {
            std::array<std::pair<int,int>, 25> moves;
            int count = b.get_legal_moves(from_x, from_y, moves);
            py::list result;
            for (int i = 0; i < count; ++i)
                result.append(py::make_tuple(moves[i].first, moves[i].second));
            return result;
        })
        .def("get_legal_wall_sides", [](const Board& b, int x, int y) {
            std::array<int, 4> walls;
            int count = b.get_legal_wall_sides(x, y, walls);
            py::list result;
            for (int i = 0; i < count; ++i) result.append(walls[i]);
            return result;
        })
        .def("flood_regions", [](const Board& b) {
            std::array<Region, 49> regions;
            int count = b.flood_regions(regions);
            py::list result;
            for (int i = 0; i < count; ++i) {
                // Convert bitset to set of (y, x) tuples
                py::set cells;
                uint64_t bits = regions[i].cells;
                while (bits) {
                    int bit = __builtin_ctzll(bits);
                    cells.add(py::make_tuple(bit / N, bit % N));
                    bits &= bits - 1;
                }
                py::set border;
                if (regions[i].border_colors & 1) border.add(1);
                if (regions[i].border_colors & 2) border.add(-1);
                result.append(py::make_tuple(cells, border));
            }
            return result;
        })
        .def("get_territory_map", [](const Board& b) {
            uint64_t t1, t2;
            b.get_territory_map(t1, t2);
            py::dict result;
            py::set s1, s2;
            for (int y = 0; y < N; ++y)
                for (int x = 0; x < N; ++x) {
                    int bit = bit_idx(y, x);
                    if (t1 & (1ULL << bit)) s1.add(py::make_tuple(y, x));
                    if (t2 & (1ULL << bit)) s2.add(py::make_tuple(y, x));
                }
            result[py::int_(1)] = s1;
            result[py::int_(-1)] = s2;
            return result;
        })
        .def("get_scores", [](const Board& b) {
            int s1, s2;
            b.get_scores(s1, s2);
            return py::make_tuple(s1, s2);
        })
        .def("player_has_actions", &Board::player_has_actions)
        .def("string_representation", [](const Board& b) {
            uint8_t buf[3 * N * N];
            b.string_representation(buf);
            return py::bytes(reinterpret_cast<char*>(buf), sizeof(buf));
        })
    ;

    // --- Free functions ---
    m.def("create_initial_board", &create_initial_board);
    m.def("is_placement_phase", &is_placement_phase);
    m.def("free_placement_index", &free_placement_index);

    // --- Game class ---
    py::class_<WallGoGame>(m, "WallGoGame")
        .def(py::init<>())
        .def("getInitBoard", &WallGoGame::getInitBoard)
        .def("getNextState", [](const WallGoGame& g, const Board& b, int player, int action) {
            auto [nb, np] = g.getNextState(b, player, action);
            return py::make_tuple(nb, np);
        })
        .def("getValidMoves", [](const WallGoGame& g, const Board& b, int player) {
            py::array_t<float> result({ACTION_SIZE});
            g.getValidMoves(b, player, result.mutable_data());
            return result;
        })
        .def("getGameEnded", &WallGoGame::getGameEnded)
        .def("getCanonicalForm", &WallGoGame::getCanonicalForm)
        .def("boardToTensor", [](const WallGoGame& g, const Board& b, int player) {
            py::array_t<float>({NUM_PLANES, N, N});
            py::array_t<float> result({NUM_PLANES, N, N});
            g.boardToTensor(b, player, result.mutable_data());
            return result;
        })
        .def("getSymmetries", [](const WallGoGame& g, const Board& b, py::array_t<float> pi) {
            float tensors[8 * TENSOR_SIZE];
            float pis[8 * ACTION_SIZE];
            g.getSymmetries(b, pi.data(), tensors, pis);

            py::list result;
            for (int i = 0; i < 8; ++i) {
                py::array_t<float> t({NUM_PLANES, N, N});
                std::memcpy(t.mutable_data(), tensors + i * TENSOR_SIZE,
                            TENSOR_SIZE * sizeof(float));
                py::array_t<float> p({ACTION_SIZE});
                std::memcpy(p.mutable_data(), pis + i * ACTION_SIZE,
                            ACTION_SIZE * sizeof(float));
                result.append(py::make_tuple(t, p));
            }
            return result;
        })
        .def("stringRepresentation", [](const WallGoGame& g, const Board& b) {
            uint8_t buf[3 * N * N];
            g.stringRepresentation(b, buf);
            return py::bytes(reinterpret_cast<char*>(buf), sizeof(buf));
        })
        .def("boardHash", &WallGoGame::boardHash)
    ;

    // --- Action encoding helpers ---
    m.def("encode_place", &encode_place);
    m.def("encode_move", &encode_move);
    m.attr("ACTION_SIZE") = ACTION_SIZE;
    m.attr("PLACE_ACTION_COUNT") = PLACE_ACTION_COUNT;
    m.attr("NUM_PLANES") = NUM_PLANES;
    m.attr("N") = N;
}
