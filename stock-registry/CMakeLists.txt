# Stock Registry (Next.js app) build targets.
#
# Targets
#   deps              npm ci (reruns only when package.json / package-lock.json change)
#   app               next build  (part of the default "all" target)
#   dev               next dev    (development server, http://localhost:3000)
#   start             next start  (serves the production build; builds first)
#   test_unit         unit tests (no database needed)
#   test_integration  API + library tests against a throwaway MySQL server
#   test_e2e          end-to-end tests against the running app
#   test_fuzz         fuzz tests
#   test_mutation     mutation testing of the unit suite
#   test_all          every suite, with coverage
#
# The same suites are registered with CTest (labels: unit, integration, e2e,
# fuzz, mutation; plus "db" for suites that start MySQL), so
#   ctest --test-dir build -L unit
# works as well as the targets above.
#
# npm writes node_modules/ and .next/ inside this directory, as it does when
# run by hand; the CMake build directory only holds CMake's own files.

set(APP_DIR "${CMAKE_CURRENT_SOURCE_DIR}")

# ---------------------------------------------------------------------------
# Toolchain: Node.js >= 18.17 (Next.js 14 minimum) and npm
# ---------------------------------------------------------------------------
find_program(NODE_EXECUTABLE NAMES node nodejs REQUIRED)
# On Windows npm is a .cmd shim; prefer it so it can be executed directly.
find_program(NPM_EXECUTABLE NAMES npm.cmd npm REQUIRED)

execute_process(
  COMMAND "${NODE_EXECUTABLE}" --version
  OUTPUT_VARIABLE NODE_VERSION_RAW
  OUTPUT_STRIP_TRAILING_WHITESPACE
  COMMAND_ERROR_IS_FATAL ANY)
string(REGEX REPLACE "^v" "" NODE_VERSION "${NODE_VERSION_RAW}")
if(NODE_VERSION VERSION_LESS "18.17")
  message(FATAL_ERROR "Node.js >= 18.17 is required (found ${NODE_VERSION} at ${NODE_EXECUTABLE}).")
endif()
message(STATUS "Node.js ${NODE_VERSION}: ${NODE_EXECUTABLE}")
message(STATUS "npm: ${NPM_EXECUTABLE}")

# Run npm in the app directory with a clean CI-style environment.
set(NPM_COMMAND "${CMAKE_COMMAND}" -E env NEXT_TELEMETRY_DISABLED=1 -- "${NPM_EXECUTABLE}")

# ---------------------------------------------------------------------------
# deps: npm ci, re-run only when the manifest or lockfile changes.
# npm writes node_modules/.package-lock.json on every install, so it is a
# reliable output stamp.
# ---------------------------------------------------------------------------
set(DEPS_STAMP "${APP_DIR}/node_modules/.package-lock.json")
add_custom_command(
  OUTPUT "${DEPS_STAMP}"
  COMMAND ${NPM_COMMAND} ci --no-audit --no-fund
  DEPENDS "${APP_DIR}/package.json" "${APP_DIR}/package-lock.json"
  WORKING_DIRECTORY "${APP_DIR}"
  COMMENT "Installing npm dependencies (npm ci)"
  USES_TERMINAL
  VERBATIM)
add_custom_target(deps DEPENDS "${DEPS_STAMP}")

# ---------------------------------------------------------------------------
# app: production build (next build). Rebuilds when sources or config change.
# ---------------------------------------------------------------------------
file(GLOB_RECURSE APP_SOURCES CONFIGURE_DEPENDS
  "${APP_DIR}/src/*.ts"
  "${APP_DIR}/src/*.tsx"
  "${APP_DIR}/src/*.css"
  "${APP_DIR}/public/*")
set(APP_CONFIG_FILES
  "${APP_DIR}/next.config.js"
  "${APP_DIR}/tsconfig.json"
  "${APP_DIR}/tailwind.config.ts"
  "${APP_DIR}/postcss.config.mjs")

set(BUILD_STAMP "${CMAKE_CURRENT_BINARY_DIR}/next-build.stamp")
add_custom_command(
  OUTPUT "${BUILD_STAMP}"
  COMMAND ${NPM_COMMAND} run build
  COMMAND "${CMAKE_COMMAND}" -E touch "${BUILD_STAMP}"
  DEPENDS "${DEPS_STAMP}" ${APP_SOURCES} ${APP_CONFIG_FILES}
  WORKING_DIRECTORY "${APP_DIR}"
  COMMENT "Building the Stock Registry (next build)"
  USES_TERMINAL
  VERBATIM)
