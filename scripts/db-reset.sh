#!/usr/bin/env bash
# Rebuild the local verification database (vanilla Postgres + Supabase stubs).
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres}
psql -q -c "drop database if exists quorum" -c "create database quorum"
for f in supabase/tests/00_stubs.sql supabase/migrations/*.sql supabase/seed.sql; do
  psql -q -d quorum -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v NOTICE || true
done
