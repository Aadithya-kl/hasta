# hasta-lite with CMake, for projects (and IDEs) that prefer it to the Makefile:
#
#   cmake -S embedded/hasta-lite -B build/hasta-lite
#   cmake --build build/hasta-lite
#   ctest --test-dir build/hasta-lite --output-on-failure
#
# Add it to a firmware project with add_subdirectory() and link `hasta_lite`.
cmake_minimum_required(VERSION 3.13)
project(hasta_lite C)

add_library(hasta_lite
  src/normalise.c
  src/static.c
  src/dynamic.c
  src/segmenter.c)
target_include_directories(hasta_lite PUBLIC include)
set_target_properties(hasta_lite PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED ON C_EXTENSIONS OFF)

find_library(MATH_LIBRARY m)
if(MATH_LIBRARY)
  target_link_libraries(hasta_lite PUBLIC ${MATH_LIBRARY})
endif()

if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(hasta_lite PRIVATE -Wall -Wextra -Werror -pedantic -Wshadow
    -Wconversion -Wdouble-promotion)
endif()

# The golden-vector test only makes sense when hasta-lite is the top-level project.
if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR)
  enable_testing()
  add_executable(test_main test/test_main.c)
  target_include_directories(test_main PRIVATE src test)
  target_link_libraries(test_main PRIVATE hasta_lite)
  set_target_properties(test_main PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED ON C_EXTENSIONS OFF)
  if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(test_main PRIVATE -Wall -Wextra -Werror -pedantic)
  endif()
  add_test(NAME golden COMMAND test_main)
endif()
