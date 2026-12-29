#!/usr/bin/env bats
# install.sh / uninstall.sh against a fake $HOME, with fake uv and download fixtures.

load helper

setup() {
  common_setup
  export LOCAL_IG_MIN_FREE_GB=0
  REL1=$BATS_TEST_TMPDIR/rel1; make_release "$REL1" 1.0.0
  H=$HOME/local-ig
}

@test "fresh install: layout, config, unit, launcher, command" {
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -eq 0 ]
  [ -f "$H/.local-ig-install" ]
  [[ $(readlink "$H/current") == releases/invokeai-1.0.0-* ]]
  [ -f "$H/current/.complete" ]
  grep -q '^ENGINE=invokeai' "$H/current/.release"
  grep -q '^VERSION=1.0.0' "$H/current/.release"
  grep -q '^SOURCE=installer' "$H/current/.release"
  [ -x "$H/bin/uv" ]
  [ -f "$H/lib/models_sync.py" ] && [ -f "$H/lib/models.sh" ]
  [ -x "$H/lib/invoke-lock.sh" ]
  [ -f "$H/README.md" ] && [ -f "$H/SETUP.md" ]
  for g in FIRST-IMAGE MODELS TROUBLESHOOTING COMMANDS; do [ -f "$H/docs/$g.md" ]; done
  [ -f "$H/config/local-ig.conf" ]
  grep -q '^PORT=8188' "$H/config/local-ig.conf"
  grep -q '^schema_version:' "$HOME/local-ig-user/invokeai/invokeai.yaml"
  grep -q '^hashing_algorithm: blake3_multi' "$HOME/local-ig-user/invokeai/invokeai.yaml"
  [ -d "$HOME/local-ig-models/checkpoints" ]
  [ -d "$HOME/local-ig-models/loras" ]
  [ -d "$HOME/local-ig-models/invoke" ]
  [ -d "$HOME/Pictures/local-ig" ]
  [ "$(readlink "$HOME/.local/bin/local-ig")" = "$H/bin/local-ig" ]
  grep -q "^Exec=$H/bin/local-ig app$" "$HOME/.local/share/applications/local-ig.desktop"
  grep -q "^Name=Local IG$" "$HOME/.local/share/applications/local-ig.desktop"
}

@test "installs the Local IG app: its own venv from the hashed lock, its code, the icon font" {
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  called "uv python install --no-bin 3.12.14"
  called "uv venv --quiet --python 3.12.14 $H/admin/.venv"
  called "uv pip sync --require-hashes --python $H/admin/.venv/bin/python .*/lock/admin.txt"
  [ -f "$H/admin/app/local_ig_admin/main.py" ]
  [ -f "$H/admin/app/qml/Main.qml" ]
  [ -f "$H/admin/fonts/Phosphor.ttf" ] && [ -f "$H/admin/fonts/Phosphor-Fill.ttf" ] && [ -f "$H/admin/fonts/Phosphor-LICENSE" ]
  called "curl .*registry.npmjs.org/@phosphor-icons/web/-/web-9.9.9.tgz"
}

@test "an upgrade keeps the app's venv when its lock is unchanged, and replaces its code" {
  "$REL1/install.sh"
  echo stale > "$H/admin/app/local_ig_admin/stale.py"
  : > "$STUB_DIR/calls.log"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  ! called "uv venv --quiet --python 3.12.14 $H/admin/.venv"
  [ ! -e "$H/admin/app/local_ig_admin/stale.py" ]
  ! called "curl .*web-9.9.9.tgz"
}

@test "an upgrade closes a running app (SIGTERM) and opens it again the way it was" {
  "$REL1/install.sh"
  fake_app hidden
  unit_on
  echo 1 > "$STUB_DIR/up_after"
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -eq 0 ]
  ! kill -0 "$FAKE_APP_PID" 2>/dev/null
  [[ $output == *"closed the Local IG app for the upgrade"* ]]
  sleep 0.5
  called "python -m local_ig_admin --hidden"
}

