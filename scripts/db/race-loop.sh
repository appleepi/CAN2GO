#!/usr/bin/env bash
# NFR-03 (plan §8.5): runs the order race tests N times in a row (default 10)
# against the local test database; stops at the first failure. Each run fires
# 20 simultaneous place_order calls per race on separate connections:
#   #1 same request ID -> exactly 1 order
#   #2 5 servings, 20 one-serving orders -> exactly 5 succeed, servings 0
#   #4 20 customers -> pickup numbers 1-20
#   #3 (Phase 5) ₱100 available, 5 parallel ₱60 credit orders -> exactly 1
#   and two dishes in opposite orders -> no deadlocks
# plus the Phase 7 races (tests/db/08_races.test.ts), each a few rounds:
#   (a) a credit payment and a void of the charge on one account
#   (b) two hand-overs charging one account -> exactly one charged
#   (c) two admins demoting each other -> one wins, an admin is always left
#   (d) two staff tapping Start preparing on one order -> one moves it
#   (e) two payments for one order -> one settles it
#   npm run test:race            10 runs
#   npm run test:race -- 30      30 runs
set -euo pipefail
RUNS="${1:-10}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"
bash scripts/db/local.sh reset >/dev/null
pass=0
for i in $(seq 1 "$RUNS"); do
  if npx vitest run --config vitest.db.config.mts tests/db/03_orders.test.ts tests/db/05_credit.test.ts tests/db/08_races.test.ts -t "race" >"/tmp/can2go-race-$i.log" 2>&1; then
    pass=$((pass + 1))
    echo "race run $i/$RUNS: pass ($(grep -Eo 'Tests +[0-9]+ passed' "/tmp/can2go-race-$i.log" | head -1))"
  else
    echo "race run $i/$RUNS: FAIL (log: /tmp/can2go-race-$i.log)"
    tail -30 "/tmp/can2go-race-$i.log"
    echo "NFR-03: $pass of $RUNS runs passed before the failure"
    exit 1
  fi
done
echo "NFR-03: the race tests passed $pass runs in a row"
