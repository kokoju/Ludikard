#!/usr/bin/env bash
# Levanta SQL Server y aplica las migraciones. Se ejecuta en la VM.
set -euo pipefail

COMPOSE_FILE="docker-compose.yml"
DB_SERVICE="LudikardDB"
MIGRATION_SERVICE="flyway"
BACKEND_SERVICE="backend"
FRONTEND_SERVICE="frontend"
HEALTH_URL="http://127.0.0.1:8000/health_router/health"
RESET_DB=true   # true: borra la base de datos en cada deploy
SYNC_ENV=true

cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  echo "Falta el archivo .env en $(pwd)" >&2
  exit 1
fi

dc() { docker compose -f "$COMPOSE_FILE" "$@"; }

if [[ "$RESET_DB" == "true" ]]; then
  dc down -v --remove-orphans
fi

if [[ "$SYNC_ENV" == "true" ]]; then
  cp .env.example .env
fi

if [[ ! -f .env ]]; then
  echo "Falta el archivo .env en $(pwd)" >&2
  exit 1
fi

dc up -d "$DB_SERVICE"
# 'run' espera a que la base esté healthy y falla si la migración falla
dc run --rm -T "$MIGRATION_SERVICE"

dc up -d --build "$BACKEND_SERVICE"
curl -fsS --retry 15 --retry-delay 3 --retry-all-errors "$HEALTH_URL"

dc up -d --force-recreate "$FRONTEND_SERVICE"