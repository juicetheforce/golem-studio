#!/usr/bin/env bats
# golem-studio models sync against a fake InvokeAI model-manager API (real HTTP, real helper script).

load helper

setup() {
  common_setup
  M=$HOME/golem-studio-models
  mkdir -p "$M"/{checkpoints,loras,vae,invoke/sdxl/main} "$HOME/golem-studio/config"
  export GOLEM_STUDIO_HELPER_PYTHON=python3
  GS="$REPO/bin/golem-studio"
}

teardown() { [[ -n ${FAKE_API_PID:-} ]] && kill "$FAKE_API_PID" 2>/dev/null; return 0; }

installs() { cat "$FAKE_API_STATE/installs.jsonl" 2>/dev/null; }

@test "registers new files in place; v-pred marked checkpoints get v_prediction" {
  mkst "$M/checkpoints/noob-vpred.safetensors" model.diffusion_model.x conditioner.embedders.1.y v_pred ztsnr
  mkst "$M/checkpoints/illustrious.safetensors" model.diffusion_model.x conditioner.embedders.1.y
  mkst "$M/loras/style.safetensors" lora_unet_x.lora_down.weight
  fake_invoke_api
  run "$GS" models sync
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"Registered 3 new model(s) in place"* ]]
  [[ $output == *"noob-vpred (sdxl main, v-prediction)"* ]]
  [ "$(installs | wc -l)" -eq 3 ]
  installs | grep -q "\"source\": \"$M/checkpoints/noob-vpred.safetensors\", \"inplace\": \"true\", \"body\": {\"prediction_type\": \"v_prediction\"}"
  installs | grep -q "\"source\": \"$M/checkpoints/illustrious.safetensors\", \"inplace\": \"true\", \"body\": {}"
  installs | grep -q "loras/style.safetensors"
}

@test "skips files already registered, Invoke's own folder, hidden and non-model files" {
  mkst "$M/checkpoints/known.safetensors" model.diffusion_model.x
  mkst "$M/invoke/sdxl/main/downloaded.safetensors" model.diffusion_model.x
  mkst "$M/checkpoints/.partial.safetensors" model.diffusion_model.x
  echo notes > "$M/checkpoints/README.txt"
  mkdir -p "$BATS_TEST_TMPDIR/api"
  printf '[{"key": "k1", "name": "known", "path": "%s"}]\n' "$M/checkpoints/known.safetensors" > "$BATS_TEST_TMPDIR/api/models.json"
  fake_invoke_api
  run "$GS" models sync
  [ "$status" -eq 0 ]
  [[ $output == *"Registered 0 new model(s) in place; 1 already known"* ]]
  [ -z "$(installs)" ]
}

@test "reports registrations whose file is missing, without removing them" {
  mkdir -p "$BATS_TEST_TMPDIR/api"
  printf '[{"key": "k1", "name": "gone", "path": "%s"}, {"key": "k2", "name": "managed", "path": "sdxl/main/x.safetensors"}]\n' \
    "$M/checkpoints/gone.safetensors" > "$BATS_TEST_TMPDIR/api/models.json"
  fake_invoke_api
  run "$GS" models sync
  [ "$status" -eq 0 ]
  [[ $output == *"registered but the file is missing: gone"* ]]
  [[ $output != *"managed"* ]]
}

@test "failures and duplicates are reported; failures give exit 1" {
  mkst "$M/checkpoints/bad-file.safetensors" something
  mkst "$M/checkpoints/dup-copy.safetensors" model.diffusion_model.x
  mkst "$M/checkpoints/good.safetensors" model.diffusion_model.x
  fake_invoke_api
  run "$GS" models sync
  [ "$status" -eq 1 ]
  [[ $output == *"Registered 1 new model(s)"* ]]
  [[ $output == *"failed: $M/checkpoints/bad-file.safetensors: Unable to determine model type"* ]]
  [[ $output == *"already registered from another path: $M/checkpoints/dup-copy.safetensors"* ]]
}

