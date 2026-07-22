#!/bin/sh
set -eu

uv run --frozen --no-sync python manage.py migrate --noinput
uv run --frozen --no-sync python manage.py collectstatic --noinput

exec "$@"

