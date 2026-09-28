#!/usr/bin/env bats
# install.sh / uninstall.sh against a fake $HOME, with fake uv and download fixtures.

load helper

setup() {
  common_setup
  export LOCAL_IG_MIN_FREE_GB=0
  REL1=$BATS_TEST_TMPDIR/rel1; make_release "$REL1" v1.0.0
  H=$HOME/local-ig
}

@test "fresh install: layout, config, unit, launcher, command" {
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -eq 0 ]
  [ -f "$H/.local-ig-install" ]
  [[ $(readlink "$H/current") == releases/v1.0.0-* ]]
  [ -f "$H/current/.complete" ]
  [ -f "$H/current/ComfyUI/main.py" ]
  [ -x "$H/bin/uv" ]
  [ -f "$H/config/local-ig.conf" ]
  grep -q "base_path: $HOME/local-ig-models" "$H/config/extra_model_paths.yaml"
  [ -d "$HOME/local-ig-models/checkpoints" ]
  [ -d "$HOME/local-ig-user" ]
  [ -d "$HOME/Pictures/local-ig" ]
  [ "$(readlink "$HOME/.local/bin/local-ig")" = "$H/bin/local-ig" ]
  grep -q "^Exec=$H/bin/local-ig toggle --open$" "$HOME/.local/share/applications/local-ig.desktop"
}

@test "downloads the pinned ComfyUI and uv; Python comes via uv" {
  "$REL1/install.sh"
  called "curl .*https://github.com/Comfy-Org/ComfyUI/archive/refs/tags/v1.0.0.tar.gz"
  called "curl .*https://github.com/astral-sh/uv/releases/download/9.9.9/uv-x86_64-unknown-linux-gnu.tar.gz"
  called "uv python install --no-bin 3.13.15"
  called "uv pip sync --require-hashes --torch-backend cu130 .*requirements-v1.0.0.txt"
  grep -q "^SOURCE=installer" "$H/current/.release"
}

@test "unit: absolute paths filled in, listens on the LAN, never enableable" {
  "$REL1/install.sh"
  local unit=$HOME/.config/systemd/user/local-ig.service
  ! grep -q '@' "$unit"
  ! grep -q '^\[Install\]' "$unit"
  grep -q -- "--listen 0.0.0.0" "$unit"
  grep -q "TORCHINDUCTOR_CACHE_DIR=$HOME/local-ig/cache/torchinductor" "$unit"
  grep -q -- "--user-directory $HOME/local-ig-user" "$unit"
  grep -q -- "--output-directory $HOME/Pictures/local-ig" "$unit"
  grep -q "^KillMode=control-group" "$unit"
  ! called "systemctl --user enable"
  ! called "sudo"
}

@test "smoke test uses throwaway dirs and an in-memory database" {
  "$REL1/install.sh"
  called "systemd-run --user .*--unit=local-ig-smoke.service"
  grep "systemd-run" "$STUB_DIR/calls.log" | grep -q -- "--database-url sqlite:///:memory:"
  ! grep "systemd-run" "$STUB_DIR/calls.log" | grep -q -- "local-ig-user"
  ! grep "systemd-run" "$STUB_DIR/calls.log" | grep -q -- "Pictures"
}

@test "re-run is idempotent: nothing rebuilt, config edits kept" {
  "$REL1/install.sh"
  echo "PORT=9999" >> "$H/config/local-ig.conf"
  echo "# mine" >> "$H/config/extra_model_paths.yaml"
  : > "$STUB_DIR/calls.log"
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"already the current release"* ]]
  ! called "uv venv"
  ! called "systemd-run"
  grep -q "PORT=9999" "$H/config/local-ig.conf"
  grep -q "# mine" "$H/config/extra_model_paths.yaml"
}

@test "interrupted build is redone on re-run" {
  "$REL1/install.sh"
  rm "$H/current/.complete"
  rm "$H/current"          # as if the first run died before switching
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [ -f "$H/current/.complete" ]
}

@test "update: new release built next to the old one; previous kept; db backed up" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  mkdir -p "$HOME/local-ig-user"; echo db-v1 > "$HOME/local-ig-user/comfyui.db"
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $(readlink "$H/current") == releases/v2.0.0-* ]]
  [ "$(readlink "$H/previous")" = "$old" ]
  [ "$(cat "$H/backups/comfyui.db.$(basename "$old")")" = db-v1 ]
}

@test "update while running: stops, switches, starts again" {
  "$REL1/install.sh"
  unit_on
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  echo 1 > "$STUB_DIR/up_after"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  called "systemctl --user stop local-ig.service"
  is_on
}

@test "update: failed smoke test leaves the current release untouched" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  touch "$STUB_DIR/torch_fails"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"nothing was switched"* ]]
  [ "$(readlink "$H/current")" = "$old" ]
  ! ls -d "$H"/releases/v2.0.0-* 2>/dev/null
}

