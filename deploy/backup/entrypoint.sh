#!/usr/bin/env bash
set -euo pipefail

SCHEDULE="${BACKUP_SCHEDULE:-0 2 * * *}"
CRONTAB_FILE="/tmp/backup.crontab"

printf '%s /usr/local/bin/backup.sh\n' "$SCHEDULE" > "$CRONTAB_FILE"
touch /tmp/backup-worker.alive

exec supercronic "$CRONTAB_FILE"
