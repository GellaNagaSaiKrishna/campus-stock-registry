# Project Number 28: Core Module (c) — Stock Registry with Low Stock Alert System

## System
Campus Infra Management System

## Project Details
| Field | Details |
|---|---|
| **Project No.** | 28 |
| **Module** | Core Module (c) — Stock Registry with an Alert System for Low Stock |
| **Parent System** | Campus Infra Management |
| **PI Name** | Sushobhan Sen |
| **PI Email** | sushobhan.sen@iitgn.ac.in |
| **PoC Email** | hemant.yadav@iitgn.ac.in |

## Description
This module forms part of the Campus Infra Management System and covers the **Stock Registry with an Alert System for Low Stock**, a core module responsible for maintaining a centralized inventory/stock registry for campus infrastructure materials and consumables. This module is to be implemented using React.

## Building and Running
The app lives in [`stock-registry/`](stock-registry/) (Next.js 14 + MySQL 8.0). There are three ways to run it.

### Docker (app + database in one command)
Needs Docker Desktop or Docker Engine with Compose v2.

```bash
cp .env.example .env          # optional: passwords, ports, SuperApp credentials
docker compose up --build     # http://localhost:3000
docker compose down           # stop (add -v to also wipe the database volume)
```

On first start, MySQL loads `stock-registry/database/schema.sql` and `seeds.sql`. MySQL is also published on `localhost:3307` for tools like MySQL Workbench.

### CMake (build, run and test through one entry point)
Needs CMake ≥ 3.21 and Node.js ≥ 18.17. CMake drives npm; it does not compile anything itself.

```bash
cmake --preset default              # configure into build/ (use --preset ninja for Ninja)
cmake --build --preset default      # npm ci + next build
cmake --build build --target dev    # development server
ctest --preset unit                 # unit tests (no database needed)
ctest --preset all                  # every test suite
```

Other targets: `start`, `test_unit`, `test_integration`, `test_e2e`, `test_fuzz`, `test_mutation`, `test_all`, and `docker_build` / `docker_up` / `docker_down` when Docker is installed.

### npm (directly)
```bash
cd stock-registry
cp .env.example .env.local    # MySQL connection, optional SuperApp credentials
npm ci
npm run dev                   # http://localhost:3000
npm run test:unit             # see stock-registry/testing/README.md for all suites
```

### SuperApp Global Calendar
Custom calendar events are mirrored to the central SuperApp calendar, and other modules' events appear on the Campus Calendar, when `SUPERAPP_CALENDAR_BASE_URL`, `SUPERAPP_MODULE_KEY` and `SUPERAPP_MODULE_TOKEN` are set. These are server-side secrets: never prefix them with `NEXT_PUBLIC_` or commit them. Without them, events stay local to this module.

## Weekly Reports
Every report must include:

- **Task status** — list the tasks completed, those in progress, and those that are planned.
- **Problems** — list of problems encountered, if any.
- **Time tracking** — time spent by each team member on each task in the previous week.
- **PoC meeting** — when the last meeting with the PoC took place.
- **Build date** — date of the current build (must be within the last two days).
- **Test results** — results of tests on the build: total number of tests and number of unsuccessful tests.
- **Defects** — list of defects found in QA.
