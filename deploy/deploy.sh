#!/usr/bin/env bash
# Zero-downtime-oriented deploy script with automatic rollback on failed healthcheck.
# Usage: ./deploy/deploy.sh <new_api_image_ref>
set -euo pipefail

NEW_IMAGE="${1:?Usage: $0 <new_api_image_ref>}"
APP_DIR="${APP_DIR:-/opt/cafe-erp}"
STAGING_DIR="${APP_DIR}/staging"
ENV_FILE="${APP_DIR}/deploy/.env.prod"
COMPOSE_FILE="${APP_DIR}/deploy/docker-compose.prod.yml"
STATE_FILE="${APP_DIR}/.last_good_image"
WEB_DIST_DIR="${APP_DIR}/apps/web/dist"
WEB_DIST_BACKUP="${APP_DIR}/apps/web/dist.prev"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:4000/healthz}"

PREV_IMAGE="$(cat "${STATE_FILE}" 2>/dev/null || true)"

rollback() {
  echo "[deploy] Healthcheck failed — starting automatic rollback..." >&2
  if [[ -d "${WEB_DIST_BACKUP}" ]]; then
    rm -rf "${WEB_DIST_DIR}"
    mv "${WEB_DIST_BACKUP}" "${WEB_DIST_DIR}"
  fi
  if [[ -n "${PREV_IMAGE}" ]]; then
    API_IMAGE="${PREV_IMAGE}" docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" pull api
    API_IMAGE="${PREV_IMAGE}" docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d --no-deps api caddy
    echo "[deploy] Rolled back API to ${PREV_IMAGE}" >&2
  else
    echo "[deploy] WARNING: no previous image recorded in ${STATE_FILE}" >&2
  fi
  exit 1
}

# 1. Stage updated compose/Caddyfile/kong and web static assets
mkdir -p "${APP_DIR}/deploy" "${APP_DIR}/apps/web"
cp "${STAGING_DIR}/docker-compose.prod.yml" "${COMPOSE_FILE}"
cp "${STAGING_DIR}/Caddyfile" "${APP_DIR}/deploy/Caddyfile"
cp "${STAGING_DIR}/kong.yml" "${APP_DIR}/deploy/kong.yml"

if [[ -f "${STAGING_DIR}/web-dist.tar.gz" ]]; then
  rm -rf "${WEB_DIST_BACKUP}"
  if [[ -d "${WEB_DIST_DIR}" ]]; then
    cp -a "${WEB_DIST_DIR}" "${WEB_DIST_BACKUP}"
  fi
  rm -rf "${WEB_DIST_DIR}"
  mkdir -p "${WEB_DIST_DIR}"
  tar -xzf "${STAGING_DIR}/web-dist.tar.gz" -C "${WEB_DIST_DIR}"
fi

# 2. Pull & start updated stack
API_IMAGE="${NEW_IMAGE}" docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" pull api
API_IMAGE="${NEW_IMAGE}" docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d --remove-orphans

# 3. Verify healthcheck inside API container (up to 60s)
HEALTH_OK=0
for i in $(seq 1 20); do
  if docker exec cafe-erp-api node -e "fetch('${HEALTH_URL}').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    HEALTH_OK=1
    break
  fi
  sleep 3
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  rollback
fi

# 4. Persist last known good image for future rollback
echo "${NEW_IMAGE}" > "${STATE_FILE}"
rm -rf "${WEB_DIST_BACKUP}"
echo "[deploy] SUCCESS: ${NEW_IMAGE} is healthy."
