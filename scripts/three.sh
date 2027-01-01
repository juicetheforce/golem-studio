#!/usr/bin/env bash
# Development only: put the files of three.js that the studio page needs in web/three/, from the
# version pinned in versions.env. They are unchanged, except that OrbitControls.js names the file
# next to it instead of "three": the page's security rules don't allow an import map.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=versions.env
source "$repo/versions.env"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
curl -fsSL "$THREE_URL" -o "$work/three.tgz"
echo "$THREE_SHA256  $work/three.tgz" | sha256sum -c --quiet
tar -xzf "$work/three.tgz" -C "$work"
out=$repo/web/three
mkdir -p "$out"
cp "$work/package/build/three.core.js" "$work/package/build/three.module.js" "$work/package/LICENSE" "$out/"
sed "s|from 'three';|from './three.module.js';|" "$work/package/examples/jsm/controls/OrbitControls.js" > "$out/OrbitControls.js"
grep -q "from './three.module.js'" "$out/OrbitControls.js" || { echo "OrbitControls.js imports three in another way now" >&2; exit 1; }
echo "wrote $out (three.js $THREE_VERSION)"
