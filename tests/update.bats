#!/usr/bin/env bats
# golem-studio update: Invoke's own lock for the new release, preview with driver check, confirmation,
# build beside, smoke test, switch, rollback.

load helper
bats_require_minimum_version 1.5.0

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0
  make_release "$BATS_TEST_TMPDIR/rel1" 1.0.0
  "$BATS_TEST_TMPDIR/rel1/install.sh" >/dev/null
  H=$HOME/golem-studio
  OLD=$(readlink "$H/current")
  GS=$H/bin/golem-studio
  echo "AUTO_SYNC_MODELS=0" >> "$H/config/golem-studio.conf"
  latest_release 1.1.0
  : > "$STUB_DIR/calls.log"
}

@test "already on the newest release → nothing to do" {
  latest_release 1.0.0
  run "$GS" update --invoke --yes
  [ "$status" -eq 0 ]
  [[ $output == *"newest release; nothing to update"* ]]
  ! called "uv export"
}

@test "the rig's driver 595.99 also passes for a CUDA 13 build" {
  touch "$STUB_DIR/export_cu130"
  run "$GS" update --invoke --check
  [ "$status" -eq 0 ]
  [[ $output == *"595.99 installed; PyTorch cu130 needs >= 580. OK"* ]]
}

@test "an update whose lock moves to another CUDA build is fetched from that build's index" {
  touch "$STUB_DIR/export_cu130"
  run "$GS" update --invoke --yes
  echo "$output"
  [ "$status" -eq 0 ]
  called "uv pip sync --require-hashes --index https://pypi.org/simple --default-index https://download.pytorch.org/whl/cu130 "
  ! called "uv pip sync .*whl/cu128"
  [[ $(readlink "$H/current") == releases/invokeai-1.1.0-* ]]
}

@test "packages that can't be installed: said so, no smoke test, nothing switched or left behind" {
  touch "$STUB_DIR/sync_fails"
  run "$GS" update --invoke --yes
  echo "$output"
  [ "$status" -eq 1 ]
  [[ $output == *"InvokeAI 1.1.0 couldn't be installed"* ]]
  [[ $output != *"failed its test"* ]]
  ! called "systemd-run"
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/releases/invokeai-1.1.0-* 2>/dev/null
}

