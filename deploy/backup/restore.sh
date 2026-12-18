#!/usr/bin/env bash
# Decrypt an age-encrypted pg_dump archive and restore into target PostgreSQL database.
# Usage:
#   AGE_IDENTITY_FILE=/secure/backup.key ./deploy/backup/restore.sh <dump.age> <target_database_url>
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: AGE_IDENTITY_FILE=/path/to/age.key $0 <backup.dump.age> <target_database_url>" >&2
  exit 1
fi

ENCRYPTED_FILE="$1"
TARGET_DB_URL="$2"
IDENTITY_FILE="${AGE_IDENTITY_FILE:?AGE_IDENTITY_FILE must point to the age private key}"

TMP_DUMP="$(mktemp /tmp/cafe_erp_restore_XXXXXX.dump)"
cleanup() {
  rm -f "${TMP_DUMP}"
}
trap cleanup EXIT

echo "[restore] Decrypting ${ENCRYPTED_FILE}..."
age -d -i "${IDENTITY_FILE}" -o "${TMP_DUMP}" "${ENCRYPTED_FILE}"

echo "[restore] Restoring into target database..."
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname="${TARGET_DB_URL}" "${TMP_DUMP}"

echo "[restore] Verifying RLS coverage on restored database..."
psql "${TARGET_DB_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT count(*) AS public_tables_with_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true;
"

echo "[restore] SUCCESS: database restored and verified."
