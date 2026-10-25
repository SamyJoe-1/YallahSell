#!/usr/bin/env bash
# 090 — host side of the dashboard → nginx bridge. Started by store-domains.path
# the moment the API drops a file into $Q/req. Not a cron: it runs only when
# there is a request, and exits when the folder is empty.
set -uo pipefail

Q=/var/lib/store-domains
PROV=/usr/local/bin/provision-store-domain.sh
HOST_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
ID_RE='^[a-f0-9]{24}$'

for f in "$Q"/req/*; do
  [ -f "$f" ] || continue
  id=$(basename "$f")
  line=$(head -c 400 "$f" | head -n 1)
  rm -f "$f"                                   # always empty req/ first, or the path unit loops
  [[ "$id" =~ $ID_RE ]] || continue
  op=${line%% *}; host=${line#* }
  if [[ ! "$host" =~ $HOST_RE ]] || { [ "$op" != add ] && [ "$op" != remove ]; }; then
    echo "ERROR: Invalid request." > "$Q/res/$id"; continue
  fi
  if [ "$op" = remove ]; then
    "$PROV" --remove "$host" >/dev/null 2>&1; echo OK > "$Q/res/$id.tmp"
  else
    out=$("$PROV" "$host" 2>&1); rc=$?
    if [ $rc -eq 0 ]; then echo OK > "$Q/res/$id.tmp"
    else echo "$out" | grep -m1 '^ERROR: ' > "$Q/res/$id.tmp" || echo "ERROR: Could not set up the secure certificate yet." > "$Q/res/$id.tmp"
    fi
  fi
  chmod 644 "$Q/res/$id.tmp"; mv "$Q/res/$id.tmp" "$Q/res/$id"
done

find "$Q/res" -type f -mmin +60 -delete 2>/dev/null
exit 0
