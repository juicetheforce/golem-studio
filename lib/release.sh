# shellcheck shell=bash
# Building, testing and switching ComfyUI releases. Shared by install.sh and `local-ig update`.
# Needs lib/common.sh sourced first, plus TORCH_BACKEND and PYTHON_VERSION from versions.env.

SMOKE_UNIT=local-ig-smoke.service
SMOKE_PORT=${LOCAL_IG_SMOKE_PORT:-18188}
MIN_FREE_GB=${LOCAL_IG_MIN_FREE_GB:-20}
COMFY_REPO=Comfy-Org/ComfyUI

# download <url> <sha256 or ""> <dest> — skipped when dest already has the right checksum.
# With an empty sha256 (the source publishes none) the file is downloaded unverified.
download() {
  local url=$1 sha=$2 dest=$3
  if [[ -n $sha && -f $dest ]] && echo "$sha  $dest" | sha256sum -c --quiet >/dev/null 2>&1; then return 0; fi
  mkdir -p "$(dirname "$dest")"
  curl -fL --retry 3 --progress-bar -o "$dest.part" "$url" || { rm -f "$dest.part"; die "download failed: $url"; }
  if [[ -n $sha ]] && ! echo "$sha  $dest.part" | sha256sum -c --quiet >/dev/null 2>&1; then
    rm -f "$dest.part"; die "checksum mismatch for $url"
  fi
  mv "$dest.part" "$dest"
}

comfy_tarball_url() { printf 'https://github.com/%s/archive/refs/tags/%s.tar.gz\n' "$COMFY_REPO" "$1"; }

# release_id_for <comfy tag> <lock file> — tag + short hash of the lock, so a package-only change
# gets its own directory.
release_id_for() { printf '%s-%s\n' "$1" "$(sha256sum "$2" | cut -c1-8)"; }

# release_info <releases/id> <key> — a value from the release's .release file.
release_info() {
  local f=$LIG_HOME/$1/.release
  [[ -f $f ]] && sed -n "s/^$2=//p" "$f" | head -1
  return 0
}

# ComfyUI tag of a release dir; falls back to the dir name for releases built before .release existed.
release_tag() {
  local t; t=$(release_info "$1" COMFY_TAG)
  if [[ -z $t && -n $1 ]]; then t=$(basename "$1"); t=${t%-*}; fi
  printf '%s\n' "$t"
}

version_lt() { [[ $1 != "$2" && $(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1) == "$1" ]]; }

check_disk() {
  local avail_gb
  avail_gb=$(( $(df -Pk "$LIG_HOME" | awk 'NR==2 { print $4 }') / 1024 / 1024 ))
  (( avail_gb >= MIN_FREE_GB )) || die "only ${avail_gb} GB free in $LIG_HOME; need ${MIN_FREE_GB} GB"
}

# build_release <id> <ComfyUI tarball> <lock file> <source: installer|update>
build_release() {
  local id=$1 tgz=$2 lock=$3 source=$4 dir=$LIG_HOME/releases/$1
  if [[ -f $dir/.complete ]]; then log "release $id already built"; return 0; fi
  rm -rf "$dir"; mkdir -p "$dir/ComfyUI"
  tar -xzf "$tgz" -C "$dir/ComfyUI" --strip-components=1

  uv_env
  local uv=$LIG_HOME/bin/uv
  "$uv" python install --no-bin "$PYTHON_VERSION"
  "$uv" venv --quiet --python "$PYTHON_VERSION" "$dir/.venv"
  log "installing Python packages ($TORCH_BACKEND; several GB the first time)"
  "$uv" pip sync --require-hashes --torch-backend "$TORCH_BACKEND" --python "$dir/.venv/bin/python" "$lock"
  cp "$lock" "$dir/requirements.lock"
  printf 'COMFY_TAG=%s\nSOURCE=%s\nBUILT=%s\n' "${id%-*}" "$source" "$(date -Iseconds)" > "$dir/.release"
  touch "$dir/.complete"
}

stop_smoke() {
  systemctl --user stop "$SMOKE_UNIT" >/dev/null 2>&1 || true
  systemctl --user reset-failed "$SMOKE_UNIT" >/dev/null 2>&1 || true
}

# Start a release on a spare localhost port with throwaway dirs; the real database, workflows
# and images are not touched. Runs as a transient unit so every process gets cleaned up.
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

  log "starting ComfyUI ${1%-*} on 127.0.0.1:$SMOKE_PORT for a test"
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

# build_and_test <id> <tarball> <lock> <source> — leaves nothing behind if the test fails.
build_and_test() {
  check_disk
  build_release "$@"
  if ! smoke_test "$1"; then
    rm -rf "${LIG_HOME:?}/releases/$1"
    return 1
  fi
}
