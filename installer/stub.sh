#!/usr/bin/env bash
# local-ig @VERSION@ — self-extracting installer. The whole release is packed inside this file.
#
#   bash local-ig-install-@VERSION@.sh           install, or update an existing install
#   bash local-ig-install-@VERSION@.sh --check   only verify this file isn't damaged
#
# It checks its packed contents against a SHA-256 checksum, unpacks them to a temporary folder,
# runs install.sh from there, and deletes the temporary folder afterwards. Safe to re-run.
set -euo pipefail

VERSION=@VERSION@
PAYLOAD_SHA256=@PAYLOAD_SHA256@

TMP_DIR=""   # global: the EXIT trap runs after main() has returned
trap 'if [[ -n $TMP_DIR ]]; then rm -rf "$TMP_DIR"; fi' EXIT
die() { printf 'local-ig installer: %s\n' "$*" >&2; exit 1; }

main() {
  local check=0
  case ${1:-} in
    "") ;;
    --check) check=1 ;;
    -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
  (( EUID != 0 )) || die "run this as your normal user, not as root or with sudo"

  local self line tmp
  self=$(readlink -f "$0")
  line=$(grep -a -n -m1 '^__LOCAL_IG_PAYLOAD_BELOW__$' "$self" | cut -d: -f1) \
    || die "this file is damaged (no payload found); download it again"

  TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/local-ig-install.XXXXXX")
  tmp=$TMP_DIR
  tail -n +"$((line + 1))" "$self" > "$tmp/payload.tar.gz"
  if ! echo "$PAYLOAD_SHA256  $tmp/payload.tar.gz" | sha256sum -c --quiet >/dev/null 2>&1; then
    die "checksum mismatch: this file is damaged or incomplete. Nothing was installed; download it again."
  fi
  echo "local-ig $VERSION installer: contents verified (sha256 ${PAYLOAD_SHA256:0:16}…)"
  (( check )) && return 0

  tar -xzf "$tmp/payload.tar.gz" -C "$tmp"
  rm -f "$tmp/payload.tar.gz"
  "$tmp/local-ig-$VERSION/install.sh"
}

main "$@"
exit $?
# shellcheck disable=SC2317  # the payload marker; never executed
__LOCAL_IG_PAYLOAD_BELOW__
