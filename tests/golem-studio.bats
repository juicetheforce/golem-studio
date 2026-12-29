#!/usr/bin/env bats
# Control script: start/stop/status/rollback against stubbed systemctl, nvidia-smi, curl.

load helper

setup() {
  common_setup
  mkdir -p "$HOME/golem-studio/config"
  printf 'START_TIMEOUT=3\nAUTO_SYNC_MODELS=0\n' > "$HOME/golem-studio/config/golem-studio.conf"
  GS="$REPO/bin/golem-studio"
}

@test "status: off prints off and exits 1" {
  run "$GS" status
  [ "$status" -eq 1 ]
  [ "$output" = off ]
}

@test "status: on prints on and exits 0" {
  unit_on
  run "$GS" status
  [ "$status" -eq 0 ]
  [ "$output" = on ]
}

@test "start: idle GPU → starts, waits for HTTP, notifies" {
  echo 2 > "$STUB_DIR/up_after"
  run "$GS" start
  [ "$status" -eq 0 ]
  is_on
  notified "InvokeAI is on"
  ! called xdg-open
}

@test "start --open opens the browser" {
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start --open
  [ "$status" -eq 0 ]
  sleep 0.2   # xdg-open is detached with setsid
  called "xdg-open http://127.0.0.1:8188/studio/"
  ! called "inherited fd 9"
}

@test "start: game using VRAM → refuses with exit 2 and a warning" {
  gpu 15000 20
  run "$GS" start
  [ "$status" -eq 2 ]
  ! is_on
  ! called "systemctl --user start"
  notified "golem-studio not started"
}

@test "start: high GPU load → refuses with exit 2" {
  gpu 3000 95
  run "$GS" start
  [ "$status" -eq 2 ]
  ! is_on
}

@test "start --force ignores a busy GPU" {
  gpu 15000 95
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start --force
  [ "$status" -eq 0 ]
  is_on
}

@test "start: InvokeAI exits during startup → exit 1 and failure notification" {
  touch "$STUB_DIR/dies_on_start"
  run "$GS" start
  [ "$status" -eq 1 ]
  notified "failed to start"
}

@test "start: no response before timeout → stops the unit again, exit 1" {
  run "$GS" start
  [ "$status" -eq 1 ]
  ! is_on
  called "systemctl --user stop golem-studio.service"
  notified "No response after 3s"
}

@test "start: already on → no second start, exit 0" {
  unit_on
  run "$GS" start
  [ "$status" -eq 0 ]
  ! called "systemctl --user start"
}

@test "stop: frees VRAM and reports how much" {
  unit_on
  gpu 12000 0
  echo "1800 24564 0" > "$STUB_DIR/vram_after_stop"
  sleep 1000 & pid=$!
  cg_pids "$pid"; echo "$pid" > "$STUB_DIR/kill_on_stop"
  run "$GS" stop
  [ "$status" -eq 0 ]
  [ "$output" = off ]
  ! is_on
  notified "Freed 10.0 GB VRAM. 1.8 GB now in use"
}

@test "stop: a surviving process → exit 1 and critical notification" {
  unit_on
  sleep 1000 & pid=$!
  cg_pids "$pid"
  run "$GS" stop
  kill "$pid"
  [ "$status" -eq 1 ]
  [[ $output == *"still running after stop: $pid"* ]]
  notified "urgency=critical .*golem-studio stop incomplete"
}

@test "stop: a process still holding the GPU → exit 1" {
  unit_on
  cg_pids 999999
  echo 999999 > "$STUB_DIR/compute_pids"
  run "$GS" stop
  [ "$status" -eq 1 ]
}

@test "stop: already off → exit 0" {
  run "$GS" stop
  [ "$status" -eq 0 ]
  ! called "systemctl --user stop"
}

@test "there is no toggle any more: the app is the interface" {
  run "$GS" toggle
  [ "$status" -eq 64 ]
  ! is_on
}

@test "app: refuses clearly when the app isn't installed" {
  run "$GS" app
  [ "$status" -eq 1 ]
  [[ $output == *"the Golem Studio app isn't installed"* ]]
}

@test "a second command while one is running reports busy" {
  exec 8>"$XDG_RUNTIME_DIR/golem-studio.lock"
  flock 8
  run "$GS" start
  exec 8>&-
  [ "$status" -eq 1 ]
  notified "golem-studio is busy"
}

@test "status does not wait for the lock (the app polls it)" {
  exec 8>"$XDG_RUNTIME_DIR/golem-studio.lock"
  flock 8
  run "$GS" status
  exec 8>&-
  [ "$status" -eq 1 ]
  [ "$output" = off ]
}

