#!/usr/bin/env bats
# The update button: `golem-studio update` to a newer Golem Studio release, and back again. The releases
# are real self-extracting installers; GitHub is the curl stub.

load helper
bats_require_minimum_version 1.5.0

# installer <golem-studio version> <invoke version> [changes] — builds the installer for that release.
installer() {
  local tree=$BATS_TEST_TMPDIR/tree-$1
  make_release "$tree" "$2" "$1"
  [[ -n ${3:-} ]] && printf '%b' "$3" > "$tree/CHANGES.md"
  "$REPO/scripts/build-installer.sh" "$tree" "$BATS_TEST_TMPDIR/out/golem-studio-install-$1.sh" >/dev/null
}

# publish <version> [digest] — GitHub's newest Golem Studio release is this one.
publish() {
  local name=golem-studio-install-$1.sh
  cp "$BATS_TEST_TMPDIR/out/$name" "$STUB_DIR/downloads/$name"
  printf '{"tag_name": "v%s", "published_at": "2027-01-05T10:00:00Z", "assets": [{"name": "%s", "digest": "sha256:%s"}]}\n' \
    "$1" "$name" "${2:-$(sha256sum "$STUB_DIR/downloads/$name" | cut -d' ' -f1)}" > "$STUB_DIR/downloads/latest-studio"
}

jget() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0 GOLEM_STUDIO_HELPER_PYTHON=python3
  export TMPDIR=$BATS_TEST_TMPDIR/tmp; mkdir -p "$TMPDIR"
  H=$HOME/golem-studio
  GS=$H/bin/golem-studio
  DB=$HOME/golem-studio-user/invokeai/databases/invokeai.db
  installer 0.9.0 1.0.0
  bash "$BATS_TEST_TMPDIR/out/golem-studio-install-0.9.0.sh" >/dev/null
  echo "AUTO_SYNC_MODELS=0" >> "$H/config/golem-studio.conf"
  OLD=$(readlink "$H/current")
  mkdir -p "$(dirname "$DB")"; echo db-1 > "$DB"
  latest_release 1.0.0
  publish 0.9.0
  : > "$STUB_DIR/calls.log"
}

@test "on the newest release: nothing to update" {
  run "$GS" update --yes
  [ "$status" -eq 0 ]
  [[ $output == *"Golem Studio 0.9.0 is the newest release; nothing to update"* ]]
  run --separate-stderr "$GS" update --check --json
  [ "$(jget 'd["update"], d["current"], d["invoke_ahead"]' <<<"$output")" = "False 0.9.0 None" ]
}

@test "the quick check asks GitHub once and downloads nothing" {
  installer 0.9.1 1.0.0; publish 0.9.1
  run --separate-stderr "$GS" update --check --quick --json
  [ "$(jget 'd["update"], d["current"], d["latest"]' <<<"$output")" = "True 0.9.0 0.9.1" ]
  [ "$(grep -c '^curl' "$STUB_DIR/calls.log")" -eq 1 ]
}

@test "the preview: every version's changes since this one, InvokeAI, driver and packages; nothing changes" {
  installer 0.9.2 2.0.0 '# x\n\n## 0.9.2\n- Newest thing\n  over two lines.\n\n## 0.9.1\n- Older thing\n\n## 0.9.0\n- What is here\n'
  publish 0.9.2
  run --separate-stderr "$GS" update --check --json
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(jget '[(c["version"], c["items"]) for c in d["changes"]]' <<<"$output")" = "[('0.9.2', ['Newest thing over two lines.']), ('0.9.1', ['Older thing'])]" ]
  [ "$(jget 'd["invoke"]' <<<"$output")" = "{'current': '1.0.0', 'new': '2.0.0', 'changes': True}" ]
  [ "$(jget 'd["driver"]["ok"], d["driver"]["needs"], d["packages"]["key"][0]["new"]' <<<"$output")" = "True 570 2.0.0" ]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  [ "$(readlink "$H/current")" = "$OLD" ]
  [ -z "$(ls -A "$H/work")" ]
  run "$GS" update --check
  [[ $output == *"Golem Studio: 0.9.0 → 0.9.2 (released 2027-01-05)"*"InvokeAI:     1.0.0 → 2.0.0"*"- Newest thing over two lines."* ]]
}

