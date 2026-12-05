#!/usr/bin/env bash
# NFR-01 database timing (plan §13 Phase 7): resets the LOCAL test database with
# the seed, then runs the menu/order load test and the year-of-data report
# timing. Never touches a real project. See scripts/perf/*.mjs for the options.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"
bash scripts/db/local.sh reset --seed >/dev/null
node scripts/perf/menu-order.mjs
node scripts/perf/reports.mjs
echo "perf:db: done. The local test database now holds the generated data; npm run test:db resets it."
