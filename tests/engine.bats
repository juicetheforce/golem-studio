#!/usr/bin/env bats
# The engine commands the Golem Studio app drives: status --json, the queue and graceful stops,
# --events, detached jobs, logs, open, releases, verify --json and the last model sync.

load helper

setup() {
  common_setup
  mkdir -p "$HOME/golem-studio/config"
  printf 'START_TIMEOUT=3\nAUTO_SYNC_MODELS=0\n' > "$HOME/golem-studio/config/golem-studio.conf"
  export GOLEM_STUDIO_HELPER_PYTHON=python3 GOLEM_STUDIO_POLL_SECS=0.2
  GS="$REPO/bin/golem-studio"
}

teardown() { [[ -n ${FAKE_API_PID:-} ]] && kill "$FAKE_API_PID" 2>/dev/null; return 0; }

# jq-less JSON access: jget '<python expression on d>' <<< json
jget() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
# Every line is a JSON object (what --events promises).
all_json_lines() { python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]'; }
queue() { printf '{"left": %s, "polls_per_item": %s}\n' "$1" "${2:-0}" > "$FAKE_API_STATE/queue.json"; }
cancels() { cat "$FAKE_API_STATE/cancels.jsonl" 2>/dev/null; }

# --- status --json ------------------------------------------------------------

@test "status --json: off, with the GPU and nothing from Invoke" {
  gpu 1766 1
  run "$GS" status --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["state"]' <<<"$output")" = off ]
  [ "$(jget 'd["gpu"]["name"]' <<<"$output")" = "NVIDIA GeForce RTX 4090" ]
  [ "$(jget 'd["gpu"]["vram_used_mb"], d["gpu"]["vram_total_mb"], d["gpu"]["temp_c"]' <<<"$output")" = "1766 24564 45" ]
  [ "$(jget 'd["gpu"]["busy"], d["queue"], d["failure"], d["port"]' <<<"$output")" = "False None None 8188" ]
}

@test "plain status keeps its contract: on/off and exit 0/1" {
  run "$GS" status
  [ "$status" -eq 1 ]; [ "$output" = off ]
  unit_on
  run "$GS" status
  [ "$status" -eq 0 ]; [ "$output" = on ]
}

@test "status --json: a game using the GPU while off → busy, with the thresholds" {
  gpu 18600 94
  run "$GS" status --json
  [ "$(jget 'd["gpu"]["busy"], d["gpu"]["max_vram_mb"], d["gpu"]["max_util"]' <<<"$output")" = "True 8192 50" ]
}

@test "status --json: on, with the queue, Invoke's own VRAM and uptime" {
  fake_invoke_api
  queue 3
  cg_pids 4242 4243
  printf '4242, 7676\n999, 300\n' > "$STUB_DIR/compute_apps"
  echo $(( $(date +%s) - 100 )) > "$STUB_DIR/since"
  run "$GS" status --json
  echo "$output"
  [ "$(jget 'd["state"]' <<<"$output")" = on ]
  [ "$(jget 'd["gpu"]["invoke_vram_mb"]' <<<"$output")" = 7676 ]
  [ "$(jget 'd["queue"]["in_progress"], d["queue"]["pending"], d["queue"]["item_id"]' <<<"$output")" = "1 2 7" ]
  [ "$(jget 'd["queue"]["started_at"]' <<<"$output")" = "2026-09-28 12:52:09.123" ]
  [ "$(jget '100 <= d["uptime_s"] < 110' <<<"$output")" = True ]
}

@test "status --json: active but not answering yet → starting" {
  touch "$STUB_DIR/active.golem-studio.service"
  run "$GS" status --json
  [ "$(jget 'd["state"]' <<<"$output")" = starting ]
}