@test "update: ComfyUI not answering in the smoke test leaves current untouched" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  echo "START_TIMEOUT=2" >> "$H/config/local-ig.conf"
  touch "$STUB_DIR/smoke_fails"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 1 ]
  [ "$(readlink "$H/current")" = "$old" ]
}

@test "a third release prunes the oldest" {
  "$REL1/install.sh"
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0; "$BATS_TEST_TMPDIR/rel2/install.sh"
  make_release "$BATS_TEST_TMPDIR/rel3" v3.0.0; "$BATS_TEST_TMPDIR/rel3/install.sh"
  [ "$(ls "$H/releases" | wc -l)" -eq 2 ]
  ! ls -d "$H"/releases/v1.0.0-* 2>/dev/null
}

@test "local-ig rollback after an update switches back" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0; "$BATS_TEST_TMPDIR/rel2/install.sh"
  run "$H/bin/local-ig" rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$H/current")" = "$old" ]
}

@test "install refuses an old NVIDIA driver" {
  echo 570.10 > "$STUB_DIR/driver"
  run "$REL1/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"too old"* ]]
  [ ! -e "$H" ]
}

@test "install refuses a download with the wrong checksum" {
  echo tampered >> "$STUB_DIR/downloads/v1.0.0.tar.gz"
  run "$REL1/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"checksum mismatch"* ]]
  [ ! -e "$H/current" ]
}

@test "uninstall keeps models, images and workflows by default" {
  "$REL1/install.sh"
  touch "$HOME/local-ig-models/checkpoints/model.safetensors" "$HOME/Pictures/local-ig/img.png"
  mkdir -p "$HOME/local-ig-user/default/workflows"; touch "$HOME/local-ig-user/default/workflows/w.json"
  run "$H/uninstall.sh"
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ ! -e "$HOME/.config/systemd/user/local-ig.service" ]
  [ ! -e "$HOME/.local/share/applications/local-ig.desktop" ]
  [ ! -e "$HOME/.local/bin/local-ig" ]
  [ -f "$HOME/local-ig-models/checkpoints/model.safetensors" ]
  [ -f "$HOME/Pictures/local-ig/img.png" ]
  [ -f "$HOME/local-ig-user/default/workflows/w.json" ]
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

@test "uninstall leaves a folder without the install marker alone" {
  mkdir -p "$H"; touch "$H/precious"
  run "$REL1/uninstall.sh"
  [ "$status" -eq 0 ]
  [ -f "$H/precious" ]
}

@test "upgrade in place: stops a running ComfyUI first, keeps config and data, starts it again" {
  "$REL1/install.sh"
  echo 'PORT=8190' >> "$H/config/local-ig.conf"
  mkdir -p "$HOME/local-ig-user/default/workflows"; echo w > "$HOME/local-ig-user/default/workflows/w.json"
  touch "$HOME/local-ig-models/loras/l.safetensors" "$HOME/Pictures/local-ig/i.png"
  touch "$STUB_DIR/active.local-ig.service" "$STUB_DIR/http_up.8190"
  make_release "$BATS_TEST_TMPDIR/rel2" v1.0.0 0.0.2
  : > "$STUB_DIR/calls.log"
  echo 1 > "$STUB_DIR/up_after"
  run "$BATS_TEST_TMPDIR/rel2/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Stopping ComfyUI for the upgrade"* ]]
  [[ $output == *"Upgrading local-ig 0.0.1 → 0.0.2"* ]]
  # stop happens before anything is rebuilt or rewritten
  [ "$(grep -n 'systemctl --user stop local-ig.service' "$STUB_DIR/calls.log" | head -1 | cut -d: -f1)" -lt \
    "$(grep -n 'systemctl --user daemon-reload' "$STUB_DIR/calls.log" | head -1 | cut -d: -f1)" ]
  [ "$(cat "$H/VERSION")" = 0.0.2 ]
  grep -q 'PORT=8190' "$H/config/local-ig.conf"
  [ -f "$HOME/local-ig-user/default/workflows/w.json" ]
  [ -f "$HOME/local-ig-models/loras/l.safetensors" ]
  [ -f "$HOME/Pictures/local-ig/i.png" ]
  is_on
}

@test "an installer never downgrades a ComfyUI that local-ig update installed" {
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  "$BATS_TEST_TMPDIR/rel2/install.sh"
  echo "SOURCE=update" >> "$H/current/.release"
  local cur; cur=$(readlink "$H/current")
  run "$REL1/install.sh"
  [ "$status" -eq 0 ]
  [[ $output == *"Keeping ComfyUI v2.0.0"* ]]
  [ "$(readlink "$H/current")" = "$cur" ]
}

@test "local-ig uninstall runs the installed uninstaller" {
  "$REL1/install.sh"
  run "$H/bin/local-ig" uninstall
  [ "$status" -eq 0 ]
  [ ! -e "$H" ]
  [ -d "$HOME/local-ig-models" ]
}
