#!/usr/bin/env bash
# Pack a release tree (with vendor/ filled) into one self-extracting installer script.
#   scripts/build-installer.sh <release tree> <output .sh>
# The tree is packed as local-ig-<version>/ and its SHA-256 is written into the installer header.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
tree=${1:?usage: scripts/build-installer.sh <release tree> <output .sh>}
out=${2:?usage: scripts/build-installer.sh <release tree> <output .sh>}
# shellcheck source=versions.env
source "$tree/versions.env"
[[ -d $tree/vendor ]] || { echo "$tree/vendor is missing; run scripts/vendor.sh first" >&2; exit 1; }

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
name=local-ig-$LOCAL_IG_VERSION
tree=$(cd "$tree" && pwd)
# --sort/--mtime/--owner make the payload reproducible for a given tree.
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
    --transform "s|^\.|$name|" -C "$tree" -cf - . | gzip -n > "$work/payload.tar.gz"
sha=$(sha256sum "$work/payload.tar.gz" | cut -d' ' -f1)

mkdir -p "$(dirname "$out")"
sed -e "s|@VERSION@|$LOCAL_IG_VERSION|g" -e "s|@PAYLOAD_SHA256@|$sha|" "$repo/installer/stub.sh" > "$out.part"
cat "$work/payload.tar.gz" >> "$out.part"
chmod +x "$out.part"
mv "$out.part" "$out"
echo "built $out ($(du -h "$out" | cut -f1), payload sha256 $sha)"