@test "rollback: swaps current and previous and restores the database" {
  local h=$HOME/golem-studio
  mkdir -p "$h/releases/v1-aaaa" "$h/releases/v2-bbbb" "$h/backups" "$HOME/golem-studio-user/invokeai/databases"
  ln -s releases/v2-bbbb "$h/current"; ln -s releases/v1-aaaa "$h/previous"
  echo old-db > "$h/backups/invokeai.db.v1-aaaa"
  echo new-db > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  run "$GS" rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$h/current")" = releases/v1-aaaa ]
  [ "$(readlink "$h/previous")" = releases/v2-bbbb ]
  [ "$(cat "$HOME/golem-studio-user/invokeai/databases/invokeai.db")" = old-db ]
  [ "$(cat "$h/backups/invokeai.db.v2-bbbb")" = new-db ]
}

@test "rollback without a previous release fails" {
  mkdir -p "$HOME/golem-studio/releases/v1"; ln -s releases/v1 "$HOME/golem-studio/current"
  run "$GS" rollback
  [ "$status" -eq 1 ]
  [[ $output == *"no previous release"* ]]
}

@test "unknown command → usage, exit 64" {
  run "$GS" frobnicate
  [ "$status" -eq 64 ]
}

@test "inspect: marked v-pred SDXL checkpoint" {
  mkst "$BATS_TEST_TMPDIR/m.safetensors" model.diffusion_model.x conditioner.embedders.1.model.y v_pred ztsnr
  run "$GS" inspect "$BATS_TEST_TMPDIR/m.safetensors"
  [ "$status" -eq 0 ]
  [[ $output == *"SDXL checkpoint"* ]]
  [[ $output == *"golem-studio-models/checkpoints/"* ]]
  [[ $output == *"v-pred:    YES"*"zero terminal SNR"* ]]
}

@test "inspect: SDXL checkpoint without a v-pred marker" {
  mkst "$BATS_TEST_TMPDIR/m.safetensors" model.diffusion_model.x conditioner.embedders.1.model.y
  run "$GS" inspect "$BATS_TEST_TMPDIR/m.safetensors"
  [ "$status" -eq 0 ]
  [[ $output == *"no marker"*"Prediction Type"* ]]
}

@test "inspect: LoRA goes to loras/ and shows its training base" {
  mkst "$BATS_TEST_TMPDIR/l.safetensors" lora_unet_down_blocks_0.lora_down.weight -- '{"ss_base_model_version":"sdxl_base_v1-0"}'
  run "$GS" inspect "$BATS_TEST_TMPDIR/l.safetensors"
  [ "$status" -eq 0 ]
  [[ $output == *"type:      LoRA"* ]]
  [[ $output == *"trained:   sdxl_base_v1-0"* ]]
  [[ $output == *"golem-studio-models/loras/"* ]]
  [[ $output != *"v-pred"* ]]
}

@test "inspect: SD 1.x checkpoint is flagged as not SDXL" {
  mkst "$BATS_TEST_TMPDIR/s.safetensors" model.diffusion_model.x cond_stage_model.y
  run "$GS" inspect "$BATS_TEST_TMPDIR/s.safetensors"
  [[ $output == *"not SDXL"* ]]
}

@test "inspect: a non-safetensors file is rejected" {
  echo "hello" > "$BATS_TEST_TMPDIR/x.safetensors"
  run "$GS" inspect "$BATS_TEST_TMPDIR/x.safetensors"
  [ "$status" -eq 1 ]
  [[ $output == *"not a .safetensors file"* ]]
}

@test "start registers new model files in the background when AUTO_SYNC_MODELS=1" {
  echo "AUTO_SYNC_MODELS=1" >> "$HOME/golem-studio/config/golem-studio.conf"
  printf '#!/usr/bin/env bash\necho "$*" > "%s/synced"\n' "$STUB_DIR" > "$STUB_DIR/helper"; chmod +x "$STUB_DIR/helper"
  export GOLEM_STUDIO_HELPER_PYTHON=$STUB_DIR/helper
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start
  [ "$status" -eq 0 ]
  for i in $(seq 30); do [ -f "$STUB_DIR/synced" ] && break; sleep 0.1; done
  grep -q -- "--notify" "$STUB_DIR/synced"
}

@test "start does not sync models when AUTO_SYNC_MODELS=0" {
  printf '#!/usr/bin/env bash\ntouch "%s/synced"\n' "$STUB_DIR" > "$STUB_DIR/helper"; chmod +x "$STUB_DIR/helper"
  export GOLEM_STUDIO_HELPER_PYTHON=$STUB_DIR/helper
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start
  sleep 0.5
  [ ! -f "$STUB_DIR/synced" ]
}

@test "the background model sync doesn't hold the start/stop lock (stop right after start works)" {
  echo "AUTO_SYNC_MODELS=1" >> "$HOME/golem-studio/config/golem-studio.conf"
  printf '#!/usr/bin/env bash\nsleep 5\n' > "$STUB_DIR/helper"; chmod +x "$STUB_DIR/helper"
  export GOLEM_STUDIO_HELPER_PYTHON=$STUB_DIR/helper
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start
  [ "$status" -eq 0 ]
  run "$GS" stop
  [ "$status" -eq 0 ]
  [[ $output != *"another golem-studio command is running"* ]]
  ! is_on
}