@test "status --json: exited on its own → failed, with the exit code and the last error line" {
  echo failed > "$STUB_DIR/state.golem-studio.service"
  echo 1 > "$STUB_DIR/exit_status"
  printf 'loading\ntorch.OutOfMemoryError: CUDA out of memory. Tried to allocate 3.50 GiB\nshutting down\n' > "$STUB_DIR/journal"
  run "$GS" status --json
  [ "$(jget 'd["state"], d["failure"]["exit_code"]' <<<"$output")" = "failed 1" ]
  [[ $(jget 'd["failure"]["last_error"]' <<<"$output") == "torch.OutOfMemoryError: CUDA out of memory"* ]]
}

@test "status --json: a start in progress (GPU check, before systemd) → starting, with the operation" {
  sleep 30 & local pid=$!
  echo "start $pid $(date +%s)" > "$XDG_RUNTIME_DIR/golem-studio.op"
  run "$GS" status --json
  kill "$pid"
  [ "$(jget 'd["state"], d["operation"]' <<<"$output")" = "starting start" ]
}

@test "status --json: a stale operation file (its process is gone) is ignored" {
  echo "update 999999 $(date +%s)" > "$XDG_RUNTIME_DIR/golem-studio.op"
  run "$GS" status --json
  [ "$(jget 'd["state"], d["operation"]' <<<"$output")" = "off None" ]
}

# --- queue and graceful stops ---------------------------------------------------

@test "queue --json reads Invoke's queue" {
  fake_invoke_api
  queue 2
  run "$GS" queue --json
  [ "$status" -eq 0 ]
  [ "$(jget 'd["in_progress"], d["pending"]' <<<"$output")" = "1 1" ]
}

@test "stop --when-idle waits for the queue to empty, then stops" {
  fake_invoke_api
  queue 3 3   # the first status read (deciding to wait) counts too
  run "$GS" stop --when-idle
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"Waiting for InvokeAI's queue: 3 image(s) left"* ]]
  [[ $output == *"1 image(s) left"* ]]
  ! is_on
  [ -z "$(cancels)" ]
  [ ! -e "$XDG_RUNTIME_DIR/golem-studio.stop-wait" ]
}

@test "stop --abort-wait withdraws a waiting stop: exit 3, Invoke keeps running" {
  fake_invoke_api
  queue 2 0
  "$GS" stop --when-idle > "$BATS_TEST_TMPDIR/out" 2>&1 & local pid=$!
  local i; for i in $(seq 50); do [[ -s $XDG_RUNTIME_DIR/golem-studio.stop-wait ]] && break; sleep 0.1; done
  run "$GS" status --json
  [ "$(jget 'd["state"], d["stop_waiting"]' <<<"$output")" = "on True" ]
  run "$GS" stop --abort-wait
  [ "$status" -eq 0 ]
  wait "$pid" || local rc=$?
  [ "${rc:-0}" -eq 3 ]
  grep -q "Stop withdrawn" "$BATS_TEST_TMPDIR/out"
  is_on
}

@test "stop --cancel-queue during a waiting stop turns it into cancel-and-stop" {
  fake_invoke_api
  queue 3 0
  "$GS" stop --when-idle > "$BATS_TEST_TMPDIR/out" 2>&1 & local pid=$!
  local i; for i in $(seq 50); do [[ -s $XDG_RUNTIME_DIR/golem-studio.stop-wait ]] && break; sleep 0.1; done
  run "$GS" stop --cancel-queue
  [ "$status" -eq 0 ]
  [[ $output == *"asked the waiting stop to cancel the queue"* ]]
  wait "$pid"
  ! is_on
  cancels | grep -q all_except_current
  cancels | grep -q '"7"'
}

@test "stop --cancel-queue cancels the queued images and the one in progress, then stops" {
  fake_invoke_api
  queue 3 0
  run "$GS" stop --cancel-queue
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"Cancelling InvokeAI's queue (3 image(s))"* ]]
  [ "$(cancels | head -1)" = '{"cancel": "all_except_current"}' ]
  [ "$(cancels | sed -n 2p)" = '{"cancel": "7"}' ]
  ! is_on
}

