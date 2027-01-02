#!/usr/bin/env bash
# golem-studio @VERSION@ — self-extracting installer. This repo's files are packed inside this file.
#
#   bash golem-studio-install-@VERSION@.sh                 install, or upgrade an existing install
#   bash golem-studio-install-@VERSION@.sh --no-app        the same without the desktop app, for a computer with no
#                                                      desktop; updates remember it, and --app adds it
#   bash golem-studio-install-@VERSION@.sh --uninstall     remove golem-studio (keeps models, images,
#                                                      workflows, settings; add --purge-… to delete)
#   bash golem-studio-install-@VERSION@.sh --check         only verify this file isn't damaged
#
# It checks its packed contents against a SHA-256 checksum, unpacks them to a temporary folder,
# runs install.sh (or uninstall.sh) from there, and deletes the temporary folder afterwards.
set -euo pipefail

VERSION=@VERSION@
PAYLOAD_SHA256=@PAYLOAD_SHA256@

TMP_DIR=""   # global: the EXIT trap runs after main() has returned
trap 'if [[ -n $TMP_DIR ]]; then rm -rf "$TMP_DIR"; fi' EXIT
die() { printf 'golem-studio installer: %s\n' "$*" >&2; exit 1; }

main() {
  local mode=install app=""
  case ${1:-} in
    "") ;;
    --check) mode=check ;;
    --no-app) app=no ;;
    --app) app=yes ;;
    --uninstall) mode=uninstall; shift ;;
    -h|--help) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
  [[ $mode == uninstall ]] || (( $# <= 1 )) || die "unexpected arguments: $* (see --help)"
  (( EUID != 0 )) || die "run this as your normal user, not as root or with sudo"

  local self line tmp
  self=$(readlink -f "$0")
  line=$(grep -a -n -m1 '^__GOLEM_STUDIO_PAYLOAD_BELOW__$' "$self" | cut -d: -f1) \
    || die "this file is damaged (no payload found); download it again"

  TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/golem-studio-install.XXXXXX")
  tmp=$TMP_DIR
  tail -n +"$((line + 1))" "$self" > "$tmp/payload.tar.gz"
  if ! echo "$PAYLOAD_SHA256  $tmp/payload.tar.gz" | sha256sum -c --quiet >/dev/null 2>&1; then
    die "checksum mismatch: this file is damaged or incomplete. Nothing was installed; download it again."
  fi
  echo "golem-studio $VERSION installer: contents verified (sha256 ${PAYLOAD_SHA256:0:16}…)"
  [[ $mode == check ]] && return 0

  tar -xzf "$tmp/payload.tar.gz" -C "$tmp"
  rm -f "$tmp/payload.tar.gz"
  if [[ $mode == uninstall ]]; then
    "$tmp/golem-studio-$VERSION/uninstall.sh" "$@"
  else
    # install.sh keeps a copy of this file, so a later version can go back to it.
    GOLEM_STUDIO_INSTALLER=$self GOLEM_STUDIO_APP=$app "$tmp/golem-studio-$VERSION/install.sh"
  fi
}

main "$@"
exit $?
# shellcheck disable=SC2317  # the payload marker; never executed
__GOLEM_STUDIO_PAYLOAD_BELOW__
