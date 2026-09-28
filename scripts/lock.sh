#!/usr/bin/env bash
# Laptop only: build lock/invokeai-<version>.txt from InvokeAI's own frozen uv.lock for the release
# (the set Invoke's launcher installs), plus the invokeai wheel with the sha256 PyPI publishes.
#   scripts/lock.sh [--out <file>]     versions from versions.env (TORCH_EXTRA, INVOKE_VERSION)
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=versions.env
source "$repo/versions.env"
out=$repo/lock/invokeai-$INVOKE_VERSION.txt
[[ ${1:-} == --out ]] && out=$2

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
"$repo/lib/invoke-lock.sh" "$INVOKE_VERSION" "$TORCH_EXTRA" "$work" > "$work/lock.txt"
mkdir -p "$(dirname "$out")"
mv "$work/lock.txt" "$out"
echo "wrote $out"
grep -E '^(invokeai|torch|torchvision|diffusers|transformers)==' "$out" | cut -d' ' -f1