@test "a pid file that isn't the app's is never signalled" {
  "$REL1/install.sh"
  sleep 60 & local other=$!
  printf '%s\nshown\n' "$other" > "$XDG_RUNTIME_DIR/local-ig-admin.pid"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  kill -0 "$other"
  kill "$other"
}

@test "upgrading from 0.2 replaces the toggle launcher with the app's" {
  mkdir -p "$HOME/.local/share/applications"
  printf '[Desktop Entry]\nName=local-ig\nExec=%s/bin/local-ig toggle --open\n' "$H" > "$HOME/.local/share/applications/local-ig.desktop"
  "$REL1/install.sh"
  ! grep -q toggle "$HOME/.local/share/applications/local-ig.desktop"
  grep -q "^Exec=$H/bin/local-ig app$" "$HOME/.local/share/applications/local-ig.desktop"
}

@test "downloads uv (checksum) and installs InvokeAI from the lock with the cu128 backend" {
  "$REL1/install.sh"
  called "curl .*https://github.com/astral-sh/uv/releases/download/9.9.9/uv-x86_64-unknown-linux-gnu.tar.gz"
  called "uv python install --no-bin 3.12.14"
  called "uv pip sync --require-hashes --torch-backend cu128 .*lock/invokeai-1.0.0.txt"
  ! called "juicetheforce"
}

@test "unit: runs invokeai-web with the right root, paths and port; never enableable" {
  "$REL1/install.sh"
  local unit=$HOME/.config/systemd/user/local-ig.service
  ! grep -q '@' "$unit"
  ! grep -q '^\[Install\]' "$unit"
  grep -qF "ExecStart=/usr/bin/env INVOKEAI_PORT=\${PORT} $H/current/.venv/bin/invokeai-web --root $HOME/local-ig-user/invokeai" "$unit"
  grep -q "INVOKEAI_HOST=0.0.0.0" "$unit"
  grep -q "^Environment=INVOKEAI_MULTIUSER=false$" "$unit"
  grep -q "INVOKEAI_OUTPUTS_DIR=$HOME/Pictures/local-ig" "$unit"
  grep -q "INVOKEAI_MODELS_DIR=$HOME/local-ig-models/invoke" "$unit"
  grep -q "TORCHINDUCTOR_CACHE_DIR=$H/cache/torchinductor" "$unit"
  grep -q "^KillMode=control-group" "$unit"
  ! called "systemctl --user enable"
  ! called "sudo"
}

@test "smoke test uses a throwaway root, outputs, models and an in-memory database" {
  "$REL1/install.sh"
  local run; run=$(grep "systemd-run" "$STUB_DIR/calls.log")
  [[ $run == *"--unit=local-ig-smoke.service"* ]]
  [[ $run == *"INVOKEAI_USE_MEMORY_DB=true"* ]]
  [[ $run == *"INVOKEAI_HOST=127.0.0.1 INVOKEAI_PORT=18188"* ]]
  [[ $run != *"local-ig-user"* ]]
  [[ $run != *"Pictures"* ]]
  [[ $run != *"local-ig-models"* ]]
}

@test "re-run is idempotent: nothing rebuilt, config edits kept" {
  "$REL1/install.sh"
  echo "PORT=9999" >> "$H/config/local-ig.conf"
  echo "# mine" >> "$HOME/local-ig-user/invokeai/invokeai.yaml"
  : > "$STUB_DIR/calls.log"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"already the current release"* ]]
  ! called "uv venv"
  ! called "systemd-run"
  grep -q "PORT=9999" "$H/config/local-ig.conf"
  grep -q "# mine" "$HOME/local-ig-user/invokeai/invokeai.yaml"
}

@test "interrupted build is redone on re-run" {
  "$REL1/install.sh"
  rm "$H/current/.complete"
  rm "$H/current"          # as if the first run died before switching
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [ -f "$H/current/.complete" ]
}

