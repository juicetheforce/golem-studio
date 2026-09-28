#!/usr/bin/env bash
# Install local-ig, or update an existing install. Normally run by the release's self-extracting
# installer (local-ig-install-<version>.sh), which unpacks the release and this script to a temp dir.
# Safe to re-run: finished steps are skipped, and your config, models, images and workflows are never touched.
# ComfyUI, uv and Python come from vendor/ inside the release; nothing is fetched from GitHub.
# Only the Python packages are downloaded (PyPI and download.pytorch.org).
set -euo pipefail

src=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
# shellcheck source=lib/common.sh
source "$src/lib/common.sh"
# shellcheck source=versions.env
source "$src/versions.env"

SMOKE_UNIT=local-ig-smoke.service
SMOKE_PORT=${LOCAL_IG_SMOKE_PORT:-18188}
MIN_FREE_GB=${LOCAL_IG_MIN_FREE_GB:-20}

step() { printf '\n==> %s\n' "$*"; }

preflight() {
  (( EUID != 0 )) || die "run install.sh as your normal user, not as root or with sudo"
  local c
  for c in tar sha256sum systemctl systemd-run flock nvidia-smi; do
    command -v "$c" >/dev/null 2>&1 || die "required command not found: $c"
  done
  local driver
  driver=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>/dev/null | head -1) \
    || die "nvidia-smi failed; is the NVIDIA driver loaded?"
  (( ${driver%%.*} >= MIN_DRIVER_MAJOR )) \
    || die "NVIDIA driver $driver is too old; CUDA $TORCH_BACKEND needs >= $MIN_DRIVER_MAJOR"
  log "NVIDIA driver $driver ok"
}

# vendored <file> <sha256> — path of a bundled file, after checking it wasn't damaged.
vendored() {
  local f=$src/vendor/$1
  [[ -f $f ]] || die "missing from this release: vendor/$1"
  echo "$2  $f" | sha256sum -c --quiet >/dev/null 2>&1 || die "checksum mismatch for vendor/$1"
  printf '%s\n' "$f"
}

ensure_uv() {
  local uv=$LIG_HOME/bin/uv
  if [[ -x $uv && $("$uv" --version 2>/dev/null) == "uv $UV_VERSION"* ]]; then
    log "uv $UV_VERSION ok"; return 0
  fi
  local tgz tmp
  tgz=$(vendored "$(basename "$UV_URL")" "$UV_SHA256")
  tmp=$(mktemp -d)
  tar -xzf "$tgz" -C "$tmp" --strip-components=1
  install -m 755 "$tmp/uv" "$uv"
  rm -rf "$tmp"
  log "installed uv $UV_VERSION"
}

install_files() {
  mkdir -p "$LIG_HOME"/{bin,lib,share,config,input,temp,releases,cache}
  touch "$LIG_HOME/$LIG_MARKER"
  install -m 755 "$src/bin/local-ig" "$LIG_HOME/bin/local-ig"
  install -m 755 "$src/uninstall.sh" "$LIG_HOME/uninstall.sh"
  install -m 644 "$src/lib/common.sh" "$LIG_HOME/lib/common.sh"
  install -m 644 "$src/desktop/local-ig.svg" "$LIG_HOME/share/local-ig.svg"
  install -m 644 "$src/versions.env" "$src/README.md" "$src/SETUP.md" "$LIG_HOME/"
  echo "$LOCAL_IG_VERSION" > "$LIG_HOME/VERSION"

  # Config: written only if absent, so edits survive re-installs and updates.
  [[ -e $LIG_HOME/config/local-ig.conf ]] \
    || install -m 644 "$src/config/local-ig.conf.default" "$LIG_HOME/config/local-ig.conf"
  [[ -e $LIG_HOME/config/extra_model_paths.yaml ]] \
    || sed "s|@MODELS@|$LIG_MODELS|" "$src/config/extra_model_paths.yaml.in" > "$LIG_HOME/config/extra_model_paths.yaml"

  local d
  for d in "${LIG_MODEL_DIRS[@]}"; do mkdir -p "$LIG_MODELS/$d"; done
  mkdir -p "$LIG_USER" "$LIG_OUTPUT"
}