@test "a file Invoke can't identify is a failure, not a registration; later syncs still say so" {
  mkst "$M/checkpoints/mystery.safetensors" something
  mkst "$M/checkpoints/good.safetensors" model.diffusion_model.x
  fake_invoke_api
  run "$GS" models sync --notify
  [ "$status" -eq 1 ]
  [[ $output == *"Registered 1 new model(s)"* ]]
  [[ $output == *"failed: $M/checkpoints/mystery.safetensors: InvokeAI can't tell what this file is"* ]]
  notified "1 could not be registered"

  # Invoke now lists it, as type "unknown": still reported, but without another notification.
  printf '[{"key": "k1", "name": "good", "type": "main", "path": "%s"}, {"key": "k2", "name": "mystery", "type": "unknown", "path": "%s"}]\n' \
    "$M/checkpoints/good.safetensors" "$M/checkpoints/mystery.safetensors" > "$FAKE_API_STATE/models.json"
  : > "$STUB_DIR/notify.log"
  run "$GS" models sync --notify
  [ "$status" -eq 1 ]
  [[ $output == *"Registered 0 new model(s) in place; 1 already known"* ]]
  [[ $output == *"failed: $M/checkpoints/mystery.safetensors"* ]]
  [ ! -s "$STUB_DIR/notify.log" ]
}

@test "--json gives a machine-readable summary" {
  mkst "$M/loras/a.safetensors" lora_unet_x.lora_down.weight
  fake_invoke_api
  run "$GS" models sync --json
  [ "$status" -eq 0 ]
  python3 -c "import json,sys; d=json.loads(sys.argv[1]); assert len(d['registered'])==1 and d['failed']==[] and d['missing']==[] and d['by_type']=={'main': 1}" "$output"
}

@test "--notify sends a desktop notification only when something changed" {
  fake_invoke_api
  run "$GS" models sync --notify
  [ "$status" -eq 0 ]
  [ ! -s "$STUB_DIR/notify.log" ]
  mkst "$M/loras/new.safetensors" lora_unet_x.lora_down.weight
  run "$GS" models sync --notify
  notified "InvokeAI models"
  notified "1 new model"
}

@test "refuses when InvokeAI isn't running" {
  run "$GS" models sync
  [ "$status" -eq 1 ]
  [[ $output == *"InvokeAI isn't running"* ]]
}

@test "stopping InvokeAI during a sync ends it quietly, without a failure notification" {
  mkst "$M/loras/slow.safetensors" lora_unet_x.lora_down.weight
  fake_invoke_api
  # The API accepts the install, then disappears before the job can be polled.
  cat > "$STUB_DIR/killer.py" <<PY
import io, os, signal, sys, time, runpy
sys.argv = [sys.argv[1]] + sys.argv[2:]
orig = __import__("urllib.request").request.urlopen
def urlopen(req, *a, **k):
    r = orig(req, *a, **k)
    if getattr(req, "method", "") == "POST":
        body = io.BytesIO(r.read())   # the whole answer first, or the kill can cut it short
        os.kill(int(os.environ["FAKE_API_PID"]), signal.SIGKILL)
        return body
    return r
__import__("urllib.request").request.urlopen = urlopen
runpy.run_path(sys.argv[0], run_name="__main__")
PY
  export FAKE_API_PID
  printf '#!/usr/bin/env bash\nexec python3 "%s" "$@"\n' "$STUB_DIR/killer.py" > "$STUB_DIR/py"; chmod +x "$STUB_DIR/py"
  export GOLEM_STUDIO_HELPER_PYTHON=$STUB_DIR/py
  run timeout 60 "$GS" models sync --notify
  [ "$status" -eq 2 ]
  [[ $output == *"stopped during the sync"* ]]
  [ ! -s "$STUB_DIR/notify.log" ]
}
