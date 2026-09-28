#!/usr/bin/env bash
# Laptop only: resolve ComfyUI's requirements + pinned torch for the rig into a hashed lock file.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=versions.env
source "$repo/versions.env"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
curl -fsSL -o "$work/comfy.tgz" "$COMFY_URL"
echo "$COMFY_SHA256  $work/comfy.tgz" | sha256sum -c --quiet
tar -xzf "$work/comfy.tgz" -C "$work" --wildcards '*/requirements.txt' --strip-components=1

# ComfyUI leaves torch unpinned; pin it here so torchvision/torchaudio resolve to matching builds.
{ echo "torch==$TORCH_VERSION"; grep -vE '^\s*(#|$)' "$work/requirements.txt"; } > "$work/in.txt"

out="$repo/lock/requirements-$COMFY_TAG.txt"
uv pip compile "$work/in.txt" \
  --python-version "${PYTHON_VERSION%.*}" --python-platform x86_64-manylinux_2_28 \
  --torch-backend "$TORCH_BACKEND" --generate-hashes --no-header --quiet \
  -o "$out"
echo "wrote $out"
grep -E '^(torch|torchvision|torchaudio|comfyui-frontend-package)==' "$out"
