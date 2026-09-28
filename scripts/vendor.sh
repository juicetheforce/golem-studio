#!/usr/bin/env bash
# Laptop only: put the pinned ComfyUI, uv and Python archives into <release tree>/vendor/,
# so the installer never has to fetch anything from GitHub on the rig.
# Downloads are cached (checksum-verified) in dist/vendor-cache/.
#   scripts/vendor.sh <release tree>
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
tree=${1:?usage: scripts/vendor.sh <release tree>}
# shellcheck source=versions.env
source "$tree/versions.env"
cache=$repo/dist/vendor-cache

# fetch <url> <sha256> <dest>
fetch() {
  local url=$1 sha=$2 dest=$3 c
  c=$cache/$sha
  if ! { [[ -f $c ]] && echo "$sha  $c" | sha256sum -c --quiet >/dev/null 2>&1; }; then
    mkdir -p "$cache"
    curl -fsSL --retry 3 -o "$c.part" "$url"
    echo "$sha  $c.part" | sha256sum -c --quiet || { rm -f "$c.part"; echo "checksum mismatch: $url" >&2; exit 1; }
    mv "$c.part" "$c"
  fi
  mkdir -p "$(dirname "$dest")"
  cp "$c" "$dest"
}

fetch "$COMFY_URL" "$COMFY_SHA256" "$tree/vendor/ComfyUI-$COMFY_TAG.tar.gz"
fetch "$UV_URL" "$UV_SHA256" "$tree/vendor/$(basename "$UV_URL")"
fetch "$PYTHON_URL" "$PYTHON_SHA256" "$tree/vendor/python/$PYTHON_BUILD/$PYTHON_ARCHIVE"
echo "vendored ComfyUI $COMFY_TAG, uv $UV_VERSION, Python $PYTHON_VERSION into $tree/vendor"
