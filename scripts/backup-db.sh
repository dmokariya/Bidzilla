#!/usr/bin/env bash
# Consistent SQLite backup using the sqlite3 .backup command.
# Retention: 14 daily backups by age, at most 21 files.
set -euo pipefail
cd "$(dirname "$0")/.."

DB="${DATABASE_PATH:-prisma/dev.db}"
OUT_DIR=".runtime/backups"
mkdir -p "$OUT_DIR"

if [ ! -f "$DB" ]; then
  echo "[backup] database not found: $DB" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$OUT_DIR/bidzilla-$STAMP.db"
sqlite3 "$DB" ".backup '$TARGET'"
echo "[backup] wrote $TARGET ($(du -h "$TARGET" | cut -f1))"

# Delete backups older than 14 days and keep at most 21 files.
find "$OUT_DIR" -type f -name 'bidzilla-*.db' -mtime +14 -delete 2>/dev/null || true
COUNT="$(find "$OUT_DIR" -type f -name 'bidzilla-*.db' | wc -l | tr -d ' ')"
if [ "$COUNT" -gt 21 ]; then
  find "$OUT_DIR" -type f -name 'bidzilla-*.db' | sort | head -n "-$((COUNT - 21))" | while read -r old; do
    rm -f "$old"
  done
fi
