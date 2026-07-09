#include <pybind11/pybind11.h>
#include <pybind11/numpy.h>
#include <pybind11/stl.h>
#include "board.h"
#include "game.h"
#include "mcts.h"
#include "episode.h"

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
             py::arg("komi") = 0.0f)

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

    // --- MCTS ---
    m.def("create_mcts", [](
        py::object predict_fn,
        int num_sims, int top_k, float gumbel_scale,
        float maxvisit_init, float value_scale, uint64_t seed
    ) {
        // For create_mcts, predict_fn is stored long-term — must copy by value.
        // The MCTS object outlives this function call, so we need to own the py::object.
        // GIL is held here so the copy is safe.
        PredictFn cpp_predict = [predict_fn](const float* tensor) -> std::pair<std::vector<float>, float> {
            py::gil_scoped_acquire acquire;
            py::array_t<float> tensor_np({NUM_PLANES, N, N});
            std::memcpy(tensor_np.mutable_data(), tensor, TENSOR_SIZE * sizeof(float));

            py::tuple result = predict_fn(tensor_np).cast<py::tuple>();
            py::array_t<float> pi_arr = result[0].cast<py::array_t<float>>();
            float v = result[1].cast<float>();

            std::vector<float> pi(ACTION_SIZE);
            std::memcpy(pi.data(), pi_arr.data(), ACTION_SIZE * sizeof(float));
            return {pi, v};
        };

        WallGoGame* game = new WallGoGame();
        return std::make_unique<MCTS>(*game, cpp_predict, num_sims, top_k,
                                      gumbel_scale, maxvisit_init, value_scale, seed);
    }, py::arg("predict_fn"), py::arg("num_sims") = 100,
       py::arg("top_k") = 16, py::arg("gumbel_scale") = 1.0f,
       py::arg("maxvisit_init") = 50.0f, py::arg("value_scale") = 0.1f,
       py::arg("seed") = 42);

    py::class_<MCTS>(m, "MCTS")
        .def("getActionProb", [](MCTS& mcts, const Board& board, float temp, int num_sims) {
            py::array_t<float> probs({ACTION_SIZE});
            {
                py::gil_scoped_release release;
                mcts.getActionProb(board, temp, num_sims, probs.mutable_data());
            }
            return probs;
        }, py::arg("board"), py::arg("temp") = 1.0f, py::arg("num_sims") = 0)
        .def("clear", &MCTS::clear)
    ;

    // --- Episode runner (legacy per-call callback) ---
    m.def("run_episode", [](
        py::object predict_fn,
        int num_mcts_sims,
        int temp_threshold,
        float playout_cap_prob,
        int gumbel_top_k,
        float gumbel_scale,
        float maxvisit_init,
        float value_scale,
        uint64_t seed
    ) -> py::list {
        PredictFn cpp_predict = [&predict_fn](const float* tensor) -> std::pair<std::vector<float>, float> {
            py::gil_scoped_acquire acquire;
            py::array_t<float> tensor_np({NUM_PLANES, N, N});
            std::memcpy(tensor_np.mutable_data(), tensor, TENSOR_SIZE * sizeof(float));

            py::tuple result = predict_fn(tensor_np).cast<py::tuple>();
            py::array_t<float> pi_arr = result[0].cast<py::array_t<float>>();
            float v = result[1].cast<float>();

            std::vector<float> pi(ACTION_SIZE);
            std::memcpy(pi.data(), pi_arr.data(), ACTION_SIZE * sizeof(float));
            return {pi, v};
        };

        std::vector<TrainingExample> examples;
        {
            py::gil_scoped_release release;
            examples = ::run_episode(cpp_predict, num_mcts_sims, temp_threshold,
                                     playout_cap_prob, gumbel_top_k, gumbel_scale,
                                     maxvisit_init, value_scale, seed);
        }

        // Convert to Python list of 5-tuples matching Coach._run_episode format
        py::list result;
        for (auto& ex : examples) {
            // Board tensor: numpy (17, 7, 7)
            py::array_t<float> tensor_np({NUM_PLANES, N, N});
            std::memcpy(tensor_np.mutable_data(), ex.board_tensor, TENSOR_SIZE * sizeof(float));

            // Policy: numpy (833,) or None
            py::object policy_obj;
            if (ex.has_policy) {
                py::array_t<float> pi_np({ACTION_SIZE});
                std::memcpy(pi_np.mutable_data(), ex.policy, ACTION_SIZE * sizeof(float));
                policy_obj = pi_np;
            } else {
                policy_obj = py::none();
            }

            // Ownership: numpy (7, 7)
            py::array_t<float> own_np({N, N});
            std::memcpy(own_np.mutable_data(), ex.ownership, N * N * sizeof(float));

            result.append(py::make_tuple(
                tensor_np,
                policy_obj,
                ex.value,
                own_np,
                ex.score
            ));
        }
        return result;
    },
    py::arg("predict_fn"),
    py::arg("num_mcts_sims") = 400,
    py::arg("temp_threshold") = 25,
    py::arg("playout_cap_prob") = 1.0f,
    py::arg("gumbel_top_k") = 16,
    py::arg("gumbel_scale") = 1.0f,
    py::arg("maxvisit_init") = 50.0f,
    py::arg("value_scale") = 0.1f,
    py::arg("seed") = 42
    );

    // --- CppBatcher: C++ batch queue for inference (eliminates per-call GIL) ---
    m.def("create_batcher", [](
        py::object model_forward_fn,
        int max_batch,
        int timeout_us
    ) {
        // model_forward_fn: Python callable that takes (batch_np: ndarray[B,17,7,7])
        // and returns (pi_np: ndarray[B,833], v_np: ndarray[B,1])
        // We copy model_forward_fn by value since the batcher outlives this call.
        BatchPredictFn batch_fn = [model_forward_fn](
            const float* tensors, int batch_size, float* out_pi, float* out_v
        ) {
            py::gil_scoped_acquire acquire;

            // Create batch tensor: (batch_size, 17, 7, 7)
            py::array_t<float> batch_np({batch_size, NUM_PLANES, N, N});
            std::memcpy(batch_np.mutable_data(), tensors,
                        batch_size * TENSOR_SIZE * sizeof(float));

            // Call Python model forward
            py::tuple result = model_forward_fn(batch_np).cast<py::tuple>();
            py::array_t<float> pi_arr = result[0].cast<py::array_t<float>>();
            py::array_t<float> v_arr = result[1].cast<py::array_t<float>>();

            // Copy results out
            std::memcpy(out_pi, pi_arr.data(),
                        batch_size * ACTION_SIZE * sizeof(float));
            // v_arr may be (B,1) or (B,) — handle both
            auto v_info = v_arr.request();
            const float* v_data = static_cast<const float*>(v_info.ptr);
            for (int i = 0; i < batch_size; ++i)
                out_v[i] = v_data[i];
        };

        return std::make_unique<CppBatcher>(batch_fn, max_batch, timeout_us);
    },
    py::arg("model_forward_fn"),
    py::arg("max_batch") = 64,
    py::arg("timeout_us") = 500
    );

    py::class_<CppBatcher>(m, "CppBatcher")
        .def("stop", &CppBatcher::stop)
        .def("stats", [](const CppBatcher& b) {
            auto s = b.stats();
            return py::make_tuple(s.total_evals, s.total_batches);
        })
    ;

    // --- Batched episode runner ---
    m.def("run_episode_batched", [](
        CppBatcher& batcher,
        int num_mcts_sims,
        int temp_threshold,
        float playout_cap_prob,
        int gumbel_top_k,
        float gumbel_scale,
        float maxvisit_init,
        float value_scale,
        uint64_t seed
    ) -> py::list {
        std::vector<TrainingExample> examples;
        {
            py::gil_scoped_release release;
            examples = ::run_episode_batched(&batcher, num_mcts_sims, temp_threshold,
                                             playout_cap_prob, gumbel_top_k, gumbel_scale,
                                             maxvisit_init, value_scale, seed);
        }

        // Convert to Python — same format as run_episode
        py::list result;
        for (auto& ex : examples) {
            py::array_t<float> tensor_np({NUM_PLANES, N, N});
            std::memcpy(tensor_np.mutable_data(), ex.board_tensor, TENSOR_SIZE * sizeof(float));

            py::object policy_obj;
            if (ex.has_policy) {
                py::array_t<float> pi_np({ACTION_SIZE});
                std::memcpy(pi_np.mutable_data(), ex.policy, ACTION_SIZE * sizeof(float));
                policy_obj = pi_np;
            } else {
                policy_obj = py::none();
            }

            py::array_t<float> own_np({N, N});
            std::memcpy(own_np.mutable_data(), ex.ownership, N * N * sizeof(float));

            result.append(py::make_tuple(tensor_np, policy_obj, ex.value, own_np, ex.score));
        }
        return result;
    },
    py::arg("batcher"),
    py::arg("num_mcts_sims") = 400,
    py::arg("temp_threshold") = 25,
    py::arg("playout_cap_prob") = 1.0f,
    py::arg("gumbel_top_k") = 16,
    py::arg("gumbel_scale") = 1.0f,
    py::arg("maxvisit_init") = 50.0f,
    py::arg("value_scale") = 0.1f,
    py::arg("seed") = 42
    );
}