@test "newer installer: new release built beside the old one; previous kept; database backed up" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  mkdir -p "$HOME/local-ig-user/invokeai/databases"; echo db-v1 > "$HOME/local-ig-user/invokeai/databases/invokeai.db"
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/invokeai-2.0.0-* ]]
  [ "$(readlink "$H/previous")" = "$old" ]
  [ "$(cat "$H/backups/invokeai.db.$(basename "$old")")" = db-v1 ]
}

@test "newer installer while running: stops first, switches, starts again" {
  "$REL1/install.sh"
  unit_on
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  : > "$STUB_DIR/calls.log"
  echo 1 > "$STUB_DIR/up_after"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Stopping the running service for the upgrade"* ]]
  [ "$(grep -n 'systemctl --user stop local-ig.service' "$STUB_DIR/calls.log" | head -1 | cut -d: -f1)" -lt \
    "$(grep -n 'uv venv' "$STUB_DIR/calls.log" | head -1 | cut -d: -f1)" ]
  is_on
}

@test "a failed smoke test leaves the current release untouched" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  touch "$STUB_DIR/torch_fails"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"nothing was switched"* ]]
  [ "$(readlink "$H/current")" = "$old" ]
  ! ls -d "$H"/releases/invokeai-2.0.0-* 2>/dev/null
}

@test "InvokeAI not answering in the smoke test leaves current untouched" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  echo "START_TIMEOUT=2" >> "$H/config/local-ig.conf"
  touch "$STUB_DIR/smoke_fails"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 1 ]
  [ "$(readlink "$H/current")" = "$old" ]
}

@test "a third release prunes the oldest" {
  "$REL1/install.sh"
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0; "$BATS_TEST_TMPDIR/rel2/install.sh"
  make_release "$BATS_TEST_TMPDIR/rel3" 3.0.0; "$BATS_TEST_TMPDIR/rel3/install.sh"
  [ "$(ls "$H/releases" | wc -l)" -eq 2 ]
  ! ls -d "$H"/releases/invokeai-1.0.0-* 2>/dev/null
}

@test "local-ig rollback after an upgrade switches back and restores the database" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  mkdir -p "$HOME/local-ig-user/invokeai/databases"; echo db-v1 > "$HOME/local-ig-user/invokeai/databases/invokeai.db"
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0; "$BATS_TEST_TMPDIR/rel2/install.sh"
  echo db-v2-migrated > "$HOME/local-ig-user/invokeai/databases/invokeai.db"
  run "$H/bin/local-ig" rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$H/current")" = "$old" ]
  [ "$(cat "$HOME/local-ig-user/invokeai/databases/invokeai.db")" = db-v1 ]
}

@test "an installer never downgrades an InvokeAI that local-ig update installed" {
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  "$BATS_TEST_TMPDIR/rel2/install.sh"
  sed -i 's/^SOURCE=.*/SOURCE=update/' "$H/current/.release"
  local cur; cur=$(readlink "$H/current")
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Keeping InvokeAI 2.0.0"* ]]
  [ "$(readlink "$H/current")" = "$cur" ]
}

@test "install refuses an NVIDIA driver older than the release needs" {
  echo 565.77 > "$STUB_DIR/driver"
  run "$REL1/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"too old"* ]]
  [ ! -e "$H" ]
}

@test "install accepts the rig's driver 595.99" {
  echo 595.99 > "$STUB_DIR/driver"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"NVIDIA driver 595.99 ok"* ]]
}

@test "install refuses a uv download with the wrong checksum" {
  echo tampered >> "$STUB_DIR/downloads/uv-x86_64-unknown-linux-gnu.tar.gz"
  run "$REL1/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"checksum mismatch"* ]]
  [ ! -e "$H/current" ]
}

# --- migration from 0.1.x (ComfyUI) ------------------------------------------------------------

