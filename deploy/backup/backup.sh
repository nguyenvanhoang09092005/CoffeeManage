#!/usr/bin/env bash
# Daily encrypted PostgreSQL backup (pg_dump + WAL archive) pushed offsite with >=30d retention.
# Required env: PGHOST, PGUSER, PGDATABASE, PGPASSWORD, AGE_RECIPIENT, OFFSITE_REMOTE
set -euo pipefail

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SPOOL_DIR="${BACKUP_SPOOL_DIR:-/var/spool/backup}"
WAL_DIR="${WAL_ARCHIVE_DIR:-/wal_archive}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
DUMP_RAW="${SPOOL_DIR}/cafe_erp_${TIMESTAMP}.dump"
DUMP_ENC="${DUMP_RAW}.age"
WAL_TAR_ENC="${SPOOL_DIR}/wal_${TIMESTAMP}.tar.gz.age"

notify_telegram() {
  local message="$1"
  if [[ -n "${TELEGRAM_BOT_TOKEN:-}" && -n "${TELEGRAM_CHAT_ID:-}" ]]; then
    curl -fsS -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
      -d "chat_id=${TELEGRAM_CHAT_ID}" \
      --data-urlencode "text=${message}" >/dev/null || true
  fi
}

cleanup() {
  rm -f "${DUMP_RAW}" "${DUMP_ENC}" "${WAL_TAR_ENC}"
}
trap cleanup EXIT

on_error() {
  notify_telegram "[CAFE-ERP][CRITICAL] Backup failed at ${TIMESTAMP} (host=${PGHOST:-unknown})"
}
trap on_error ERR

mkdir -p "${SPOOL_DIR}"

# 1. Logical consistent dump (custom compressed format)
pg_dump --format=custom --compress=6 --no-owner --no-privileges \
  -h "${PGHOST}" -p "${PGPORT:-5432}" -U "${PGUSER}" -d "${PGDATABASE}" \
  -f "${DUMP_RAW}"

# 2. Encrypt with age public key (asymmetric; private key stays offline / off-server)
age -r "${AGE_RECIPIENT}" -o "${DUMP_ENC}" "${DUMP_RAW}"
rm -f "${DUMP_RAW}"

# 3. Push encrypted dump offsite (S3/Backblaze B2/R2 via rclone)
rclone copyto "${DUMP_ENC}" "${OFFSITE_REMOTE}/dumps/cafe_erp_${TIMESTAMP}.dump.age"

# 4. Archive & encrypt WAL segments for Point-in-Time Recovery (RPO <= 15 minutes)
if [[ -d "${WAL_DIR}" ]] && [[ -n "$(ls -A "${WAL_DIR}" 2>/dev/null || true)" ]]; then
  tar -czf - -C "${WAL_DIR}" . | age -r "${AGE_RECIPIENT}" -o "${WAL_TAR_ENC}"
  rclone copyto "${WAL_TAR_ENC}" "${OFFSITE_REMOTE}/wal/wal_${TIMESTAMP}.tar.gz.age"
fi

# 5. Enforce retention >= 30 days on offsite storage
if [[ "${RETENTION_DAYS}" -lt 30 ]]; then
  RETENTION_DAYS=30
fi
rclone delete --min-age "${RETENTION_DAYS}d" "${OFFSITE_REMOTE}/dumps"
rclone delete --min-age "${RETENTION_DAYS}d" "${OFFSITE_REMOTE}/wal"

touch /tmp/backup-worker.alive
echo "[backup] Completed encrypted dump + WAL upload at ${TIMESTAMP} (retention=${RETENTION_DAYS}d)"
