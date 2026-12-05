#!/usr/bin/env bash
# Prints the RLS and privilege audit (scripts/audit/rls-audit.sql), NFR-02.
#   npm run audit:rls                                  the local test database
#   DATABASE_URL=postgresql://... npm run audit:rls    any database (read-only queries)
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SQL="$REPO_ROOT/scripts/audit/rls-audit.sql"

if [ -n "${DATABASE_URL:-}" ]; then
  psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" -f "$SQL"
else
  bash "$REPO_ROOT/scripts/db/local.sh" start >/dev/null
  bash "$REPO_ROOT/scripts/db/local.sh" psql -f "$SQL"
fi
