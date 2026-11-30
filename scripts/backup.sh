#!/usr/bin/env bash
# Database backups for the production stack (docker-compose.prod.yml).
#
#   scripts/backup.sh backup                 dump, check, upload, prune
#   scripts/backup.sh list                   list the backups in the bucket
#   scripts/backup.sh restore [name|latest] [database]
#                                            restore into an EMPTY database
#                                            (default: POSTGRES_DB)
#   scripts/backup.sh verify                 restore the latest backup into a
#                                            scratch database, check it, drop it
#
# Nightly, from the host cron (03:00):
#   0 3 * * * cd /opt/freecook && scripts/backup.sh backup >> backup.log 2>&1
#
# Settings come from the server .env or the environment (names only here):
#   POSTGRES_DB, POSTGRES_USER, S3_BUCKET_BACKUPS, S3_ACCESS_KEY,
#   S3_SECRET_KEY, S3_ENDPOINT (empty for AWS), S3_REGION (default
#   us-east-1), BACKUP_RETENTION_DAYS (default 14).
#
# Restore on a fresh server: `docker compose -f docker-compose.prod.yml up
# -d db`, run `scripts/backup.sh restore latest`, then start the rest.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env
COMPOSE=(docker compose -f docker-compose.prod.yml)
AWS_CLI_IMAGE=amazon/aws-cli:2.17.0
BACKUP_PREFIX=db
SCRATCH_DATABASE=freecook_restore_check

die() {
  echo "backup.sh: $*" >&2
  exit 1
}

# The .env is not sourced: some values contain spaces and brackets.
read_setting() {
  local name=$1 default=${2:-}
  local value=${!name:-}
  if [ -z "$value" ] && [ -f "$ENV_FILE" ]; then
    value=$(grep -E "^${name}=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- \
      | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//" || true)
  fi
  printf '%s' "${value:-$default}"
}

POSTGRES_DB=$(read_setting POSTGRES_DB freecook)
POSTGRES_USER=$(read_setting POSTGRES_USER freecook)
S3_BUCKET_BACKUPS=$(read_setting S3_BUCKET_BACKUPS)
S3_ACCESS_KEY=$(read_setting S3_ACCESS_KEY)
S3_SECRET_KEY=$(read_setting S3_SECRET_KEY)
S3_ENDPOINT=$(read_setting S3_ENDPOINT)
S3_REGION=$(read_setting S3_REGION us-east-1)
BACKUP_RETENTION_DAYS=$(read_setting BACKUP_RETENTION_DAYS 14)

require_storage() {
  [ -n "$S3_BUCKET_BACKUPS" ] || die "set S3_BUCKET_BACKUPS in .env"
  [ -n "$S3_ACCESS_KEY" ] || die "set S3_ACCESS_KEY in .env"
  [ -n "$S3_SECRET_KEY" ] || die "set S3_SECRET_KEY in .env"
}

# aws s3 <args>; $WORK_DIR is mounted at /data.
s3() {
  local endpoint_args=()
  if [ -n "$S3_ENDPOINT" ]; then
    endpoint_args=(--endpoint-url "$S3_ENDPOINT")
  fi
  docker run --rm \
    -e AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY" \
    -e AWS_SECRET_ACCESS_KEY="$S3_SECRET_KEY" \
    -e AWS_DEFAULT_REGION="$S3_REGION" \
    -v "${WORK_DIR}:/data" \
    "$AWS_CLI_IMAGE" ${endpoint_args[@]+"${endpoint_args[@]}"} s3 "$@"
}

psql_run() {
  "${COMPOSE[@]}" exec -T db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$@"
}

list_names() {
  s3 ls "s3://${S3_BUCKET_BACKUPS}/${BACKUP_PREFIX}/" \
    | awk '{print $4}' | grep -E '^freecook-.*\.dump$' | sort || true
}

latest_name() {
  local name
  name=$(list_names | tail -n 1)
  [ -n "$name" ] || die "no backups in the bucket"
  printf '%s' "$name"
}

make_work_dir() {
  WORK_DIR=$(mktemp -d)
  trap 'rm -rf "$WORK_DIR"' EXIT
}

do_backup() {
  require_storage
  make_work_dir
  local name="freecook-$(date -u +%Y%m%dT%H%M%SZ).dump"

  echo "Dumping ${POSTGRES_DB}..."
  "${COMPOSE[@]}" exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" \
    > "${WORK_DIR}/${name}"
  [ -s "${WORK_DIR}/${name}" ] || die "the dump is empty"
  "${COMPOSE[@]}" exec -T db pg_restore --list < "${WORK_DIR}/${name}" > /dev/null \
    || die "the dump cannot be read back"

  echo "Uploading ${name}..."
  s3 cp "/data/${name}" "s3://${S3_BUCKET_BACKUPS}/${BACKUP_PREFIX}/${name}" --only-show-errors

  # Names carry the UTC time, so they sort like dates. The backup just
  # uploaded is always newer than the cutoff.
  local cutoff old
  cutoff="freecook-$(date -u -d "-${BACKUP_RETENTION_DAYS} days" +%Y%m%dT%H%M%SZ).dump"
  for old in $(list_names); do
    if [[ "$old" < "$cutoff" ]]; then
      echo "Removing ${old}..."
      s3 rm "s3://${S3_BUCKET_BACKUPS}/${BACKUP_PREFIX}/${old}" --only-show-errors
    fi
  done
  echo "Backup done: ${name}"
}

database_exists() {
  [ "$(psql_run -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$1'")" = "1" ]
}

do_restore() {
  require_storage
  make_work_dir
  local name=${1:-latest} database=${2:-$POSTGRES_DB}
  if [ "$name" = latest ]; then
    name=$(latest_name)
  fi

  echo "Downloading ${name}..."
  s3 cp "s3://${S3_BUCKET_BACKUPS}/${BACKUP_PREFIX}/${name}" "/data/${name}" --only-show-errors

  if database_exists "$database"; then
    local table_count
    table_count=$(psql_run -d "$database" -tAc \
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
    [ "$table_count" = "0" ] || die "database ${database} is not empty (${table_count} tables)"
  else
    psql_run -d postgres -c "CREATE DATABASE \"${database}\"" > /dev/null
  fi

  echo "Restoring ${name} into ${database}..."
  "${COMPOSE[@]}" exec -T db pg_restore -U "$POSTGRES_USER" -d "$database" --no-owner \
    < "${WORK_DIR}/${name}"
  echo "Restore done: ${name} -> ${database}"
}

do_verify() {
  if database_exists "$SCRATCH_DATABASE"; then
    psql_run -d postgres -c "DROP DATABASE \"${SCRATCH_DATABASE}\"" > /dev/null
  fi
  do_restore latest "$SCRATCH_DATABASE"

  local migration_count
  migration_count=$(psql_run -d "$SCRATCH_DATABASE" -tAc "SELECT count(*) FROM django_migrations" || true)
  psql_run -d postgres -c "DROP DATABASE \"${SCRATCH_DATABASE}\"" > /dev/null
  if [ -z "$migration_count" ] || [ "$migration_count" -lt 1 ]; then
    die "verify failed: django_migrations is missing or empty"
  fi
  echo "Verify OK: the latest backup restores (${migration_count} migrations recorded)."
}

case "${1:-}" in
  backup) do_backup ;;
  list)
    require_storage
    make_work_dir
    list_names
    ;;
  restore) do_restore "${2:-latest}" "${3:-}" ;;
  verify) do_verify ;;
  *) die "usage: scripts/backup.sh backup|list|restore [name|latest] [database]|verify" ;;
esac
