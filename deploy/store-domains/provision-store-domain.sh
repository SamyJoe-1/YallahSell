#!/usr/bin/env bash
# 090 — put ONE seller domain on nginx + Let's Encrypt. Called by the API (through
# a sudoers rule) when the seller connects / presses Check. No cron, no Caddy,
# no Cloudflare for SaaS.
#
#   provision-store-domain.sh shop.brand.com      add (idempotent)
#   provision-store-domain.sh --remove shop.brand.com
#
# Prints `ERROR: <sentence>` and exits 1 on an expected failure (the API shows
# the sentence to the seller). Install root-owned, mode 755 — see DEPLOY.md.
set -uo pipefail

fail() { echo "ERROR: $1"; exit 1; }

# shellcheck disable=SC1091
source /etc/store-domains.env 2>/dev/null || fail "Server is not configured for custom domains yet."
: "${LE_EMAIL:?}" "${CNAME_TARGET:?}"
STOREFRONT="${STOREFRONT:-http://127.0.0.1:3015}"
API="${API:-http://127.0.0.1:4000}"
WEBROOT="${WEBROOT:-/var/www/html}"
NGINX_DIR=/etc/nginx/conf.d
STATE=/var/lib/store-domains
HOST_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
mkdir -p "$STATE"

MODE=add
if [ "${1:-}" = "--remove" ]; then MODE=remove; shift; fi
HOST="${1:-}"
[[ "$HOST" =~ $HOST_RE ]] || fail "That does not look like a valid domain."
CONF="$NGINX_DIR/store-domain-$HOST.conf"

exec 9>/var/lock/store-domains.lock
flock -w 120 9 || fail "Server is busy, try again in a minute."

reload() { nginx -t >/dev/null 2>&1 && systemctl reload nginx; }

if [ "$MODE" = remove ]; then
  rm -f "$CONF"; reload; exit 0
fi

ips() { dig +short A "$1" @1.1.1.1 | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' || true; }
mine=$(ips "$HOST"); target=$(ips "$CNAME_TARGET")
{ [ -n "$mine" ] && grep -qxFf <(echo "$target") <(echo "$mine"); } \
  || fail "DNS for $HOST does not point to $CNAME_TARGET yet."

http_block() { cat <<EOF
server {
    listen 80;
    server_name $HOST;
    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 301 https://\$host\$request_uri; }
}
EOF
}

https_block() { cat <<EOF
server {
    listen 443 ssl;
    server_name $HOST;
    ssl_certificate /etc/letsencrypt/live/$HOST/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$HOST/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
    client_max_body_size 20M;

    location /graphql {
        proxy_pass $API/graphql;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    location /uploads/ {
        proxy_pass $API;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    location / {
        proxy_pass $STOREFRONT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
EOF
}

# Write a conf, keep it only if nginx accepts the whole config.
apply() {
  local old=""; [ -f "$CONF" ] && old=$(cat "$CONF")
  [ "$old" = "$1" ] && return 0
  printf '%s\n' "$1" > "$CONF"
  if ! nginx -t >/dev/null 2>&1; then
    if [ -n "$old" ]; then printf '%s\n' "$old" > "$CONF"; else rm -f "$CONF"; fi
    fail "Server rejected the configuration for $HOST."
  fi
  systemctl reload nginx
}

CERT="/etc/letsencrypt/live/$HOST/fullchain.pem"
if [ ! -f "$CERT" ]; then
  # Let's Encrypt bans a host after 5 failed validations / hour — pace retries.
  marker="$STATE/$HOST.tried"
  if [ -f "$marker" ] && [ -z "$(find "$marker" -mmin +10 2>/dev/null)" ]; then
    fail "Certificate request failed a moment ago. Try Check again in about 10 minutes."
  fi
  apply "$(http_block)"                       # port 80 first so the challenge is served
  touch "$marker"
  certbot certonly --webroot -w "$WEBROOT" -d "$HOST" --non-interactive --agree-tos \
    -m "$LE_EMAIL" --keep-until-expiring --deploy-hook "systemctl reload nginx" \
    >"$STATE/$HOST.log" 2>&1 \
    || fail "Could not get the SSL certificate yet. Check that the CNAME is correct, then try again in 10 minutes."
  rm -f "$marker"
fi

apply "$(http_block)
$(https_block)"
exit 0
