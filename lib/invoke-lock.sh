#!/usr/bin/env bash
# Print a hashed requirements lock for InvokeAI <version>: Invoke's own frozen uv.lock for that
# release exported with the given torch extra (cuda|cpu), plus the invokeai wheel with the sha256
# that PyPI publishes. Also writes Invoke's pinned Python minor version to <work>/python-version.
# Shared by scripts/lock.sh (development) and `golem-studio update` (host). Needs curl and uv ($UV or PATH).
#   lib/invoke-lock.sh <version> <extra> <work dir>
set -euo pipefail
version=${1:?version} extra=${2:?extra} work=${3:?work dir}
uv=${UV:-uv}
raw=https://raw.githubusercontent.com/invoke-ai/InvokeAI/v$version

mkdir -p "$work/project"
curl -fsSL --retry 3 -o "$work/project/pyproject.toml" "$raw/pyproject.toml"
curl -fsSL --retry 3 -o "$work/project/uv.lock" "$raw/uv.lock"
curl -fsSL --retry 3 -o "$work/pins.json" "$raw/pins.json"
grep -oE '"python": *"[0-9.]+"' "$work/pins.json" | cut -d'"' -f4 > "$work/python-version"
[[ -s $work/python-version ]] || { echo "no python version in pins.json for $version" >&2; exit 1; }

wheel=$(curl -fsSL --retry 3 "https://pypi.org/simple/invokeai/" \
  | grep -oE "invokeai-$version-py3-none-any\.whl#sha256=[0-9a-f]{64}" | head -1)
[[ -n $wheel ]] || { echo "invokeai $version wheel not found on PyPI" >&2; exit 1; }

echo "# InvokeAI $version, extra '$extra': exported from invoke-ai/InvokeAI@v$version uv.lock"
(cd "$work/project" && "$uv" export --frozen --no-dev --extra "$extra" --no-emit-project \
  --no-header --format requirements-txt --quiet)
printf 'invokeai==%s \\\n    --hash=sha256:%s\n' "$version" "${wheel##*=}"
