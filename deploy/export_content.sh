#!/bin/sh
# Export the course content of the local dev database as a SQL file for Cloud SQL:
# courses, topics, slide-derived items (no author) and learning journeys. Nothing a learner
# made or did leaves this machine: no users, joined courses, student IDs, personal items,
# review states, review log, journey progress or pool data.
#
#   sh deploy/export_content.sh            # writes deploy/content.sql (git-ignored)
#
# Load it into a new, empty Cloud SQL database (see deploy/README.md). It only inserts, so
# loading it twice, or into a database that already has these courses, fails on the first
# duplicate key and changes nothing.
set -eu
cd "$(dirname "$0")/.."
OUT=deploy/content.sql

psql() { docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' ; }
dump() { docker compose exec -T db sh -c "pg_dump --data-only --no-owner --no-privileges -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -t export.$1"; }

psql <<'SQL'
DROP SCHEMA IF EXISTS export CASCADE;
CREATE SCHEMA export;
CREATE TABLE export.courses AS SELECT * FROM public.courses;
CREATE TABLE export.topics AS SELECT * FROM public.topics;
CREATE TABLE export.revision_items AS SELECT * FROM public.revision_items WHERE author_id IS NULL;
CREATE TABLE export.topic_journeys AS SELECT * FROM public.topic_journeys;
SQL

{
  echo "BEGIN;"
  # Parents before children, so the foreign keys hold row by row.
  for t in courses topics revision_items topic_journeys; do
    # Keep only the COPY blocks: pg_dump's SET lines name settings that Cloud SQL's
    # Postgres may not know, and its schema name is swapped for public.
    dump "$t" | awk '/^COPY /{on=1; sub(/^COPY export\./, "COPY public.")} on{print} /^\\\.$/{on=0}'
  done
  echo "COMMIT;"
} > "$OUT"

echo 'DROP SCHEMA export CASCADE;' | psql

echo "Wrote $OUT ($(du -h "$OUT" | cut -f1)):"
grep '^COPY ' "$OUT" | while read -r _ table _; do
  rows=$(awk -v t="COPY $table" 'index($0, t)==1{on=1; next} /^\\\.$/{on=0} on{n++} END{print n+0}' "$OUT")
  echo "  $table: $rows rows"
done
