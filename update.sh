#!/usr/bin/env bash
# Update an existing local-ig install to the release this script came with, or roll back.
#   ./update.sh              build + test the new ComfyUI next to the current one, then switch
#   ./update.sh --rollback   switch back to the previous release
set -euo pipefail

src=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
# shellcheck source=lib/common.sh
source "$src/lib/common.sh"

[[ -f $LIG_HOME/$LIG_MARKER ]] || die "local-ig is not installed in $LIG_HOME; run ./install.sh"

case ${1:-} in
  "")         exec "$src/install.sh" ;;
  --rollback) exec "$LIG_HOME/bin/local-ig" rollback ;;
  *)          die "usage: ./update.sh [--rollback]" ;;
esac
