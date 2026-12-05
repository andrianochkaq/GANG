#!/usr/bin/env bash
# End-to-end tests: starts the stack with a stand-in for the LLM provider,
# runs the Playwright journeys in e2e/ and stops the stack again.
#
#   bash scripts/e2e.sh                 all journeys
#   bash scripts/e2e.sh receipt         only the files matching "receipt"
#
# Needs Docker and Node 20. Stop the development stack first: both use the
# ports 5173, 8000 and 8025. CI sets E2E_INSTALL_ARGS=--with-deps.
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose -p freecook-e2e -f docker-compose.yml -f docker-compose.e2e.yml)

# The backend runs as user 1000 and writes uploads here.
mkdir -p e2e/media
chmod 777 e2e/media

stop_stack() { "${compose[@]}" down -v --remove-orphans; }
trap stop_stack EXIT

show_logs() { "${compose[@]}" logs --tail=80 backend celery mock-ai frontend || true; }

echo "== e2e: starting the stack"
if ! "${compose[@]}" up -d --build --wait db redis mailpit mock-ai backend celery frontend; then
  echo "== e2e: the stack did not start, last lines of the services"
  show_logs
  exit 1
fi

# Categories and the product catalog are data, not migrations: without
# them no product can be added and no receipt line has a valid category.
echo "== e2e: loading the catalog"
"${compose[@]}" exec -T backend python manage.py load_catalog
"${compose[@]}" exec -T backend python manage.py load_conversions

echo "== e2e: running the journeys"
status=0
(
  cd e2e
  npm install
  # shellcheck disable=SC2086
  npx playwright install ${E2E_INSTALL_ARGS:-} chromium
  npx playwright test "$@"
) || status=$?

if [ "$status" != 0 ]; then
  echo "== e2e: failed, last lines of the services"
  show_logs
fi
exit "$status"
