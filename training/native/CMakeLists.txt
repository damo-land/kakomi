cmake_minimum_required(VERSION 3.18)
project(wallgo_native LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

find_package(pybind11 REQUIRED)

pybind11_add_module(wallgo_native
    src/board.cpp
    src/game.cpp
    src/mcts.cpp
    src/episode.cpp
    src/cpp_batcher.cpp
    src/bindings.cpp
)

target_include_directories(wallgo_native PRIVATE src)
target_compile_options(wallgo_native PRIVATE -O3 -march=native -Wall -Wextra -Wpedantic)
