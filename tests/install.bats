#!/usr/bin/env bats
# install.sh / uninstall.sh against a fake $HOME, with fake uv and download fixtures.

load helper

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0
  REL1=$BATS_TEST_TMPDIR/rel1; make_release "$REL1" 1.0.0
  H=$HOME/golem-studio
}

@test "fresh install: layout, config, unit, launcher, command" {
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -eq 0 ]
  [ -f "$H/.golem-studio-install" ]
  [[ $(readlink "$H/current") == releases/invokeai-1.0.0-* ]]
  [ -f "$H/current/.complete" ]
  grep -q '^ENGINE=invokeai' "$H/current/.release"
  grep -q '^VERSION=1.0.0' "$H/current/.release"
  grep -q '^SOURCE=installer' "$H/current/.release"
  [ -x "$H/bin/uv" ]
  [ -f "$H/lib/models_sync.py" ] && [ -f "$H/lib/models.sh" ]
  [ -x "$H/lib/invoke-lock.sh" ]
  [ -f "$H/README.md" ] && [ -f "$H/SETUP.md" ]
  grep -q "PolyForm Shield" "$H/LICENSE"
  for g in STUDIO FIRST-IMAGE MODELS TROUBLESHOOTING COMMANDS; do [ -f "$H/docs/$g.md" ]; done
  [ -f "$H/config/golem-studio.conf" ]
  grep -q '^PORT=8188' "$H/config/golem-studio.conf"
  grep -q '^schema_version:' "$HOME/golem-studio-user/invokeai/invokeai.yaml"
  grep -q '^hashing_algorithm: blake3_multi' "$HOME/golem-studio-user/invokeai/invokeai.yaml"
  [ -d "$HOME/golem-studio-models/checkpoints" ]
  [ -d "$HOME/golem-studio-models/loras" ]
  [ -d "$HOME/golem-studio-models/invoke" ]
  [ -d "$HOME/Pictures/golem-studio" ]
  [ "$(readlink "$HOME/.local/bin/golem-studio")" = "$H/bin/golem-studio" ]
  grep -q "^Exec=$H/bin/golem-studio app$" "$HOME/.local/share/applications/golem-studio.desktop"
  grep -q "^Name=Golem Studio$" "$HOME/.local/share/applications/golem-studio.desktop"
  icon=$(sed -n 's/^Icon=//p' "$HOME/.local/share/applications/golem-studio.desktop")
  [[ $icon == "$H"/share/golem-studio-????????.svg ]]
  cmp "$icon" "$H/share/golem-studio.svg"
}

@test "installs the Golem Studio app: its own venv from the hashed lock, its code, the icon font" {
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  called "uv python install --no-bin 3.12.14"
  called "uv venv --quiet --python 3.12.14 $H/admin/.venv"
  called "uv pip sync --require-hashes --python $H/admin/.venv.new/bin/python .*/lock/admin.txt"
  [ -f "$H/admin/app/golem_studio_admin/main.py" ]
  [ -f "$H/admin/app/qml/Main.qml" ]
  [ -f "$H/admin/fonts/Phosphor.ttf" ] && [ -f "$H/admin/fonts/Phosphor-Fill.ttf" ] && [ -f "$H/admin/fonts/Phosphor-LICENSE" ]
  called "curl .*registry.npmjs.org/@phosphor-icons/web/-/web-9.9.9.tgz"
}

@test "an upgrade keeps the app's venv when its lock is unchanged, and replaces its code" {
  "$REL1/install.sh"
  echo stale > "$H/admin/app/golem_studio_admin/stale.py"
  : > "$STUB_DIR/calls.log"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  ! called "uv venv --quiet --python 3.12.14 $H/admin/.venv"
  [ ! -e "$H/admin/app/golem_studio_admin/stale.py" ]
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
  [[ $output == *"closed the Golem Studio app for the upgrade"* ]]
  sleep 0.5
  called "python -m golem_studio_admin --hidden"
}

@test "a pid file that isn't the app's is never signalled" {
  "$REL1/install.sh"
  sleep 60 & local other=$!
  printf '%s\nshown\n' "$other" > "$XDG_RUNTIME_DIR/golem-studio-admin.pid"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  kill -0 "$other"
  kill "$other"
}


@test "downloads uv (checksum) and installs InvokeAI from the lock, with PyTorch from its cu128 index" {
  "$REL1/install.sh"
  called "curl .*https://github.com/astral-sh/uv/releases/download/9.9.9/uv-x86_64-unknown-linux-gnu.tar.gz"
  called "uv python install --no-bin 3.12.14"
  called "uv pip sync --require-hashes --index https://pypi.org/simple --default-index https://download.pytorch.org/whl/cu128 .*lock/invokeai-1.0.0.txt"
  ! called "juicetheforce"
}

