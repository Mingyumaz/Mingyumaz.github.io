#!/bin/bash
# Build the whole site into _site/.
#   1. Jekyll (al-folio) builds the personal pages.
#   2. With PURGE=1: remove unused CSS (needs npx).
#   3. The hand-written sub-sites in source/ are copied as they are, byte for byte.
set -euo pipefail
cd "$(dirname "$0")/.."

JEKYLL_ENV="${JEKYLL_ENV:-production}" bundle exec jekyll build "$@"

if [ "${PURGE:-0}" = "1" ]; then
  npx --yes purgecss -c purgecss.config.js
fi

for d in p4sim Hong-Lou-Meng Wu-Shi-Shi-Tou-Ji; do
  rm -rf "_site/$d"
  cp -r "source/$d" "_site/$d"
done
echo "Site is in _site/"
