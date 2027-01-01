#!/usr/bin/env bats
# The self-extracting installer: checksum, extraction, cleanup, install/update via install.sh.

load helper

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0
  export TMPDIR=$BATS_TEST_TMPDIR/tmp; mkdir -p "$TMPDIR"
  make_release "$BATS_TEST_TMPDIR/tree" 1.0.0 0.9.0
  INST=$BATS_TEST_TMPDIR/out/golem-studio-install-0.9.0.sh
  "$REPO/scripts/build-installer.sh" "$BATS_TEST_TMPDIR/tree" "$INST" >/dev/null
  H=$HOME/golem-studio
}

tmp_empty() { [ -z "$(ls -A "$TMPDIR")" ]; }

@test "one file installs everything and cleans up its temp dir" {
  run bash "$INST"
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"contents verified"* ]]
  [[ $(readlink "$H/current") == releases/invokeai-1.0.0-* ]]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  [ -x "$H/uninstall.sh" ]
  tmp_empty
}

@test "re-running the same installer is safe and changes nothing" {
  bash "$INST"
  local cur; cur=$(readlink "$H/current")
  : > "$STUB_DIR/calls.log"
  run bash "$INST"
  [ "$status" -eq 0 ]
  [[ $output == *"already the current release"* ]]
  [ "$(readlink "$H/current")" = "$cur" ]
  ! called "uv venv"
  tmp_empty
}

@test "a newer installer updates an existing install" {
  bash "$INST"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/tree2" 2.0.0 0.9.1
  "$REPO/scripts/build-installer.sh" "$BATS_TEST_TMPDIR/tree2" "$BATS_TEST_TMPDIR/out/new.sh" >/dev/null
  run bash "$BATS_TEST_TMPDIR/out/new.sh"
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/invokeai-2.0.0-* ]]
  [ "$(readlink "$H/previous")" = "$old" ]
  tmp_empty
}

@test "--check verifies without installing" {
  run bash "$INST" --check
  [ "$status" -eq 0 ]
  [[ $output == *"contents verified"* ]]
  [ ! -e "$H" ]
  tmp_empty
}

@test "a corrupted download is refused and nothing is installed" {
  local size; size=$(stat -c %s "$INST")
  # Several bytes: a single one is the right one already, once in 256 times.
  printf 'XXXXXXXX' | dd of="$INST" bs=1 seek=$((size - 100)) conv=notrunc status=none
  run bash "$INST"
  [ "$status" -eq 1 ]
  [[ $output == *"checksum mismatch"* ]]
  [ ! -e "$H" ]
  tmp_empty
}

@test "a truncated download is refused" {
  truncate -s -2000 "$INST"
  run bash "$INST"
  [ "$status" -eq 1 ]
  [[ $output == *"checksum mismatch"* ]]
  [ ! -e "$H" ]
  tmp_empty
}

@test "temp dir is cleaned up even when install.sh fails" {
  echo 565.77 > "$STUB_DIR/driver"
  run bash "$INST"
  [ "$status" -eq 1 ]
  [[ $output == *"too old"* ]]
  tmp_empty
}

@test "the installer embeds the payload checksum and the version" {
  grep -a -q '^VERSION=0.9.0$' "$INST"
  grep -a -qE '^PAYLOAD_SHA256=[0-9a-f]{64}$' "$INST"
}

@test "--uninstall removes an install and keeps the data" {
  bash "$INST"
  touch "$HOME/Pictures/golem-studio/i.png"
  run bash "$INST" --uninstall
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ -f "$HOME/Pictures/golem-studio/i.png" ]
  tmp_empty
}

@test "--uninstall --purge-images asks for the typed confirmation" {
  bash "$INST"
  touch "$HOME/Pictures/golem-studio/i.png"
  run "$REPO/tests/with-tty" "delete images" bash "$INST" --uninstall --purge-images
  [ "$status" -eq 0 ]
  [[ $output == *'Type "delete images" to confirm'* ]]
  [ ! -e "$HOME/Pictures/golem-studio" ]
  [ -d "$HOME/golem-studio-models" ]
  tmp_empty
}

@test "unknown options are refused" {
  run bash "$INST" --frobnicate
  [ "$status" -eq 1 ]
  [ ! -e "$H" ]
}
