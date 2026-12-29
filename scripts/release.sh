#!/usr/bin/env bash
# Laptop only: build the self-extracting installer from HEAD and publish it as a GitHub release.
#   scripts/release.sh               lint + test + build + publish (tag v$GOLEM_STUDIO_VERSION)
#   scripts/release.sh --prerelease  same, marked as a pre-release (not yet verified on the rig)
#   scripts/release.sh --build       lint + test + build only → dist/golem-studio-install-<version>.sh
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

shellcheck -x bin/golem-studio lib/*.sh install.sh uninstall.sh installer/stub.sh scripts/*.sh tests/stubs/*
tests/bats/bin/bats tests/
scripts/test-app.sh
scripts/check-lock.sh   # the real packages, hashes checked (about 5 GB of downloads)
scripts/audit.py        # known vulnerabilities in them: read the report

tree=$(mktemp -d); trap 'rm -rf "$tree"' EXIT
git archive HEAD install.sh uninstall.sh bin lib web systemd desktop config lock versions.env \
  app/golem_studio_admin app/qml README.md SETUP.md PLAN.md \
  docs/STUDIO.md docs/FIRST-IMAGE.md docs/MODELS.md docs/TROUBLESHOOTING.md docs/COMMANDS.md | tar -x -C "$tree"
file=golem-studio-install-$GOLEM_STUDIO_VERSION.sh
scripts/build-installer.sh "$tree" "dist/$file"
bash "dist/$file" --check

[[ $mode == --build ]] && exit 0
flags=(); [[ $mode == --prerelease ]] && flags=(--prerelease)

tag=v$GOLEM_STUDIO_VERSION
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && { echo "tag $tag exists; bump GOLEM_STUDIO_VERSION" >&2; exit 1; }
sha=$(sha256sum "dist/$file" | cut -d' ' -f1)
notes=$(cat <<EOF
Download \`$file\` below. It's the only file you need.

**Install, or upgrade an existing install** (a terminal on the rig):
\`\`\`
bash ~/Downloads/$file
\`\`\`

After that, everything is in the **Golem Studio** app (app launcher or Stream Deck): start and stop,
updates, verify, models, rollback and uninstall. The same as commands, for troubleshooting:

**Move to the newest InvokeAI release** (app: Maintenance → Updates; no new installer needed; shows the changes, including a driver check, and asks first):
\`\`\`
golem-studio update
\`\`\`
Undo: Maintenance → Rollback, or \`golem-studio rollback\`

**Uninstall** (app: Maintenance → Uninstall; keeps models, images, workflows and settings unless you choose otherwise):
\`\`\`
golem-studio uninstall
\`\`\`
or \`bash ~/Downloads/$file --uninstall\`

The installer checks its own contents before touching anything and is safe to re-run. An upgrade
stops InvokeAI (and closes the app) first if they're running, starts them again afterwards, and
never touches your config, models, images, workflows or settings. It doesn't upgrade local-ig, this tool's name up to 0.5.0: uninstall that
first. Details: README.md, SETUP.md and the guides in docs/.

InvokeAI $INVOKE_VERSION · PyTorch from Invoke's lock ($TORCH_EXTRA, $TORCH_BACKEND; needs NVIDIA driver ≥ $MIN_DRIVER_MAJOR) · Python $PYTHON_VERSION · uv $UV_VERSION · app: PySide6 from lock/admin.txt, Phosphor $PHOSPHOR_VERSION

<sub>sha256 of $file: \`$sha\`</sub>
EOF
)
git tag -a "$tag" -m "golem-studio $tag (InvokeAI $INVOKE_VERSION, $TORCH_BACKEND)"
git push origin "$tag"
gh release create "$tag" "dist/$file" --title "golem-studio $tag" "${flags[@]}" --notes "$notes"