add_custom_target(app ALL DEPENDS "${BUILD_STAMP}")

# ---------------------------------------------------------------------------
# Run targets (long-running; stop with Ctrl+C)
# ---------------------------------------------------------------------------
add_custom_target(dev
  COMMAND ${NPM_COMMAND} run dev
  WORKING_DIRECTORY "${APP_DIR}"
  DEPENDS deps
  COMMENT "Starting the development server (next dev)"
  USES_TERMINAL
  VERBATIM)

add_custom_target(start
  COMMAND ${NPM_COMMAND} run start
  WORKING_DIRECTORY "${APP_DIR}"
  DEPENDS app
  COMMENT "Serving the production build (next start)"
  USES_TERMINAL
  VERBATIM)

# ---------------------------------------------------------------------------
# Test suites: one build target and one CTest test per suite, all driven by
# testing/run-tests.mjs (which starts MySQL / the app server as needed).
# ---------------------------------------------------------------------------
function(stock_registry_suite name script labels timeout)
  add_custom_target(test_${name}
    COMMAND ${NPM_COMMAND} run ${script}
    WORKING_DIRECTORY "${APP_DIR}"
    DEPENDS deps
    COMMENT "Running ${name} tests (npm run ${script})"
    USES_TERMINAL
    VERBATIM)

  add_test(NAME stock_registry.${name}
    COMMAND ${NPM_COMMAND} run ${script}
    WORKING_DIRECTORY "${APP_DIR}")
  set_tests_properties(stock_registry.${name} PROPERTIES
    LABELS "${name};${labels}"
    TIMEOUT ${timeout}
    # Each DB suite starts its own MySQL server and the e2e suite also binds
    # an HTTP port, so never run suites in parallel.
    RUN_SERIAL TRUE
    # The deps fixture installs node_modules before any suite runs.
    FIXTURES_REQUIRED stock_registry_deps)
endfunction()

#                    suite       npm script       extra labels  timeout (s)
stock_registry_suite(unit        test:unit        ""  300)
stock_registry_suite(integration test:integration db  1200)
stock_registry_suite(e2e         test:e2e         db  1800)
stock_registry_suite(fuzz        test:fuzz        db  1200)
stock_registry_suite(mutation    test:mutation    ""  1800)

add_custom_target(test_all
  COMMAND ${NPM_COMMAND} run test:all
  WORKING_DIRECTORY "${APP_DIR}"
  DEPENDS deps
  COMMENT "Running every test suite with coverage (npm run test:all)"
  USES_TERMINAL
  VERBATIM)

# CTest fixture: make sure dependencies are installed before any suite runs,
# even when ctest is invoked without building first.
add_test(NAME stock_registry.deps
  COMMAND "${CMAKE_COMMAND}" --build "${CMAKE_BINARY_DIR}" --target deps)
set_tests_properties(stock_registry.deps PROPERTIES
  FIXTURES_SETUP stock_registry_deps
  LABELS "setup"
  TIMEOUT 900)

# ---------------------------------------------------------------------------
# Docker targets (only when the docker CLI is installed). These wrap
# ../docker-compose.yml, which runs the app together with MySQL 8.0.
# ---------------------------------------------------------------------------
find_program(DOCKER_EXECUTABLE NAMES docker)
if(DOCKER_EXECUTABLE)
  set(COMPOSE_FILE "${CMAKE_SOURCE_DIR}/docker-compose.yml")
  message(STATUS "docker: ${DOCKER_EXECUTABLE} (targets docker_build, docker_up, docker_down)")

  add_custom_target(docker_build
    COMMAND "${DOCKER_EXECUTABLE}" compose -f "${COMPOSE_FILE}" build
    WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
    COMMENT "Building the stock-registry Docker image"
    USES_TERMINAL
    VERBATIM)

  add_custom_target(docker_up
    COMMAND "${DOCKER_EXECUTABLE}" compose -f "${COMPOSE_FILE}" up --build -d
    WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
    COMMENT "Starting the app and MySQL with Docker Compose (http://localhost:3000)"
    USES_TERMINAL
    VERBATIM)

  add_custom_target(docker_down
    COMMAND "${DOCKER_EXECUTABLE}" compose -f "${COMPOSE_FILE}" down
    WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
    COMMENT "Stopping the Docker Compose stack"
    USES_TERMINAL
    VERBATIM)
else()
  message(STATUS "docker: not found (Docker targets disabled)")
endif()