@test "unit: runs InvokeAI with our page and the right root, paths and port; never enableable" {
  "$REL1/install.sh"
  local unit=$HOME/.config/systemd/user/golem-studio.service
  ! grep -q '@' "$unit"
  ! grep -q '^\[Install\]' "$unit"
  grep -qF "ExecStart=/usr/bin/env INVOKEAI_PORT=\${PORT} $H/current/.venv/bin/python $H/lib/studio_server.py --root $HOME/golem-studio-user/invokeai" "$unit"
  grep -q "INVOKEAI_HOST=0.0.0.0" "$unit"
  grep -q "^Environment=INVOKEAI_MULTIUSER=false$" "$unit"
  grep -q "INVOKEAI_OUTPUTS_DIR=$HOME/Pictures/golem-studio" "$unit"
  grep -q "INVOKEAI_MODELS_DIR=$HOME/golem-studio-models/invoke" "$unit"
  grep -qx "Environment=GOLEM_STUDIO_HOME=$H GOLEM_STUDIO_USER=$HOME/golem-studio-user GOLEM_STUDIO_MODELS=$HOME/golem-studio-models" "$unit"
  grep -q "TORCHINDUCTOR_CACHE_DIR=$H/cache/torchinductor" "$unit"
  grep -q "^KillMode=control-group" "$unit"
  ! called "systemctl --user enable"
  ! called "sudo"
}

@test "smoke test uses a throwaway root, outputs, models and an in-memory database" {
  "$REL1/install.sh"
  local run; run=$(grep "systemd-run" "$STUB_DIR/calls.log")
  [[ $run == *"--unit=golem-studio-smoke.service"* ]]
  [[ $run == *"INVOKEAI_USE_MEMORY_DB=true"* ]]
  [[ $run == *"INVOKEAI_HOST=127.0.0.1 INVOKEAI_PORT=18188"* ]]
  [[ $run != *"golem-studio-user"* ]]
  [[ $run != *"Pictures"* ]]
  [[ $run != *"golem-studio-models"* ]]
}

@test "re-run is idempotent: nothing rebuilt, config edits kept" {
  "$REL1/install.sh"
  echo "PORT=9999" >> "$H/config/golem-studio.conf"
  echo "# mine" >> "$HOME/golem-studio-user/invokeai/invokeai.yaml"
  touch -d 2020-01-01 "$HOME/.local/share/applications"     # what KDE looks at to reread its launcher
  : > "$STUB_DIR/calls.log"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"already the current release"* ]]
  ! called "uv venv"
  ! called "systemd-run"
  [ "$HOME/.local/share/applications" -nt "$H/config/golem-studio.conf" ]
  [ "$(ls -A "$HOME/.local/share/applications")" = golem-studio.desktop ]
  grep -q "PORT=9999" "$H/config/golem-studio.conf"
  grep -q "# mine" "$HOME/golem-studio-user/invokeai/invokeai.yaml"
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
  mkdir -p "$HOME/golem-studio-user/invokeai/databases"; echo db-v1 > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/invokeai-2.0.0-* ]]
  [ "$(readlink "$H/previous")" = "$old" ]
  [ "$(cat "$H/backups/invokeai.db.$(basename "$old")")" = db-v1 ]
}

@test "newer installer while running: builds and tests first, then stops, switches, starts again" {
  "$REL1/install.sh"
  unit_on
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0
  : > "$STUB_DIR/calls.log"
  echo 1 > "$STUB_DIR/up_after"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Stopping the running service for the upgrade"* ]]
  [ "$(grep -n 'systemctl --user stop golem-studio.service' "$STUB_DIR/calls.log" | head -1 | cut -d: -f1)" -gt \
    "$(grep -n 'uv pip sync' "$STUB_DIR/calls.log" | tail -1 | cut -d: -f1)" ]
  is_on
}

@test "an upgrade that fails its test changes nothing: InvokeAI and the app keep running" {
  "$REL1/install.sh"
  unit_on
  fake_app shown
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0 0.0.2
  echo "START_TIMEOUT=2" >> "$H/config/golem-studio.conf"
  touch "$STUB_DIR/smoke_fails"
  : > "$STUB_DIR/calls.log"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 1 ]
  is_on
  ! called "systemctl --user stop golem-studio.service"
  kill -0 "$FAKE_APP_PID"
  kill "$FAKE_APP_PID"
  [ "$(cat "$H/VERSION")" = 0.0.1 ]
}

@test "the new InvokeAI is tested with the installer's own page and server" {
  "$REL1/install.sh"
  called "systemd-run .*$REL1/lib/studio_server.py --root"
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
  echo "START_TIMEOUT=2" >> "$H/config/golem-studio.conf"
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

@test "golem-studio rollback after an upgrade switches back and restores the database" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  mkdir -p "$HOME/golem-studio-user/invokeai/databases"; echo db-v1 > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  make_release "$BATS_TEST_TMPDIR/rel2" 2.0.0; "$BATS_TEST_TMPDIR/rel2/install.sh"
  echo db-v2-migrated > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  run "$H/bin/golem-studio" rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$H/current")" = "$old" ]
  [ "$(cat "$HOME/golem-studio-user/invokeai/databases/invokeai.db")" = db-v1 ]
}

