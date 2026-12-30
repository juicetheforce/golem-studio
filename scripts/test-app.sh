#!/usr/bin/env bash
# Development only: the admin app's tests (app/tests/test_app.py), offscreen, against a fake golem-studio.
# Uses a dev venv at .venv-admin built from lock/admin.txt (user-local, git-ignored), with the
# Phosphor fonts fetched the way install.sh fetches them.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
venv=$repo/.venv-admin
# shellcheck source=versions.env
source "$repo/versions.env"
if [[ ! -x $venv/bin/python || $(cat "$venv/.lock-sha" 2>/dev/null) != $(sha256sum "$repo/lock/admin.txt" | cut -c1-64) ]]; then
  rm -rf "$venv"
  uv venv -q --python "$ADMIN_PYTHON_VERSION" "$venv"
  uv pip sync -q --require-hashes --python "$venv/bin/python" "$repo/lock/admin.txt"
  sha256sum "$repo/lock/admin.txt" | cut -c1-64 > "$venv/.lock-sha"
fi
if [[ ! -f $venv/fonts/Phosphor.ttf ]]; then
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  curl -fsSL -o "$tmp/ph.tgz" "$PHOSPHOR_URL"
  echo "$PHOSPHOR_SHA256  $tmp/ph.tgz" | sha256sum -c --quiet
  tar -xzf "$tmp/ph.tgz" -C "$tmp" package/src/regular/Phosphor.ttf package/src/fill/Phosphor-Fill.ttf
  mkdir -p "$venv/fonts"
  cp "$tmp/package/src/regular/Phosphor.ttf" "$tmp/package/src/fill/Phosphor-Fill.ttf" "$venv/fonts/"
fi
cd "$repo/app"
exec "$venv/bin/python" -m unittest -v tests.test_app "$@"
