#!/usr/bin/env bash
# Development only.
#   scripts/lock.sh [--out <file>]   lock/invokeai-<version>.txt: InvokeAI's own frozen uv.lock for
#                                    the release (the set Invoke's launcher installs), plus the
#                                    invokeai wheel with the sha256 PyPI publishes
#   scripts/lock.sh --admin          lock/admin.txt: the admin app's packages (app/requirements.in),
#                                    hashed, for Python $ADMIN_PYTHON_VERSION on x86_64 Linux
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=versions.env
source "$repo/versions.env"

if [[ ${1:-} == --admin ]]; then
  uv pip compile "$repo/app/requirements.in" --generate-hashes --no-header --quiet \
    --python-version "${ADMIN_PYTHON_VERSION%.*}" --python-platform x86_64-manylinux_2_34 \
    -o "$repo/lock/admin.txt"
  echo "wrote $repo/lock/admin.txt"
  grep -E '^[a-z]' "$repo/lock/admin.txt" | cut -d' ' -f1
  exit 0
fi

out=$repo/lock/invokeai-$INVOKE_VERSION.txt
[[ ${1:-} == --out ]] && out=$2

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
"$repo/lib/invoke-lock.sh" "$INVOKE_VERSION" "$TORCH_EXTRA" "$work" > "$work/lock.txt"
mkdir -p "$(dirname "$out")"
mv "$work/lock.txt" "$out"
echo "wrote $out"
grep -E '^(invokeai|torch|torchvision|diffusers|transformers)==' "$out" | cut -d' ' -f1