@test "an installer never downgrades an InvokeAI that golem-studio update installed" {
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

@test "install accepts driver 595.99" {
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

# --- uninstall -------------------------------------------------------------------------------

@test "uninstall keeps models, images and Invoke's settings and database by default" {
  "$REL1/install.sh"
  touch "$HOME/golem-studio-models/checkpoints/model.safetensors" "$HOME/Pictures/golem-studio/img.png"
  mkdir -p "$HOME/golem-studio-user/invokeai/databases"; echo db > "$HOME/golem-studio-user/invokeai/databases/invokeai.db"
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ ! -e "$HOME/.config/systemd/user/golem-studio.service" ]
  [ ! -e "$HOME/.local/share/applications/golem-studio.desktop" ]
  [ ! -e "$HOME/.local/bin/golem-studio" ]
  [ -f "$HOME/golem-studio-models/checkpoints/model.safetensors" ]
  [ -f "$HOME/Pictures/golem-studio/img.png" ]
  [ -f "$HOME/golem-studio-user/invokeai/databases/invokeai.db" ]
  [ -f "$HOME/golem-studio-user/invokeai/invokeai.yaml" ]
}

@test "uninstall closes a running app, and removes it with ~/golem-studio" {
  "$REL1/install.sh"
  fake_app shown
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  ! kill -0 "$FAKE_APP_PID" 2>/dev/null
  [ ! -e "$H/admin" ]
  [ ! -e "$HOME/.local/share/applications/golem-studio.desktop" ]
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
  [ -d "$HOME/golem-studio-models" ]
}

@test "uninstall --purge-images deletes images only after the typed confirmation" {
  "$REL1/install.sh"
  touch "$HOME/Pictures/golem-studio/img.png"
  run "$REPO/tests/with-tty" "nope" "$H/uninstall.sh" --purge-images
  [[ $output == *'Type "delete images" to confirm'* ]]
  [[ $output == *"not confirmed; keeping"* ]]
  [ -f "$HOME/Pictures/golem-studio/img.png" ]
  "$REL1/install.sh"
  run "$REPO/tests/with-tty" "delete images" "$H/uninstall.sh" --purge-images
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/Pictures/golem-studio" ]
  [ -d "$HOME/golem-studio-models" ]
  [ -d "$HOME/golem-studio-user" ]
}

@test "uninstall --purge-user explains what goes and removes it, but not images or models" {
  "$REL1/install.sh"
  touch "$HOME/golem-studio-models/checkpoints/model.safetensors" "$HOME/Pictures/golem-studio/img.png"
  run "$REPO/tests/with-tty" "delete settings" "$H/uninstall.sh" --purge-user
  [ "$status" -eq 0 ]
  [[ $output == *"InvokeAI's settings and database"*"your workflows"* ]]
  [ ! -e "$HOME/golem-studio-user" ]
  [ -f "$HOME/Pictures/golem-studio/img.png" ]
  [ -f "$HOME/golem-studio-models/checkpoints/model.safetensors" ]
}

@test "uninstall leaves a folder without the install marker alone" {
  mkdir -p "$H"; touch "$H/precious"
  run "$REL1/uninstall.sh"
  [ "$status" -eq 0 ]
  [ -f "$H/precious" ]
}

@test "golem-studio uninstall runs the installed uninstaller" {
  "$REL1/install.sh"
  run "$H/bin/golem-studio" uninstall
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ -d "$HOME/golem-studio-models" ]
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
  touch "$HOME/Pictures/golem-studio/img.png"
  run "$H/uninstall.sh" --purge-images --confirm "delete images" </dev/null
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/Pictures/golem-studio" ]
  [ -d "$HOME/golem-studio-models" ]
}

@test "uninstall --confirm with the wrong phrase removes nothing at all" {
  "$REL1/install.sh"
  run "$H/uninstall.sh" --purge-models --confirm "delete images" </dev/null
  [ "$status" -eq 1 ]
  [[ $output == *'must be exactly "delete models"'* ]]
  [ -d "$H" ]
  [ -d "$HOME/golem-studio-models" ]
}

@test "golem-studio uninstall --events: JSON lines through the end, after ~/golem-studio is gone" {
  "$REL1/install.sh"
  run "$H/bin/golem-studio" uninstall --events
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]' <<<"$output"
  [[ $(tail -1 <<<"$output") == '{"event":"done","exit":0,"message":""}' ]]
}

@test "verify --json on an install: the app loads (its self-check), and the tray host is found" {
  "$REL1/install.sh"
  run "$H/bin/golem-studio" verify --json
  [ "$status" -eq 0 ]
  [ "$(python3 -c 'import json,sys; d=json.load(sys.stdin); print([(c["status"], c["label"]) for c in d["checks"] if c["id"] in ("app", "tray")])' <<<"$output")" \
    = "[('ok', 'The Golem Studio app loads'), ('ok', \"Plasma's tray is available\")]" ]
}
