#!/bin/sh
# Runs before Nginx starts (from /docker-entrypoint.d).
# Until Let's Encrypt has issued a certificate, Nginx needs some certificate
# to start on 443, so a one-day self-signed one is created. A watcher then
# reloads Nginx when the certificate file changes (first issue, renewal).
set -eu

live="/etc/letsencrypt/live/${DOMAIN}"

if [ ! -s "${live}/fullchain.pem" ]; then
  echo "No certificate yet, creating a temporary self-signed one."
  mkdir -p "${live}"
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -subj "/CN=${DOMAIN}" \
    -keyout "${live}/privkey.pem" -out "${live}/fullchain.pem" 2>/dev/null
fi

(
  last=$(cksum "${live}/fullchain.pem" 2>/dev/null || echo none)
  while sleep 300; do
    now=$(cksum "${live}/fullchain.pem" 2>/dev/null || echo none)
    if [ "${now}" != "${last}" ] && nginx -s reload; then
      last="${now}"
    fi
  done
) >/dev/null 2>&1 &
