#!/usr/bin/env bats
# install.sh / update.sh / uninstall.sh against a fake $HOME, with fake uv and ComfyUI downloads.

load helper

# make_release <dir> <comfy tag> — an extracted "release download" whose pins point at fixtures.
make_release() {
  local rel=$1 tag=$2 dl=$STUB_DIR/downloads f
  mkdir -p "$rel/lock" "$dl"
  for f in bin lib systemd desktop config install.sh update.sh uninstall.sh README.md SETUP.md; do
    cp -r "$REPO/$f" "$rel/"
  done
  # uv tarball
  mkdir -p "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu"
  cp "$REPO/tests/fake-uv" "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu/uv"
  tar -czf "$dl/uv.tar.gz" -C "$BATS_TEST_TMPDIR/uvpkg" uv-x86_64-unknown-linux-gnu
  # ComfyUI tarball
  mkdir -p "$BATS_TEST_TMPDIR/comfy-$tag/ComfyUI-$tag"
  echo "print('fake comfy')" > "$BATS_TEST_TMPDIR/comfy-$tag/ComfyUI-$tag/main.py"
  tar -czf "$dl/$tag.tar.gz" -C "$BATS_TEST_TMPDIR/comfy-$tag" "ComfyUI-$tag"
  echo "torch==0.0 --hash=sha256:$tag" > "$rel/lock/requirements-$tag.txt"
  cat > "$rel/versions.env" <<EOF
LOCAL_IG_VERSION=0.0.1
COMFY_TAG=$tag
COMFY_URL=https://example.invalid/$tag.tar.gz
COMFY_SHA256=$(sha256sum "$dl/$tag.tar.gz" | cut -d' ' -f1)
TORCH_VERSION=0.0
TORCH_BACKEND=cu130
MIN_DRIVER_MAJOR=580
PYTHON_VERSION=3.13.15
UV_VERSION=9.9.9
UV_URL=https://example.invalid/uv.tar.gz
UV_SHA256=$(sha256sum "$dl/uv.tar.gz" | cut -d' ' -f1)
EOF
}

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

@test "unit: absolute paths filled in, listens on the LAN, never enableable" {
  "$REL1/install.sh"
  local unit=$HOME/.config/systemd/user/local-ig.service
  ! grep -q '@' "$unit"
  ! grep -q '^\[Install\]' "$unit"
  grep -q -- "--listen 0.0.0.0" "$unit"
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
  run "$BATS_TEST_TMPDIR/rel2/update.sh"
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
  run "$BATS_TEST_TMPDIR/rel2/update.sh"
  [ "$status" -eq 0 ]
  called "systemctl --user stop local-ig.service"
  is_on
}

@test "update: failed smoke test leaves the current release untouched" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0
  touch "$STUB_DIR/torch_fails"
  run "$BATS_TEST_TMPDIR/rel2/update.sh"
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
  run "$BATS_TEST_TMPDIR/rel2/update.sh"
  [ "$status" -eq 1 ]
  [ "$(readlink "$H/current")" = "$old" ]
}

@test "a third release prunes the oldest" {
  "$REL1/install.sh"
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0; "$BATS_TEST_TMPDIR/rel2/update.sh"
  make_release "$BATS_TEST_TMPDIR/rel3" v3.0.0; "$BATS_TEST_TMPDIR/rel3/update.sh"
  [ "$(ls "$H/releases" | wc -l)" -eq 2 ]
  ! ls -d "$H"/releases/v1.0.0-* 2>/dev/null
}

@test "update.sh --rollback switches back" {
  "$REL1/install.sh"
  local old; old=$(readlink "$H/current")
  make_release "$BATS_TEST_TMPDIR/rel2" v2.0.0; "$BATS_TEST_TMPDIR/rel2/update.sh"
  run "$BATS_TEST_TMPDIR/rel2/update.sh" --rollback
  [ "$status" -eq 0 ]
  [ "$(readlink "$H/current")" = "$old" ]
}

@test "update.sh refuses without an existing install" {
  run "$REL1/update.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"not installed"* ]]
}

@test "install refuses an old NVIDIA driver" {
  echo 570.10 > "$STUB_DIR/driver"
  run "$REL1/install.sh"
  [ "$status" -eq 1 ]
  [[ $output == *"too old"* ]]
  [ ! -e "$H" ]
}

@test "install refuses a bad download checksum" {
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
