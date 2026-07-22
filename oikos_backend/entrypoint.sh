#!/bin/sh
set -eu

uv run --frozen --no-sync python manage.py migrate --noinput
uv run --frozen --no-sync python manage.py collectstatic --noinput

if [ -n "${OIKOS_ADMIN_PASSWORD:-}" ]; then
    uv run --frozen --no-sync python manage.py seed_admin
fi

exec "$@"
