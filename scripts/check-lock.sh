#!/usr/bin/env bash
# Development only, run by release.sh: really download and install what the installer ships, with every
# hash checked, into a throwaway folder: InvokeAI with the host's CUDA packages, and the app's. The
# CPU end-to-end test can't see a package that only the CUDA set has. Needs no graphics card;
# about 10 GB of disk while it runs.
#   scripts/check-lock.sh
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=lib/common.sh
source "$repo/lib/common.sh"
# shellcheck source=lib/release.sh
source "$repo/lib/release.sh"
# shellcheck source=versions.env
source "$repo/versions.env"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
download "$UV_URL" "$UV_SHA256" "$work/uv.tar.gz"
tar -xzf "$work/uv.tar.gz" -C "$work" --strip-components=1
export UV_CACHE_DIR=$work/cache UV_PYTHON_INSTALL_DIR=$work/python
uv=$work/uv

"$uv" python install --no-bin "$PYTHON_VERSION" "$ADMIN_PYTHON_VERSION"
"$uv" venv --quiet --python "$PYTHON_VERSION" "$work/invoke"
sync_lock "$uv" "$work/invoke/bin/python" "$repo/lock/invokeai-$INVOKE_VERSION.txt"
"$work/invoke/bin/python" -c "import torch, torchvision, invokeai.version as v; print('invokeai', v.__version__, '| torch', torch.__version__, 'cuda', torch.version.cuda)"

"$uv" venv --quiet --python "$ADMIN_PYTHON_VERSION" "$work/admin"
"$uv" pip sync --require-hashes --python "$work/admin/bin/python" "$repo/lock/admin.txt"
echo "every package the installer needs downloads, matches its hash and installs"
