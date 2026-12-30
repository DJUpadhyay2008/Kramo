#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
if [ "${APP_ENV:-development}" = "production" ]; then
  exec uvicorn backend.main:app --host "${HOST:-0.0.0.0}" --port "${PORT:-8000}"
else
  exec uvicorn backend.main:app --host "${HOST:-127.0.0.1}" --port "${PORT:-8000}" --reload
fi