@test "a release with the same InvokeAI: nothing is rebuilt, InvokeAI is stopped and started again" {
  installer 0.9.1 1.0.0; publish 0.9.1
  run --separate-stderr "$GS" update --check --json
  [ "$(jget 'd["invoke"]["changes"]' <<<"$output")" = False ]
  unit_on
  : > "$STUB_DIR/calls.log"
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" update --yes
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(cat "$H/VERSION")" = 0.9.1 ]
  [ "$(readlink "$H/current")" = "$OLD" ]
  ! called "systemd-run"
  called "systemctl --user stop golem-studio.service"
  is_on
  notified "Golem Studio updated"
  [ "$(ls "$H/installers" | tr '\n' ' ')" = "golem-studio-install-0.9.0.sh golem-studio-install-0.9.1.sh " ]
  [ ! -e "$H/cache/downloads/golem-studio-install-0.9.1.sh" ]
}

@test "back to the previous version: same InvokeAI, so its database is left alone; and forward again" {
  installer 0.9.1 1.0.0; publish 0.9.1
  "$GS" update --yes
  echo db-new-pictures > "$DB"
  run "$GS" releases --json
  [ "$(jget 'd["studio"], d["previous_studio"], d["restores_db"], d["previous"]["version"]' <<<"$output")" = "0.9.1 0.9.0 False 1.0.0" ]
  touch "$STUB_DIR/offline"               # everything it needs is on the machine
  run "$GS" rollback
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  [ "$(cat "$DB")" = db-new-pictures ]
  run "$GS" rollback
  [ "$status" -eq 0 ]
  [ "$(cat "$H/VERSION")" = 0.9.1 ]
}

@test "back to the previous version and the InvokeAI it ran, with its database" {
  installer 0.9.1 2.0.0; publish 0.9.1
  "$GS" update --yes
  [[ $(readlink "$H/current") == releases/invokeai-2.0.0-* ]]
  echo db-2-migrated > "$DB"
  run "$GS" releases --json
  [ "$(jget 'd["previous_studio"], d["previous"]["version"], d["restores_db"]' <<<"$output")" = "0.9.0 1.0.0 True" ]
  run "$GS" rollback
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  [ "$(readlink "$H/current")" = "$OLD" ]
  [ "$(cat "$DB")" = db-1 ]
}

@test "after InvokeAI alone was updated, rollback undoes only that" {
  installer 0.9.1 1.0.0; publish 0.9.1
  "$GS" update --yes
  latest_release 1.1.0
  run --separate-stderr "$GS" update --check --json
  [ "$(jget 'd["update"], d["invoke_ahead"]["latest"], d["invoke_ahead"]["tested"]' <<<"$output")" = "False 1.1.0 1.0.0" ]
  "$GS" update --invoke --yes
  [[ $(readlink "$H/current") == releases/invokeai-1.1.0-* ]]
  run "$GS" rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$H/current")" = "$OLD" ]
  [ "$(cat "$H/VERSION")" = 0.9.1 ]
}

@test "an update never takes InvokeAI back from a newer one" {
  latest_release 3.0.0
  "$GS" update --invoke --yes
  installer 0.9.1 2.0.0; publish 0.9.1
  run --separate-stderr "$GS" update --check --json
  [ "$(jget 'd["invoke"]["new"], d["invoke"]["changes"]' <<<"$output")" = "3.0.0 False" ]
  run "$GS" update --yes
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/invokeai-3.0.0-* ]]
  [ "$(cat "$H/VERSION")" = 0.9.1 ]
}

@test "two looks for an update at once don't spoil each other's download" {
  installer 0.9.1 1.0.0; publish 0.9.1; touch "$STUB_DIR/slow"
  "$GS" update --json > "$BATS_TEST_TMPDIR/one" 2>&1 & local first=$!
  sleep 0.6
  run --separate-stderr "$GS" update --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["latest"]' <<<"$output")" = 0.9.1 ]
  wait "$first"
  ! ls "$H"/work/studio-* 2>/dev/null
}

@test "a damaged download is refused: nothing changes and nothing is stopped" {
  installer 0.9.1 1.0.0; publish 0.9.1 "$(printf '%064d' 5)"
  unit_on
  run "$GS" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"checksum mismatch"* ]]
  is_on
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  ! ls "$H"/cache/downloads/golem-studio-install-* 2>/dev/null
}