@test "stop --abort-wait with nothing waiting is an error" {
  run "$GS" stop --abort-wait
  [ "$status" -eq 1 ]
  [[ $output == *"no stop is waiting"* ]]
}

@test "stop --when-idle with an empty queue stops at once" {
  fake_invoke_api
  run "$GS" stop --when-idle
  [ "$status" -eq 0 ]
  ! is_on
}

# --- --events and jobs --------------------------------------------------------

@test "start --events: JSON lines only, three steps, done with exit 0" {
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start --events
  echo "$output"
  [ "$status" -eq 0 ]
  all_json_lines <<<"$output"
  [[ $output == *'"event":"step","id":"gpu","n":1,"of":3'* ]]
  [[ $output == *'"event":"step","id":"wait","n":3,"of":3'* ]]
  [[ $output == *'{"event":"line","text":"on"}'* ]]
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":0,"message":""}' ]]
}

@test "start --events with a game on the GPU: a gpu_busy event and done with exit 2" {
  gpu 18600 94
  run "$GS" start --events
  [ "$status" -eq 2 ]
  all_json_lines <<<"$output"
  [[ $output == *'"event":"gpu_busy","used_mb":18600,"total_mb":24564,"util":94'* ]]
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":2,"message":"GPU busy:'* ]]
}

@test "job run: detached in a transient unit, events to a file, exit status once done; job list" {
  unit_on
  run "$GS" job run stop
  [ "$status" -eq 0 ]
  local id events
  id=$(jget 'd["id"]' <<<"$output"); events=$(jget 'd["events"]' <<<"$output")
  called "systemd-run --user --quiet --collect --unit=golem-studio-job-$id -p KillMode=process"
  local i; for i in $(seq 50); do [[ -f $XDG_RUNTIME_DIR/golem-studio/jobs/$id.exit ]] && break; sleep 0.1; done
  [ "$(cat "$XDG_RUNTIME_DIR/golem-studio/jobs/$id.exit")" = 0 ]
  all_json_lines < "$events"
  [[ $(tail -1 "$events") == '{"event":"done","exit":0,"message":""}' ]]
  ! is_on
  run "$GS" job list --json
  [ "$(jget 'd[0]["state"], d[0]["exit"], d[0]["command"]' <<<"$output")" = "done 0 stop" ]
}

@test "job run only runs the commands the app uses" {
  run "$GS" job run inspect x
  [ "$status" -eq 1 ]
  [[ $output == *"not a command the app runs"* ]]
}

@test "a job whose unit is gone without an exit status is reported lost" {
  mkdir -p "$XDG_RUNTIME_DIR/golem-studio/jobs"
  echo "update --yes" > "$XDG_RUNTIME_DIR/golem-studio/jobs/x-update-1.cmd"
  run "$GS" job list --json
  [ "$(jget 'd[0]["state"]' <<<"$output")" = lost ]
}

# --- logs, open ------------------------------------------------------------------

@test "logs --json parses Invoke's plain log format and systemd's lines" {
  cat > "$STUB_DIR/journal" <<'EOF'
1790000000.100000 host systemd[1]: Started golem-studio.service - golem-studio (InvokeAI).
1790000001.200000 host invokeai-web[42]: [2026-09-28 12:41:07,512]::[ModelManagerService]::INFO --> Loaded model "x" in 2.3s
1790000002.300000 host invokeai-web[42]: [2026-09-28 12:41:08,000]::[InvokeAI]::WARNING --> VRAM is low
1790000003.400000 host invokeai-web[42]: Traceback (most recent call last):
EOF
  run "$GS" logs --json -n 50
  echo "$output"
  [ "$status" -eq 0 ]
  all_json_lines <<<"$output"
  [ "$(sed -n 1p <<<"$output" | jget 'd["source"], d["level"]')" = "systemd INFO" ]
  [ "$(sed -n 2p <<<"$output" | jget 'd["source"], d["level"], d["msg"]')" = 'ModelManagerService INFO Loaded model "x" in 2.3s' ]
  [ "$(sed -n 3p <<<"$output" | jget 'd["level"], d["t"]')" = "WARNING 1790000002.3" ]
  [ "$(sed -n 4p <<<"$output" | jget 'd["level"]')" = ERROR ]
  called "journalctl --user -u golem-studio.service --no-pager -n 50 -o short-unix"
}

