#!/usr/bin/env bats
# local-ig update: preview, confirmation, fresh resolution, build beside, smoke test, switch, rollback.

load helper

setup() {
  common_setup
  export LOCAL_IG_MIN_FREE_GB=0
  make_release "$BATS_TEST_TMPDIR/rel1" v1.0.0
  "$BATS_TEST_TMPDIR/rel1/install.sh" >/dev/null
  H=$HOME/local-ig
  OLD=$(readlink "$H/current")
  LIG=$H/bin/local-ig
  comfy_fixture v1.1.0 >/dev/null
  latest_release v1.1.0
  : > "$STUB_DIR/calls.log"
}

@test "already on the newest release → nothing to do" {
  latest_release v1.0.0
  run "$LIG" update --yes
  [ "$status" -eq 0 ]
  [[ $output == *"newest release; nothing to update"* ]]
  ! called "uv pip compile"
}

@test "--check shows the version and package changes and changes nothing" {
  run "$LIG" update --check
  [ "$status" -eq 0 ]
  [[ $output == *"v1.0.0 → v1.1.0 (released 2026-10-01)"* ]]
  [[ $output == *"torch"*"0.0+cu130 → 1.0+cu130"* ]]
  [[ $output == *"newpkg"*"(new) → 2.0"* ]]
  [[ $output == *"local-ig rollback"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/releases/v1.1.0-* 2>/dev/null
  [ ! -e "$H/cache/update-v1.1.0" ]
}

@test "resolves packages fresh with the two-week PyTorch rule, not from the lock" {
  run "$LIG" update --check
  [ "$status" -eq 0 ]
  called "uv pip compile .*/requirements.txt .*--torch-backend cu130 .*--exclude-newer-package torch="
}

@test "without a terminal and without --yes it refuses to apply" {
  run "$LIG" update </dev/null
  [ "$status" -eq 1 ]
  [[ $output == *"add --yes"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "answering no at the prompt applies nothing" {
  run "$REPO/tests/with-tty" "n" "$LIG" update
  [ "$status" -eq 0 ]
  [[ $output == *"Apply this update? [y/N]"* ]]
  [[ $output == *"Not applied."* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "answering yes builds beside, smoke-tests, switches and keeps the previous for rollback" {
  run "$REPO/tests/with-tty" "y" "$LIG" update
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/v1.1.0-* ]]
  [ "$(readlink "$H/previous")" = "$OLD" ]
  grep -q "^SOURCE=update" "$H/current/.release"
  grep -q "newpkg==2.0" "$H/current/requirements.lock"
  called "systemd-run --user .*--unit=local-ig-smoke.service"
  [ ! -e "$H/cache/update-v1.1.0" ]
  run "$LIG" rollback
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "a running ComfyUI is stopped only for the switch and started again" {
  unit_on
  echo 1 > "$STUB_DIR/up_after"
  run "$LIG" update --yes
  [ "$status" -eq 0 ]
  [ "$(grep -n 'systemd-run' "$STUB_DIR/calls.log" | cut -d: -f1)" -lt \
    "$(grep -n 'systemctl --user stop local-ig.service' "$STUB_DIR/calls.log" | cut -d: -f1)" ]
  is_on
  notified "ComfyUI updated"
}

@test "a failed smoke test leaves the current release in place" {
  touch "$STUB_DIR/smoke_fails"
  echo "START_TIMEOUT=2" >> "$H/config/local-ig.conf"
  run "$LIG" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"failed its test; nothing was switched"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/releases/v1.1.0-* 2>/dev/null
}

@test "a resolution failure changes nothing" {
  touch "$STUB_DIR/compile_fails"
  run "$LIG" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"could not resolve"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "no network → clear error, nothing changed" {
  touch "$STUB_DIR/offline"
  run "$LIG" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"could not ask GitHub"* ]]
}