@test "a release without a checksum, or a file that is another version, is refused" {
  installer 0.9.1 1.0.0; publish 0.9.1
  sed -i 's/"digest": "[^"]*"/"digest": null/' "$STUB_DIR/downloads/latest-studio"
  run "$GS" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"no single checksum"* ]]
  cp "$BATS_TEST_TMPDIR/out/golem-studio-install-0.9.1.sh" "$BATS_TEST_TMPDIR/out/golem-studio-install-0.9.5.sh"
  publish 0.9.5
  run "$GS" update --yes
  [ "$status" -eq 1 ]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
}

@test "no connection: a plain sentence, nothing changed" {
  touch "$STUB_DIR/offline"
  run "$GS" update --check --json
  [ "$status" -eq 1 ]
  [[ $output == *"could not ask GitHub for the newest Golem Studio; is the machine online?"* ]]
}

@test "a driver that's too old: shown in the preview, and refused" {
  installer 0.9.1 1.0.0; publish 0.9.1
  echo 560.10 > "$STUB_DIR/driver"
  run --separate-stderr "$GS" update --check --json
  [ "$(jget 'd["driver"]["ok"]' <<<"$output")" = False ]
  run "$GS" update --yes
  [ "$status" -eq 1 ]
  [[ $output == *"needs NVIDIA driver 570 or newer"* ]]
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
}

@test "a new InvokeAI that fails its test: still on the old version, and it says why" {
  installer 0.9.1 2.0.0; publish 0.9.1
  unit_on
  touch "$STUB_DIR/smoke_fails"
  echo "START_TIMEOUT=2" >> "$H/config/golem-studio.conf"
  run "$GS" update --yes --events
  echo "$output"
  [ "$status" -eq 1 ]
  [[ $output == *'{"event":"error","text":"InvokeAI 2.0.0 failed its test; nothing was switched'* ]]
  is_on
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
  notified "Golem Studio update failed"
}

@test "for the app: five steps as JSON lines, one done at the very end, the app closed and opened again" {
  installer 0.9.1 2.0.0; publish 0.9.1
  unit_on
  fake_app shown
  echo 1 > "$STUB_DIR/up_after"
  export GOLEM_STUDIO_JOB_EXIT=$BATS_TEST_TMPDIR/job.exit
  run "$GS" update --yes --when-idle --events
  echo "$output"
  [ "$status" -eq 0 ]
  python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]' <<<"$output"
  local steps
  steps=$(python3 -c 'import json,sys; print(" ".join(json.loads(l)["id"] for l in sys.stdin if "\"step\"" in l))' <<<"$output")
  [[ $steps == "download build test stop switch"* ]]
  [ "$(grep -c '"event":"done"' <<<"$output")" -eq 1 ]
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":0,"message":""}' ]]
  ! kill -0 "$FAKE_APP_PID" 2>/dev/null
  called "python -m golem_studio_admin"
  is_on
}

@test "the app opened by an update doesn't hold its lock: the next command isn't refused" {
  installer 0.9.1 1.0.0; publish 0.9.1
  fake_app shown
  touch "$STUB_DIR/app_stays"
  run "$GS" update --yes
  [ "$status" -eq 0 ]
  run "$GS" stop
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output != *"another golem-studio command"* ]]
}

@test "withdrawing the stop while it waits for the queue: exit 3, nothing switched" {
  installer 0.9.1 1.0.0; publish 0.9.1
  fake_invoke_api
  printf '{"left": 2, "polls_per_item": 1000}\n' > "$FAKE_API_STATE/queue.json"
  GOLEM_STUDIO_POLL_SECS=0.2 "$GS" update --yes --when-idle > "$BATS_TEST_TMPDIR/log" 2>&1 &
  local pid=$! i rc=0
  for i in $(seq 100); do [[ -f $XDG_RUNTIME_DIR/golem-studio.stop-wait ]] && break; sleep 0.2; done
  "$GS" stop --abort-wait
  wait "$pid" || rc=$?
  kill "$FAKE_API_PID"
  cat "$BATS_TEST_TMPDIR/log"
  [ "$rc" -eq 3 ]
  is_on
  [ "$(cat "$H/VERSION")" = 0.9.0 ]
}