@test "open images / models / studio / invoke use xdg-open, detached" {
  "$GS" open images; "$GS" open models; "$GS" open; "$GS" open invoke
  sleep 0.2
  called "xdg-open $HOME/Pictures/golem-studio"
  called "xdg-open $HOME/golem-studio-models"
  called "xdg-open http://127.0.0.1:8188/studio/$"
  called "xdg-open http://127.0.0.1:8188$"
  ! called "inherited fd 9"
}

# --- releases, verify, models last ------------------------------------------------

@test "releases --json: current and previous, with previous's database copy" {
  local H=$HOME/golem-studio
  mkdir -p "$H/releases/invokeai-6.14.2-aaaa/.venv" "$H/releases/invokeai-6.14.3-bbbb/.venv" "$H/backups"
  printf 'ENGINE=invokeai\nVERSION=6.14.2\nSOURCE=installer\nPYTHON=3.12.14\nBUILT=2026-09-28T10:00:00+02:00\n' > "$H/releases/invokeai-6.14.2-aaaa/.release"
  printf 'ENGINE=invokeai\nVERSION=6.14.3\nSOURCE=update\nPYTHON=3.12.14\nBUILT=2026-10-12T14:02:00+02:00\n' > "$H/releases/invokeai-6.14.3-bbbb/.release"
  ln -s releases/invokeai-6.14.3-bbbb "$H/current"; ln -s releases/invokeai-6.14.2-aaaa "$H/previous"
  echo db > "$H/backups/invokeai.db.invokeai-6.14.2-aaaa"
  run "$GS" releases --json
  echo "$output"
  [ "$(jget 'd["current"]["version"], d["current"]["source"], d["previous"]["version"]' <<<"$output")" = "6.14.3 update 6.14.2" ]
  [ "$(jget 'd["previous"]["db_copy_at"] is not None, d["current"]["db_copy_at"]' <<<"$output")" = "True None" ]
}

@test "releases --json with no previous release" {
  run "$GS" releases --json
  [ "$(jget 'd["current"], d["previous"]' <<<"$output")" = "None None" ]
}

@test "verify --json: a checklist with the service, driver, folders, disk and rollback checks" {
  mkdir -p "$HOME/.config/systemd/user" && touch "$HOME/.config/systemd/user/golem-studio.service"
  run "$GS" verify --json
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(jget '" ".join(c["id"] for c in d["checks"])' <<<"$output")" = "service invoke torch driver folders disk app tray updates rollback" ]
  [ "$(jget '[c["status"] for c in d["checks"] if c["id"] == "app"][0]' <<<"$output")" = fail ]   # not installed here
  [ "$(jget '[c["status"] for c in d["checks"] if c["id"] == "tray"][0]' <<<"$output")" = ok ]
  [ "$(jget '[c["status"] for c in d["checks"] if c["id"] == "service"][0]' <<<"$output")" = ok ]
  [ "$(jget '[c["status"] for c in d["checks"] if c["id"] == "invoke"][0]' <<<"$output")" = info ]
  [ "$(jget '[c["detail"] for c in d["checks"] if c["id"] == "driver"][0]' <<<"$output")" = 595.99 ]
}

@test "models sync saves its summary; models last --json reads it back" {
  run "$GS" models last --json
  [ "$output" = null ]
  mkdir -p "$HOME/golem-studio-models/loras"
  mkst "$HOME/golem-studio-models/loras/detail.safetensors" lora_unet_x.lora_down.weight
  fake_invoke_api
  run "$GS" models sync
  [ "$status" -eq 0 ]
  run "$GS" models last --json
  [ "$(jget 'len(d["registered"]), d["total"], "at" in d' <<<"$output")" = "1 1 True" ]
}