build_release() {  # <release id>
  local dir=$LIG_HOME/releases/$1
  if [[ -f $dir/.complete ]]; then log "release $1 already built"; return 0; fi
  rm -rf "$dir"; mkdir -p "$dir/ComfyUI"

  local tgz
  tgz=$(vendored "ComfyUI-$COMFY_TAG.tar.gz" "$COMFY_SHA256")
  tar -xzf "$tgz" -C "$dir/ComfyUI" --strip-components=1

  uv_env
  local uv=$LIG_HOME/bin/uv
  vendored "python/$PYTHON_BUILD/$PYTHON_ARCHIVE" "$PYTHON_SHA256" >/dev/null
  "$uv" python install --no-bin --mirror "file://$src/vendor/python" "$PYTHON_VERSION"
  "$uv" venv --quiet --python "$PYTHON_VERSION" "$dir/.venv"
  log "installing Python packages (PyTorch $TORCH_VERSION $TORCH_BACKEND; several GB the first time)"
  "$uv" pip sync --require-hashes --torch-backend "$TORCH_BACKEND" \
    --python "$dir/.venv/bin/python" "$src/lock/requirements-$COMFY_TAG.txt"
  touch "$dir/.complete"
}

stop_smoke() {
  systemctl --user stop "$SMOKE_UNIT" >/dev/null 2>&1 || true
  systemctl --user reset-failed "$SMOKE_UNIT" >/dev/null 2>&1 || true
}

# Start the new release on a spare localhost port with throwaway dirs; the real database,
# workflows and images are not touched. Runs as a transient unit so every process gets cleaned up.
smoke_test() {  # <release id>
  local dir=$LIG_HOME/releases/$1 py tmp
  py=$dir/.venv/bin/python

  # Keep PyTorch/Triton compile caches inside the install folder (same as the unit).
  export TORCHINDUCTOR_CACHE_DIR=$LIG_HOME/cache/torchinductor TRITON_CACHE_DIR=$LIG_HOME/cache/triton

  log "checking PyTorch"
  local cuda_check='assert torch.cuda.is_available(), "CUDA not available"; print("GPU:", torch.cuda.get_device_name(0))'
  [[ $TORCH_BACKEND == cpu ]] && cuda_check='print("CPU build")'
  "$py" -c "import torch, torchvision, torchaudio; print('torch', torch.__version__, 'cuda', torch.version.cuda); $cuda_check" \
    || return 1

  log "starting ComfyUI $COMFY_TAG on 127.0.0.1:$SMOKE_PORT for a test"
  tmp=$(mktemp -d)
  mkdir -p "$tmp"/{out,user,in,temp}
  stop_smoke
  local extra=()
  # shellcheck disable=SC2206  # word-splitting EXTRA_ARGS is intended, as in the unit
  [[ -n ${EXTRA_ARGS:-} ]] && extra=($EXTRA_ARGS)
  systemd-run --user --quiet --collect --unit="$SMOKE_UNIT" \
    -p KillMode=control-group -p TimeoutStopSec=20 -p Environment=PYTHONUNBUFFERED=1 \
    -p "Environment=TORCHINDUCTOR_CACHE_DIR=$TORCHINDUCTOR_CACHE_DIR TRITON_CACHE_DIR=$TRITON_CACHE_DIR" \
    --working-directory="$dir/ComfyUI" \
    "$py" main.py --listen 127.0.0.1 --port "$SMOKE_PORT" --disable-auto-launch \
      --extra-model-paths-config "$LIG_HOME/config/extra_model_paths.yaml" \
      --output-directory "$tmp/out" --user-directory "$tmp/user" \
      --input-directory "$tmp/in" --temp-directory "$tmp/temp" \
      --database-url sqlite:///:memory: "${extra[@]}"

  local waited=0 ok=0
  while (( waited < START_TIMEOUT )); do
    if http_ok "$SMOKE_PORT"; then ok=1; break; fi
    systemctl --user is-active --quiet "$SMOKE_UNIT" || break
    sleep 1; (( waited += 1 ))
  done
  (( ok )) || journalctl --user -u "$SMOKE_UNIT" -n 30 --no-pager >&2 2>/dev/null || true
  stop_smoke
  rm -rf "$tmp"
  (( ok )) && log "ComfyUI responded after ${waited}s"
  (( ok ))
}

