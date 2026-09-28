#!/usr/bin/env bash
# Laptop only: build the self-extracting installer from HEAD and publish it as a GitHub release.
#   scripts/release.sh               lint + test + build + publish (tag v$LOCAL_IG_VERSION)
#   scripts/release.sh --prerelease  same, marked as a pre-release (not yet verified on the rig)
#   scripts/release.sh --build       lint + test + build only → dist/local-ig-install-<version>.sh
# The release has exactly one asset, the installer, and its notes carry the command to run it.
set -euo pipefail
mode=${1:-}
case $mode in ""|--build|--prerelease) ;; *) echo "usage: scripts/release.sh [--build|--prerelease]" >&2; exit 64 ;; esac
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
# shellcheck source=versions.env
source versions.env

[[ -z $(git status --porcelain) ]] || { echo "working tree not clean" >&2; exit 1; }
[[ -f lock/invokeai-$INVOKE_VERSION.txt ]] || { echo "missing lock for InvokeAI $INVOKE_VERSION; run scripts/lock.sh" >&2; exit 1; }

shellcheck -x bin/local-ig lib/*.sh install.sh uninstall.sh installer/stub.sh scripts/*.sh tests/stubs/*
tests/bats/bin/bats tests/
scripts/test-app.sh

tree=$(mktemp -d); trap 'rm -rf "$tree"' EXIT
git archive HEAD install.sh uninstall.sh bin lib systemd desktop config lock versions.env \
  app/local_ig_admin app/qml README.md SETUP.md PLAN.md \
  docs/FIRST-IMAGE.md docs/MODELS.md docs/TROUBLESHOOTING.md docs/COMMANDS.md | tar -x -C "$tree"
file=local-ig-install-$LOCAL_IG_VERSION.sh
scripts/build-installer.sh "$tree" "dist/$file"
bash "dist/$file" --check

[[ $mode == --build ]] && exit 0
flags=(); [[ $mode == --prerelease ]] && flags=(--prerelease)

tag=v$LOCAL_IG_VERSION
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && { echo "tag $tag exists; bump LOCAL_IG_VERSION" >&2; exit 1; }
sha=$(sha256sum "dist/$file" | cut -d' ' -f1)
notes=$(cat <<EOF
Download \`$file\` below. It's the only file you need.

**Install, or upgrade an existing install** (a terminal on the rig):
\`\`\`
bash ~/Downloads/$file
\`\`\`

After that, everything is in the **Local IG** app (app launcher or Stream Deck): start and stop,
updates, verify, models, rollback and uninstall. The same as commands, for troubleshooting:

**Move to the newest InvokeAI release** (app: Maintenance → Updates; no new installer needed; shows the changes, including a driver check, and asks first):
\`\`\`
local-ig update
\`\`\`
Undo: Maintenance → Rollback, or \`local-ig rollback\`

**Uninstall** (app: Maintenance → Uninstall; keeps models, images, workflows and settings unless you choose otherwise):
\`\`\`
local-ig uninstall
\`\`\`
or \`bash ~/Downloads/$file --uninstall\`

The installer checks its own contents before touching anything and is safe to re-run. An upgrade
stops InvokeAI (and closes the app) first if they're running, starts them again afterwards, and
never touches your config, models, images, workflows or settings. From 0.2, the old toggle launcher
is replaced by the Local IG app; point the Stream Deck key at the app. Upgrading from 0.1.x
(ComfyUI) migrates to InvokeAI in place. Details: README.md, SETUP.md and the guides in docs/.

InvokeAI $INVOKE_VERSION · PyTorch from Invoke's lock ($TORCH_EXTRA, $TORCH_BACKEND; needs NVIDIA driver ≥ $MIN_DRIVER_MAJOR) · Python $PYTHON_VERSION · uv $UV_VERSION · app: PySide6 from lock/admin.txt, Phosphor $PHOSPHOR_VERSION

<sub>sha256 of $file: \`$sha\`</sub>
EOF
)
git tag -a "$tag" -m "local-ig $tag (InvokeAI $INVOKE_VERSION, $TORCH_BACKEND)"
git push origin "$tag"
gh release create "$tag" "dist/$file" --title "local-ig $tag" "${flags[@]}" --notes "$notes"
