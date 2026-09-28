# shellcheck shell=bash
# Building, testing and switching InvokeAI releases. Shared by install.sh and `local-ig update`.
# Needs lib/common.sh sourced first, plus TORCH_BACKEND from versions.env.

SMOKE_UNIT=local-ig-smoke.service
SMOKE_PORT=${LOCAL_IG_SMOKE_PORT:-18188}
MIN_FREE_GB=${LOCAL_IG_MIN_FREE_GB:-20}
# shellcheck disable=SC2034  # used by bin/local-ig
INVOKE_REPO=invoke-ai/InvokeAI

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

# release_id_for <invoke version> <lock file> — version + short hash of the lock, so a
# package-only change gets its own directory.
release_id_for() { printf 'invokeai-%s-%s\n' "$1" "$(sha256sum "$2" | cut -c1-8)"; }

# release_info <releases/id> <key> — a value from the release's .release file.
release_info() {
  local f=$LIG_HOME/$1/.release
  [[ -f $f ]] && sed -n "s/^$2=//p" "$f" | head -1
  return 0
}

# Engine of a release dir: invokeai, or comfyui for releases from local-ig 0.1.x.
release_engine() {
  [[ -n $1 ]] || return 0
  local e; e=$(release_info "$1" ENGINE)
  printf '%s\n' "${e:-comfyui}"
}

# Engine version of a release dir (InvokeAI version, or the ComfyUI tag for 0.1.x releases).
release_version() {
  [[ -n $1 ]] || return 0
  local v; v=$(release_info "$1" VERSION)
  [[ -z $v ]] && v=$(release_info "$1" COMFY_TAG)
  if [[ -z $v ]]; then v=$(basename "$1"); v=${v%-*}; fi
  printf '%s\n' "$v"
}

version_lt() { [[ $1 != "$2" && $(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1) == "$1" ]]; }

check_disk() {
  local avail_gb
  avail_gb=$(( $(df -Pk "$LIG_HOME" | awk 'NR==2 { print $4 }') / 1024 / 1024 ))
  (( avail_gb >= MIN_FREE_GB )) || die "only ${avail_gb} GB free in $LIG_HOME; need ${MIN_FREE_GB} GB"
}

# build_release <id> <lock file> <source: installer|update> <invoke version> <python version>
build_release() {
  local id=$1 lock=$2 source=$3 version=$4 python=$5 dir=$LIG_HOME/releases/$1
  if [[ -f $dir/.complete ]]; then log "release $id already built"; return 0; fi
  rm -rf "$dir"; mkdir -p "$dir"

  uv_env
  local uv=$LIG_HOME/bin/uv
  "$uv" python install --no-bin "$python"
  "$uv" venv --quiet --python "$python" "$dir/.venv"
  log "installing InvokeAI $version and its Python packages ($TORCH_BACKEND; several GB the first time)"
  "$uv" pip sync --require-hashes --torch-backend "$TORCH_BACKEND" --python "$dir/.venv/bin/python" "$lock"
  cp "$lock" "$dir/requirements.lock"
  printf 'ENGINE=invokeai\nVERSION=%s\nSOURCE=%s\nPYTHON=%s\nBUILT=%s\n' \
    "$version" "$source" "$python" "$(date -Iseconds)" > "$dir/.release"
  touch "$dir/.complete"
}

stop_smoke() {
  systemctl --user stop "$SMOKE_UNIT" >/dev/null 2>&1 || true
  systemctl --user reset-failed "$SMOKE_UNIT" >/dev/null 2>&1 || true
}

# Start a release on a spare localhost port with a throwaway root, models and outputs dir and an
# in-memory database: the real database, models, images and settings are not touched. Runs as a
# transient unit so every process gets cleaned up.
smoke_test() {  # <release id>
  local dir=$LIG_HOME/releases/$1 py tmp
  py=$dir/.venv/bin/python

  # Keep PyTorch/Triton compile caches inside the install folder (same as the unit).
  export TORCHINDUCTOR_CACHE_DIR=$LIG_HOME/cache/torchinductor TRITON_CACHE_DIR=$LIG_HOME/cache/triton

  log "checking PyTorch"
  local cuda_check='assert torch.cuda.is_available(), "CUDA not available"; print("GPU:", torch.cuda.get_device_name(0))'
  [[ $TORCH_BACKEND == cpu ]] && cuda_check='print("CPU build")'
  "$py" -c "import torch, torchvision, invokeai.version as v; print('invokeai', v.__version__, '| torch', torch.__version__, 'cuda', torch.version.cuda); $cuda_check" \
    || return 1

  log "starting InvokeAI $(release_version "releases/$1") on 127.0.0.1:$SMOKE_PORT for a test"
  tmp=$(mktemp -d)
  mkdir -p "$tmp"/{root,out,models}
  stop_smoke
  systemd-run --user --quiet --collect --unit="$SMOKE_UNIT" \
    -p KillMode=control-group -p TimeoutStopSec=20 -p Environment=PYTHONUNBUFFERED=1 \
    -p "Environment=TORCHINDUCTOR_CACHE_DIR=$TORCHINDUCTOR_CACHE_DIR TRITON_CACHE_DIR=$TRITON_CACHE_DIR" \
    -p "Environment=INVOKEAI_HOST=127.0.0.1 INVOKEAI_PORT=$SMOKE_PORT INVOKEAI_USE_MEMORY_DB=true INVOKEAI_LOG_FORMAT=plain" \
    -p "Environment=INVOKEAI_OUTPUTS_DIR=$tmp/out INVOKEAI_MODELS_DIR=$tmp/models" \
    "$dir/.venv/bin/invokeai-web" --root "$tmp/root"

  local waited=0 ok=0
  while (( waited < START_TIMEOUT )); do
    if http_ok "$SMOKE_PORT"; then ok=1; break; fi
    systemctl --user is-active --quiet "$SMOKE_UNIT" || break
    sleep 1; (( waited += 1 ))
  done
  (( ok )) || journalctl --user -u "$SMOKE_UNIT" -n 30 --no-pager >&2 2>/dev/null || true
  stop_smoke
  rm -rf "$tmp"
  (( ok )) && log "InvokeAI responded after ${waited}s"
  (( ok ))
}

# build_and_test <id> <lock> <source> <version> <python> — leaves nothing behind if the test fails.
build_and_test() {
  check_disk
  ev_step build 2 5 "Building InvokeAI $4 beside the current version"
  build_release "$@"
  ev_step test 3 5 "Testing InvokeAI $4 on a spare port"
  if ! smoke_test "$1"; then
    rm -rf "${LIG_HOME:?}/releases/$1"
    return 1
  fi
}

# Minimum NVIDIA driver major version for a PyTorch CUDA build tag (cu128 → 525, cu130 → 580).
# CUDA 12.x wheels run on >= 525 through minor-version compatibility; 13.x need >= 580.
# Empty for a CUDA major this version of local-ig doesn't know: the caller can't tell, so refuses.
min_driver_for() {
  case $1 in
    cu11*) echo 450 ;;
    cu12*) echo 525 ;;
    cu13*) echo 580 ;;
    *) echo "" ;;
  esac
}

# CUDA build tag of the torch in a lock file ("cu128"), or empty for CPU/other builds.
lock_cuda_tag() { grep -oE '^torch==[^ ]+\+cu[0-9]+' "$1" | head -1 | grep -oE 'cu[0-9]+$' || true; }

# The installed NVIDIA driver version ("595.99"), or empty.
driver_version() { nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>/dev/null | head -1 | tr -d ' ' || true; }