@test "migration: ComfyUI engine removed, InvokeAI current, no rollback to ComfyUI" {
  comfy_install
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"Upgrading local-ig 0.1.2 → 0.0.1"* ]]
  [[ $output == *"Migrating from ComfyUI"* ]]
  [[ $(readlink "$H/current") == releases/invokeai-1.0.0-* ]]
  [ ! -e "$H/previous" ] && [ ! -L "$H/previous" ]
  ! ls -d "$H"/releases/v0.* 2>/dev/null
  [ ! -e "$H/config/extra_model_paths.yaml" ]
  [ ! -e "$H/input" ] && [ ! -e "$H/temp" ]
  ! ls "$H"/backups/comfyui.db.* 2>/dev/null
  called "uv python uninstall 3.13"
}

@test "migration: ComfyUI's settings, workflows and database move to comfyui-legacy/" {
  comfy_install
  "$REL1/install.sh"
  [ -f "$HOME/local-ig-user/comfyui-legacy/comfyui.db" ]
  [ -f "$HOME/local-ig-user/comfyui-legacy/default/workflows/wallpaper.json" ]
  [ ! -e "$HOME/local-ig-user/comfyui.db" ]
  [ -f "$HOME/local-ig-user/invokeai/invokeai.yaml" ]
}

@test "migration: models, images and config are kept" {
  comfy_install
  "$REL1/install.sh"
  [ "$(cat "$HOME/local-ig-models/checkpoints/noob.safetensors")" = model ]
  [ "$(cat "$HOME/Pictures/local-ig/ComfyUI_00001_.png")" = png ]
  grep -q '^PORT=8188' "$H/config/local-ig.conf"
  grep -q '^GPU_MAX_VRAM_MB=8192' "$H/config/local-ig.conf"
}

@test "migration: a running ComfyUI is stopped first and InvokeAI started afterwards" {
  comfy_install
  unit_on
  echo 1 > "$STUB_DIR/up_after"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Stopping the running service for the upgrade"* ]]
  [[ $output == *"Starting InvokeAI again"* ]]
  is_on
}

@test "migration: re-running the installer afterwards changes nothing and keeps the legacy data" {
  comfy_install
  "$REL1/install.sh"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"already the current release"* ]]
  [[ $output != *"Migrating"* ]]
  [ -f "$HOME/local-ig-user/comfyui-legacy/comfyui.db" ]
}

# --- uninstall -------------------------------------------------------------------------------

@test "uninstall keeps models, images and Invoke's settings and database by default" {
  "$REL1/install.sh"
  touch "$HOME/local-ig-models/checkpoints/model.safetensors" "$HOME/Pictures/local-ig/img.png"
  mkdir -p "$HOME/local-ig-user/invokeai/databases"; echo db > "$HOME/local-ig-user/invokeai/databases/invokeai.db"
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ ! -e "$HOME/.config/systemd/user/local-ig.service" ]
  [ ! -e "$HOME/.local/share/applications/local-ig.desktop" ]
  [ ! -e "$HOME/.local/bin/local-ig" ]
  [ -f "$HOME/local-ig-models/checkpoints/model.safetensors" ]
  [ -f "$HOME/Pictures/local-ig/img.png" ]
  [ -f "$HOME/local-ig-user/invokeai/databases/invokeai.db" ]
  [ -f "$HOME/local-ig-user/invokeai/invokeai.yaml" ]
}

@test "uninstall closes a running app, and removes it with ~/local-ig" {
  "$REL1/install.sh"
  fake_app shown
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  ! kill -0 "$FAKE_APP_PID" 2>/dev/null
  [ ! -e "$H/admin" ]
  [ ! -e "$HOME/.local/share/applications/local-ig.desktop" ]
}

@test "uninstall stops a running service first" {
  "$REL1/install.sh"
  unit_on
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  ! is_on
}

@test "uninstall refuses to purge without a terminal to confirm on" {
  "$REL1/install.sh"
  run "$H/uninstall.sh" --purge-models </dev/null
  [ "$status" -eq 1 ]
  [ -d "$H" ]
  [ -d "$HOME/local-ig-models" ]
}