@test "--check shows version, driver check and package changes, and changes nothing" {
  run "$GS" update --invoke --check
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"InvokeAI:  1.0.0 → 1.1.0 (released 2026-10-01)"* ]]
  [[ $output == *"releases/tag/v1.1.0"* ]]
  [[ $output == *"Driver:    595.99 installed; PyTorch cu128 needs >= 525. OK"* ]]
  [[ $output == *"invokeai"*"1.0.0 → 1.1.0"* ]]
  [[ $output == *"torch"*"0.0+cu128 → 1.0+cu128"* ]]
  [[ $output == *"newpkg"*"(new) → 2.0"* ]]
  [[ $output != *"pywin32"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/releases/invokeai-1.1.0-* 2>/dev/null
  [ ! -e "$H/work/update-1.1.0" ]
}

@test "uses the new release's own uv.lock (exported with the cuda extra), not a fresh resolution" {
  run "$GS" update --invoke --check
  [ "$status" -eq 0 ]
  called "curl .*raw.githubusercontent.com/invoke-ai/InvokeAI/v1.1.0/uv.lock"
  called "uv export --frozen --no-dev --extra cuda"
  ! called "uv pip compile"
}

@test "a new PyTorch CUDA build the driver can't run is refused, even with --yes" {
  touch "$STUB_DIR/export_cu130"
  echo 575.51 > "$STUB_DIR/driver"
  run "$GS" update --invoke --yes
  [ "$status" -eq 1 ]
  [[ $output == *"Driver:    575.51 installed, but PyTorch cu130 needs >= 580. Update the NVIDIA driver first."* ]]
  [[ $output == *"not applied: the NVIDIA driver is too old"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "without a terminal and without --yes it refuses to apply" {
  run "$GS" update --invoke </dev/null
  [ "$status" -eq 1 ]
  [[ $output == *"add --yes"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "answering no at the prompt applies nothing" {
  run "$REPO/tests/with-tty" "n" "$GS" update --invoke
  [ "$status" -eq 0 ]
  [[ $output == *"Apply this update? [y/N]"* ]]
  [[ $output == *"Not applied."* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "answering yes builds beside, smoke-tests, switches and keeps the previous for rollback" {
  mkdir -p "$HOME/golem-studio-user/invokeai/databases"; echo db-1.0 > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  run "$REPO/tests/with-tty" "y" "$GS" update --invoke
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/invokeai-1.1.0-* ]]
  [ "$(readlink "$H/previous")" = "$OLD" ]
  grep -q "^SOURCE=update" "$H/current/.release"
  grep -q "^PYTHON=3.12" "$H/current/.release"
  grep -q "invokeai==1.1.0" "$H/current/requirements.lock"
  called "uv python install --no-bin 3.12"
  called "systemd-run --user .*--unit=golem-studio-smoke.service"
  [ ! -e "$H/work/update-1.1.0" ]
  echo db-1.1-migrated > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  run "$GS" rollback
  [ "$(readlink "$H/current")" = "$OLD" ]
  [ "$(cat "$HOME/golem-studio-user/invokeai/databases/invokeai.db")" = db-1.0 ]
}

@test "a running InvokeAI is stopped only for the switch and started again" {
  unit_on
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" update --invoke --yes
  [ "$status" -eq 0 ]
  [ "$(grep -n 'systemd-run' "$STUB_DIR/calls.log" | cut -d: -f1)" -lt \
    "$(grep -n 'systemctl --user stop golem-studio.service' "$STUB_DIR/calls.log" | cut -d: -f1)" ]
  is_on
  notified "InvokeAI updated"
}

@test "a failed smoke test leaves the current release in place" {
  touch "$STUB_DIR/smoke_fails"
  echo "START_TIMEOUT=2" >> "$H/config/golem-studio.conf"
  run "$GS" update --invoke --yes
  [ "$status" -eq 1 ]
  [[ $output == *"failed its test; nothing was switched"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/releases/invokeai-1.1.0-* 2>/dev/null
}

@test "a missing wheel on PyPI or a failed export changes nothing" {
  touch "$STUB_DIR/export_fails"
  run "$GS" update --invoke --yes
  [ "$status" -eq 1 ]
  [[ $output == *"could not get InvokeAI 1.1.0's package lock"* ]]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "no network → clear error, nothing changed" {
  touch "$STUB_DIR/offline"
  run "$GS" update --invoke --yes
  [ "$status" -eq 1 ]
  [[ $output == *"could not ask GitHub"* ]]
}


# --- for the app: JSON preview, quick check, events -------------------------------

jget() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

@test "--check --json: the preview as JSON, with the driver check, packages and release notes" {
  export GOLEM_STUDIO_HELPER_PYTHON=python3
  run --separate-stderr "$GS" update --invoke --check --json
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(jget 'd["update"], d["current"], d["latest"], d["published"]' <<<"$output")" = "True 1.0.0 1.1.0 2026-10-01T10:00:00Z" ]
  [ "$(jget 'd["driver"]["ok"], d["driver"]["installed"], d["driver"]["cuda"], d["driver"]["needs"]' <<<"$output")" = "True 595.99 cu128 525" ]
  [ "$(jget '[c["name"] for c in d["packages"]["key"]]' <<<"$output")" = "['invokeai', 'torch']" ]
  [ "$(jget 'd["packages"]["other"][0]["name"], d["packages"]["other"][0]["old"]' <<<"$output")" = "newpkg None" ]
  [ "$(jget '[(s["kind"], s["items"]) for s in d["notes"]["sections"]]' <<<"$output")" = "[('feature', ['Custom fonts for the Canvas text tool']), ('fix', ['Fix the I hotkey'])]" ]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! ls -d "$H"/work/update-* 2>/dev/null
}

@test "--check --json with a CUDA build golem-studio doesn't know: driver not ok, and a plain update refuses" {
  export GOLEM_STUDIO_HELPER_PYTHON=python3
  touch "$STUB_DIR/export_cu140"
  run --separate-stderr "$GS" update --invoke --check --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["driver"]["ok"], d["driver"]["needs"]' <<<"$output")" = "False None" ]
  [[ $(jget 'd["driver"]["text"]' <<<"$output") == *"doesn't know the driver requirement"* ]]
  run "$GS" update --invoke --yes
  [ "$status" -eq 1 ]
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "--check --quick --json asks GitHub only: no lock is fetched" {
  run --separate-stderr "$GS" update --invoke --check --quick --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["update"], d["latest"], d["url"]' <<<"$output")" = "True 1.1.0 https://github.com/invoke-ai/InvokeAI/releases/tag/v1.1.0" ]
  ! called "uv export"
  ! called "raw.githubusercontent.com"
}

@test "--check --json when already on the newest release: update false" {
  latest_release 1.0.0
  run --separate-stderr "$GS" update --invoke --check --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["update"], d["current"]' <<<"$output")" = "False 1.0.0" ]
}

@test "update --yes --events: the five steps as JSON lines, done with exit 0" {
  unit_on
  echo 1 > "$STUB_DIR/up_after"   # the restarted InvokeAI answers
  run "$GS" update --invoke --yes --events
  echo "$output"
  [ "$status" -eq 0 ]
  python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]' <<<"$output"
  local steps
  steps=$(python3 -c 'import json,sys; print(" ".join(json.loads(l)["id"] for l in sys.stdin if "\"step\"" in l))' <<<"$output")
  [[ $steps == "lock build test stop switch"* ]]
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":0,"message":""}' ]]
  [ "$(readlink "$H/current")" != "$OLD" ]
}

@test "rollback --cancel-queue cancels Invoke's queue before stopping" {
  run "$GS" update --invoke --yes
  [ "$status" -eq 0 ]
  fake_invoke_api
  printf '{"left": 2, "polls_per_item": 0}\n' > "$FAKE_API_STATE/queue.json"
  run "$GS" rollback --cancel-queue
  kill "$FAKE_API_PID"
  echo "$output"
  [ "$status" -eq 0 ]
  grep -q all_except_current "$FAKE_API_STATE/cancels.jsonl"
  [ "$(readlink "$H/current")" = "$OLD" ]
}

@test "rollback with no previous release fails before stopping anything" {
  unit_on
  run "$GS" rollback
  [ "$status" -eq 1 ]
  [[ $output == *"no previous release"* ]]
  is_on
}

@test "an InvokeAI update and a rollback never touch the app" {
  local sha; sha=$(cat "$H/admin/.lock-sha")
  run "$GS" update --invoke --yes
  [ "$status" -eq 0 ]
  run "$GS" rollback
  [ "$status" -eq 0 ]
  ! called "uv venv --quiet --python 3.12.14 $H/admin/.venv"
  [ "$(cat "$H/admin/.lock-sha")" = "$sha" ]
  [ -f "$H/admin/app/qml/Main.qml" ]
}
