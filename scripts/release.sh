#!/usr/bin/env bash
# Laptop only: build dist/local-ig-<version>.tar.gz from HEAD and publish it as a GitHub release.
#   scripts/release.sh               lint + test + build + publish (tag v$LOCAL_IG_VERSION)
#   scripts/release.sh --prerelease  same, marked as a pre-release (not yet verified on the rig)
#   scripts/release.sh --build       lint + test + build only
set -euo pipefail
mode=${1:-}
case $mode in ""|--build|--prerelease) ;; *) echo "usage: scripts/release.sh [--build|--prerelease]" >&2; exit 64 ;; esac
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
# shellcheck source=versions.env
source versions.env

[[ -z $(git status --porcelain) ]] || { echo "working tree not clean" >&2; exit 1; }
[[ -f lock/requirements-$COMFY_TAG.txt ]] || { echo "missing lock for $COMFY_TAG; run scripts/lock.sh" >&2; exit 1; }

shellcheck -x bin/local-ig lib/common.sh install.sh update.sh uninstall.sh scripts/*.sh
tests/bats/bin/bats tests/

name=local-ig-$LOCAL_IG_VERSION
mkdir -p dist
git archive --prefix="$name/" -o "dist/$name.tar.gz" HEAD \
  install.sh update.sh uninstall.sh bin lib systemd desktop config lock versions.env \
  README.md SETUP.md PLAN.md
(cd dist && sha256sum "$name.tar.gz" > "$name.tar.gz.sha256")
echo "built dist/$name.tar.gz"

[[ $mode == --build ]] && exit 0
flags=(); [[ $mode == --prerelease ]] && flags=(--prerelease)

tag=v$LOCAL_IG_VERSION
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && { echo "tag $tag exists; bump LOCAL_IG_VERSION" >&2; exit 1; }
git tag -a "$tag" -m "local-ig $tag (ComfyUI $COMFY_TAG, torch $TORCH_VERSION $TORCH_BACKEND)"
git push origin "$tag"
gh release create "$tag" "dist/$name.tar.gz" "dist/$name.tar.gz.sha256" \
  --title "local-ig $tag" "${flags[@]}" \
  --notes "ComfyUI $COMFY_TAG · PyTorch $TORCH_VERSION ($TORCH_BACKEND) · Python $PYTHON_VERSION

On the rig: download $name.tar.gz, then
\`\`\`
cd ~/Downloads && tar xf $name.tar.gz && cd $name && ./install.sh
\`\`\`
(An existing install: \`./update.sh\`.) See SETUP.md."
