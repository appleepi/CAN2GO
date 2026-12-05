#!/usr/bin/env bash
# Local Postgres 16 test cluster for CAN2GO (no Docker needed).
#
#   scripts/db/local.sh start          start the cluster (creates it on first run)
#   scripts/db/local.sh stop           stop the cluster
#   scripts/db/local.sh reset [--seed] recreate the test database: shim, then every
#                                      migration in name order, then (with --seed)
#                                      supabase/seed.sql
#   scripts/db/local.sh psql [args]    open psql on the test database
#
# Data and the Unix socket live in /tmp/can2go-pg, port 54331. Only the socket is
# used (no TCP listener), so it can't clash with another Postgres on this machine.
# wal_level=logical, as on Supabase, so the supabase_realtime publication is real.
#
# Postgres refuses to run as root. When this script runs as root it switches to the
# OS user "postgres"; as any other user it runs as that user. Either way the database
# superuser is called "postgres".
#
# supabase/tests/00_shim.sql fakes the bits of Supabase the migrations rely on
# (roles, auth.uid(), storage tables, the supabase_realtime publication). It is never a migration.

set -euo pipefail

PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PG_DIR="${CAN2GO_PG_DIR:-/tmp/can2go-pg}"
PG_DATA="$PG_DIR/data"
PG_PORT="${CAN2GO_PG_PORT:-54331}"
DB_NAME="can2go_test"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SHIM="$REPO_ROOT/supabase/tests/00_shim.sql"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
SEED="$REPO_ROOT/supabase/seed.sql"

# Run a command as the OS user that owns the cluster.
as_owner() {
  if [ "$(id -u)" -eq 0 ]; then
    runuser -u postgres -- "$@"
  else
    "$@"
  fi
}

is_running() {
  [ -f "$PG_DATA/PG_VERSION" ] && as_owner "$PG_BIN/pg_ctl" -D "$PG_DATA" status >/dev/null 2>&1
}

# psql against the cluster as the database superuser; stops at the first error.
run_psql() {
  local db="$1"
  shift
  PGOPTIONS="-c client_min_messages=warning" \
    "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$PG_DIR" -p "$PG_PORT" -U postgres -d "$db" "$@"
}

cmd_start() {
  if [ ! -d "$PG_DIR" ]; then
    mkdir -p "$PG_DIR"
    if [ "$(id -u)" -eq 0 ]; then chown postgres:postgres "$PG_DIR"; fi
  fi
  if [ ! -f "$PG_DATA/PG_VERSION" ]; then
    echo "db: creating cluster in $PG_DATA"
    as_owner "$PG_BIN/initdb" -D "$PG_DATA" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
  fi
  if is_running; then
    echo "db: already running (socket $PG_DIR, port $PG_PORT)"
    return
  fi
  as_owner "$PG_BIN/pg_ctl" -D "$PG_DATA" -l "$PG_DIR/postgres.log" -w \
    -o "-p $PG_PORT -k $PG_DIR -c listen_addresses='' -c wal_level=logical" start >/dev/null
  echo "db: started (socket $PG_DIR, port $PG_PORT)"
}

cmd_stop() {
  if is_running; then
    as_owner "$PG_BIN/pg_ctl" -D "$PG_DATA" -m fast -w stop >/dev/null
    echo "db: stopped"
  else
    echo "db: not running"
  fi
}

cmd_reset() {
  local with_seed="no"
  if [ "${1:-}" = "--seed" ]; then with_seed="yes"; fi

  cmd_start
  run_psql postgres -c "DROP DATABASE IF EXISTS $DB_NAME WITH (FORCE);"
  run_psql postgres -c "CREATE DATABASE $DB_NAME;"

  # Each file runs in its own psql session, so the search_path that the shim sets on
  # the database (public, extensions) applies to every migration, as on Supabase.
  echo "db: applying shim"
  run_psql "$DB_NAME" -f "$SHIM"

  shopt -s nullglob
  local files=("$MIGRATIONS_DIR"/*.sql)
  shopt -u nullglob
  for file in "${files[@]}"; do
    echo "db: applying $(basename "$file")"
    run_psql "$DB_NAME" -f "$file"
  done

  if [ "$with_seed" = "yes" ]; then
    if [ -f "$SEED" ]; then
      echo "db: applying seed.sql"
      run_psql "$DB_NAME" -f "$SEED"
    else
      echo "db: no supabase/seed.sql yet, skipping seed"
    fi
  fi
  echo "db: $DB_NAME is ready"
}

cmd_psql() {
  cmd_start >/dev/null
  run_psql "$DB_NAME" "$@"
}

case "${1:-}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  reset) shift; cmd_reset "$@" ;;
  psql) shift; cmd_psql "$@" ;;
  *)
    echo "usage: $0 start | stop | reset [--seed] | psql [psql args]" >&2
    exit 1
    ;;
esac
