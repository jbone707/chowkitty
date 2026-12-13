#!/usr/bin/env bash
# Runs the database checks against a throwaway local Postgres database. It only ever talks to
# the local socket (never a Supabase project), drops and recreates chowkitty_dbtest, loads a
# stand-in for Supabase's auth, applies every migration in order, then runs the checks.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=chowkitty_dbtest
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U "${PGUSER:-postgres}")
if [[ -n "${PGHOST:-}" && "${PGHOST}" != /* && "${PGHOST}" != localhost && "${PGHOST}" != 127.0.0.1 ]]; then
  echo "db-test refuses PGHOST=${PGHOST}: local databases only" >&2; exit 2
fi
"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
"${PSQL[@]}" -d $DB -f scripts/db-test/stub.sql
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -d $DB -f "$f"; done
"${PSQL[@]}" -d $DB -o /dev/null -f scripts/db-test/tests.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //'
