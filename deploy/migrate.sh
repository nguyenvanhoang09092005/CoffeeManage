#!/usr/bin/env bash
# Additive-only SQL migration runner (executed BEFORE container rollout).
# Tracks applied filenames in public.schema_migrations so every file runs exactly once.
set -euo pipefail

MIGRATIONS_DIR="${1:-supabase/migrations}"
DB_CONTAINER="${DB_CONTAINER:-cafe-erp-db}"
PGUSER="${PGUSER:-postgres}"
PGDATABASE="${PGDATABASE:-postgres}"

if [[ ! -d "${MIGRATIONS_DIR}" ]]; then
  echo "[migrate] ERROR: migrations directory not found: ${MIGRATIONS_DIR}" >&2
  exit 1
fi

run_psql() {
  docker exec -i "${DB_CONTAINER}" psql -U "${PGUSER}" -d "${PGDATABASE}" -v ON_ERROR_STOP=1 "$@"
}

run_psql <<'SQL'
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_migrations FROM PUBLIC;
SQL

for file in $(ls -1 "${MIGRATIONS_DIR}"/*.sql | sort); do
  base="$(basename "${file}")"
  already_applied="$(run_psql -t -A -c "SELECT 1 FROM public.schema_migrations WHERE filename = '${base}'" | tr -d '[:space:]')"
  if [[ "${already_applied}" == "1" ]]; then
    echo "[migrate] SKIP (already applied): ${base}"
    continue
  fi

  echo "[migrate] APPLY: ${base}"
  run_psql < "${file}"
  run_psql -c "INSERT INTO public.schema_migrations (filename) VALUES ('${base}');"
done

echo "[migrate] All additive migrations are up to date."