fill() {  # <template> — replace @LIG_*@ placeholders with this install's paths
  sed -e "s|@LIG_HOME@|$LIG_HOME|g" -e "s|@LIG_USER@|$LIG_USER|g" -e "s|@LIG_OUTPUT@|$LIG_OUTPUT|g" "$1"
}

install_integration() {
  mkdir -p "$LIG_UNIT_DIR" "$LIG_APPS_DIR" "$(dirname "$LIG_BIN_LINK")"
  fill "$src/systemd/local-ig.service" > "$LIG_UNIT_DIR/$LIG_UNIT"
  fill "$src/desktop/local-ig.desktop.in" > "$LIG_APPS_DIR/local-ig.desktop"
  if [[ -e $LIG_BIN_LINK && ! -L $LIG_BIN_LINK ]]; then
    warn "$LIG_BIN_LINK exists and is not a symlink; left alone. Use $LIG_HOME/bin/local-ig"
  else
    ln -sfn "$LIG_HOME/bin/local-ig" "$LIG_BIN_LINK"
  fi
  systemctl --user daemon-reload
  # Never enabled: the unit has no [Install] section. Double-check nothing enabled it anyway.
  [[ $(systemctl --user is-enabled "$LIG_UNIT" 2>/dev/null || true) != enabled ]] \
    || warn "$LIG_UNIT is enabled; it should not be. Run: systemctl --user disable $LIG_UNIT"
}

main() {
  step "Checking the system"
  preflight

  step "Installing local-ig $LOCAL_IG_VERSION into $LIG_HOME"
  mkdir -p "$LIG_HOME"
  install_files
  load_config
  ensure_uv

  local id cur was_on=0
  id=$(release_id "$src")
  cur=$(release_target current)
  if [[ $cur == "releases/$id" ]]; then
    step "ComfyUI $COMFY_TAG is already the current release"
  else
    local avail_gb
    avail_gb=$(( $(df -Pk "$LIG_HOME" | awk 'NR==2 { print $4 }') / 1024 / 1024 ))
    (( avail_gb >= MIN_FREE_GB )) || die "only ${avail_gb} GB free in $LIG_HOME; need ${MIN_FREE_GB} GB"

    step "Building ComfyUI $COMFY_TAG ($id)"
    build_release "$id"

    step "Testing the new release before switching to it"
    if ! smoke_test "$id"; then
      rm -rf "${LIG_HOME:?}/releases/$id"
      die "the new release failed its test; nothing was switched (current: ${cur:-none})"
    fi

    if unit_active; then
      was_on=1
      step "Stopping the running ComfyUI to switch releases"
      "$LIG_HOME/bin/local-ig" stop
    fi
    switch_release "$id"
    log "current release: $id${cur:+ (previous: $(basename "$cur"))}"
  fi

  step "Installing the service, launcher and command"
  install_integration

  if (( was_on )); then
    step "Starting ComfyUI again"
    "$LIG_HOME/bin/local-ig" start --force || true
  fi

  cat <<EOF

Done. local-ig $LOCAL_IG_VERSION with ComfyUI $COMFY_TAG.

  Turn on/off:  the "local-ig" app launcher, or: local-ig toggle
  Status:       local-ig status
  Laptop:       http://10.10.51.45:$PORT
  Models:       $LIG_MODELS
  Images:       $LIG_OUTPUT
  Self-check:   local-ig verify
EOF
}

main "$@"