@test "uninstall --purge-images deletes images only after the typed confirmation" {
  "$REL1/install.sh"
  touch "$HOME/Pictures/local-ig/img.png"
  run "$REPO/tests/with-tty" "nope" "$H/uninstall.sh" --purge-images
  [[ $output == *'Type "delete images" to confirm'* ]]
  [[ $output == *"not confirmed; keeping"* ]]
  [ -f "$HOME/Pictures/local-ig/img.png" ]
  "$REL1/install.sh"
  run "$REPO/tests/with-tty" "delete images" "$H/uninstall.sh" --purge-images
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/Pictures/local-ig" ]
  [ -d "$HOME/local-ig-models" ]
  [ -d "$HOME/local-ig-user" ]
}

@test "uninstall --purge-user explains what goes (incl. ComfyUI leftovers) and removes it" {
  comfy_install
  "$REL1/install.sh"
  run "$REPO/tests/with-tty" "delete settings" "$H/uninstall.sh" --purge-user
  [ "$status" -eq 0 ]
  [[ $output == *"InvokeAI's settings and database"*"old ComfyUI data"* ]]
  [ ! -e "$HOME/local-ig-user" ]
  [ -f "$HOME/Pictures/local-ig/ComfyUI_00001_.png" ]
  [ -f "$HOME/local-ig-models/checkpoints/noob.safetensors" ]
}

@test "uninstall leaves a folder without the install marker alone" {
  mkdir -p "$H"; touch "$H/precious"
  run "$REL1/uninstall.sh"
  [ "$status" -eq 0 ]
  [ -f "$H/precious" ]
}

@test "local-ig uninstall runs the installed uninstaller" {
  "$REL1/install.sh"
  run "$H/bin/local-ig" uninstall
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ -d "$HOME/local-ig-models" ]
}

# --- uninstall from the app ------------------------------------------------------------------

@test "uninstall --plan --json lists what goes and what stays, with sizes and each purge's phrase" {
  "$REL1/install.sh"
  run "$H/uninstall.sh" --plan --json
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["remove"][0]["path"], [(k["purge"], k["phrase"]) for k in d["keep"]])' <<<"$output")" \
    = "$H [('--purge-models', 'delete models'), ('--purge-images', 'delete images'), ('--purge-user', 'delete settings')]" ]
  [ -d "$H" ]
}

@test "uninstall --purge-images --confirm with the exact phrase works without a terminal" {
  "$REL1/install.sh"
  touch "$HOME/Pictures/local-ig/img.png"
  run "$H/uninstall.sh" --purge-images --confirm "delete images" </dev/null
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/Pictures/local-ig" ]
  [ -d "$HOME/local-ig-models" ]
}

@test "uninstall --confirm with the wrong phrase removes nothing at all" {
  "$REL1/install.sh"
  run "$H/uninstall.sh" --purge-models --confirm "delete images" </dev/null
  [ "$status" -eq 1 ]
  [[ $output == *'must be exactly "delete models"'* ]]
  [ -d "$H" ]
  [ -d "$HOME/local-ig-models" ]
}

@test "local-ig uninstall --events: JSON lines through the end, after ~/local-ig is gone" {
  "$REL1/install.sh"
  run "$H/bin/local-ig" uninstall --events
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]' <<<"$output"
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":0,"message":""}' ]]
}

@test "verify --json on an install: the app loads (its self-check), and the tray host is found" {
  "$REL1/install.sh"
  run "$H/bin/local-ig" verify --json
  [ "$status" -eq 0 ]
  [ "$(python3 -c 'import json,sys; d=json.load(sys.stdin); print([(c["status"], c["label"]) for c in d["checks"] if c["id"] in ("app", "tray")])' <<<"$output")" \
    = "[('ok', 'The Local IG app loads'), ('ok', \"Plasma's tray is available\")]" ]
}
