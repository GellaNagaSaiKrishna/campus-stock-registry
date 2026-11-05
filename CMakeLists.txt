# Top-level build for project-group-27.
#
# The Stock Registry is a Next.js (Node.js/TypeScript) app, so CMake does not
# compile anything itself: it drives npm, giving one cross-platform entry point
# for installing, building, running and testing the project.
#
#   cmake --preset default            # configure (checks Node.js/npm)
#   cmake --build --preset default    # npm ci + next build
#   ctest --preset unit               # unit tests (no database needed)
#   ctest --preset all                # every test suite
#
# See stock-registry/CMakeLists.txt for the full target list.

cmake_minimum_required(VERSION 3.21)

project(project-group-27
  VERSION 0.1.0
  DESCRIPTION "Stock Registry with Low Stock Alert System"
  LANGUAGES NONE)

if(CMAKE_SOURCE_DIR STREQUAL CMAKE_BINARY_DIR)
  message(FATAL_ERROR
    "In-source builds are not allowed. Use a build directory, e.g.\n"
    "  cmake --preset default\n"
    "and delete CMakeCache.txt and CMakeFiles/ from the source tree.")
endif()

enable_testing()

add_subdirectory(stock-registry)
