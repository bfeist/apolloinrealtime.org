#!/usr/bin/env bash
set -euo pipefail

: "${DREAMHOST_HOST:?Missing DreamHost host}"
: "${DREAMHOST_USER:?Missing DreamHost user}"
: "${DREAMHOST_PRIVATE_KEY:?Missing DreamHost SSH key}"

dev=${DREAMHOST_PATH_DEV:-}
prod=${DREAMHOST_PATH_PROD:-}
dev=${dev%/}
prod=${prod%/}
for path in "$dev" "$prod"; do
  [[ -z "$path" ]] && continue
  if [[ ! "$path" =~ ^/?[a-zA-Z0-9_.-]+(/[a-zA-Z0-9_.-]+)*$ || "/$path/" =~ /\.\.?/ ]]; then
    echo "Invalid DreamHost web root" >&2
    exit 1
  fi
done
dev_root=${dev#"/home/$DREAMHOST_USER/"}
prod_root=${prod#"/home/$DREAMHOST_USER/"}
if [[ -n "$dev" && -n "$prod" && ( "$dev_root/" == "$prod_root/"* || "$prod_root/" == "$dev_root/"* ) ]]; then
  echo "Development and production web roots must be separate" >&2
  exit 1
fi

remote="$DREAMHOST_USER@$DREAMHOST_HOST"
options=(-az --delay-updates)
if [[ "$GITHUB_REF" == refs/heads/main ]]; then
  target=${prod:?Set DREAMHOST_PATH_PROD to the existing production web root}
  # Keep old hashed assets available to open tabs and preserve unrelated files.
else
  [[ "$GITHUB_REF" == refs/heads/* ]] || exit 1
  target=${dev:?Set DREAMHOST_PATH_DEV to the development web root}
  options+=(--delete-delay)
fi

for file in .htaccess index.html {11,13,17}/index.html; do
  test -s ".local/dist/$file"
done
mkdir -p ~/.ssh
(umask 077; printf '%s\n' "$DREAMHOST_PRIVATE_KEY" > ~/.ssh/id_rsa)
ssh-keyscan -H "$DREAMHOST_HOST" >> ~/.ssh/known_hosts
if [[ "$GITHUB_REF" == refs/heads/main ]]; then
  ssh "$remote" "test -d '$target'"
else
  ssh "$remote" "mkdir -p '$target'"
fi
rsync "${options[@]}" .local/dist/ "$remote:$target/"
