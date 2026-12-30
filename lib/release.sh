# shellcheck shell=bash
# Building, testing and switching InvokeAI releases. Shared by install.sh and `golem-studio update`.
# Needs lib/common.sh sourced first, plus TORCH_BACKEND from versions.env.

SMOKE_UNIT=golem-studio-smoke.service
SMOKE_PORT=${GOLEM_STUDIO_SMOKE_PORT:-18188}
MIN_FREE_GB=${GOLEM_STUDIO_MIN_FREE_GB:-20}
# shellcheck disable=SC2034  # used by bin/golem-studio
INVOKE_REPO=invoke-ai/InvokeAI
# Where Golem Studio's own releases are. Public, so the host needs no key.
# shellcheck disable=SC2034
GS_REPO=juicetheforce/golem-studio

# The version a Golem Studio update replaced, and the InvokeAI it ran, for Rollback: VERSION= and
# RELEASE= (releases/id). Only there while that is the last thing that changed, and its installer is
# kept; otherwise Rollback switches InvokeAI alone, through the `previous` link.
GS_BEFORE=$GS_HOME/state/before-update
before() { [[ -f $GS_BEFORE ]] && sed -n "s/^$1=//p" "$GS_BEFORE" | head -1; return 0; }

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
  local f=$GS_HOME/$1/.release
  [[ -f $f ]] && sed -n "s/^$2=//p" "$f" | head -1
  return 0
}

# InvokeAI version of a release dir.
release_version() {
  [[ -n $1 ]] || return 0
  local v; v=$(release_info "$1" VERSION)
  if [[ -z $v ]]; then v=$(basename "$1"); v=${v%-*}; fi
  printf '%s\n' "$v"
}

version_lt() { [[ $1 != "$2" && $(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1) == "$1" ]]; }

check_disk() {
  local avail_gb
  avail_gb=$(( $(df -Pk "$GS_HOME" | awk 'NR==2 { print $4 }') / 1024 / 1024 ))
  (( avail_gb >= MIN_FREE_GB )) || die "only ${avail_gb} GB free in $GS_HOME; need ${MIN_FREE_GB} GB"
}

# torch_backend_for <lock file> — the PyTorch index a lock needs: the CUDA build that lock pins, so
# an InvokeAI that moves to another CUDA version is fetched from the right place.
torch_backend_for() {
  local tag=""
  [[ $TORCH_BACKEND == cpu ]] || tag=$(lock_cuda_tag "$1")
  printf '%s\n' "${tag:-$TORCH_BACKEND}"
}

# sync_lock <uv> <python> <lock file> — install exactly what the lock lists, every hash checked.
# As in Invoke's own lock, everything comes from PyPI except the +cu130-style builds PyPI doesn't
# have (torch, torchvision). Not uv's --torch-backend: that also takes triton from PyTorch's index,
# which has a different file under the same version, so its hash doesn't match the lock.
sync_lock() {
  "$1" pip sync --require-hashes --index https://pypi.org/simple \
    --default-index "https://download.pytorch.org/whl/$(torch_backend_for "$3")" \
    --index-strategy unsafe-first-match --python "$2" "$3"
}

# build_release <id> <lock file> <source: installer|update> <invoke version> <python version>
# Every step returns on failure itself: callers run this in a condition, where `set -e` is off.
build_release() {
  local id=$1 lock=$2 source=$3 version=$4 python=$5 dir=$GS_HOME/releases/$1
  if [[ -f $dir/.complete ]]; then log "release $id already built"; return 0; fi
  rm -rf "$dir"; mkdir -p "$dir"

  uv_env
  local uv=$GS_HOME/bin/uv
  "$uv" python install --no-bin "$python" || return 1
  "$uv" venv --quiet --python "$python" "$dir/.venv" || return 1
  log "installing InvokeAI $version and its Python packages ($(torch_backend_for "$lock"); several GB the first time)"
  sync_lock "$uv" "$dir/.venv/bin/python" "$lock" || return 1
  cp "$lock" "$dir/requirements.lock" || return 1
  printf 'ENGINE=invokeai\nVERSION=%s\nSOURCE=%s\nPYTHON=%s\nBUILT=%s\n' \
    "$version" "$source" "$python" "$(date -Iseconds)" > "$dir/.release"
  touch "$dir/.complete"
}

stop_smoke() {
  systemctl --user stop "$SMOKE_UNIT" >/dev/null 2>&1 || true
  systemctl --user reset-failed "$SMOKE_UNIT" >/dev/null 2>&1 || true
}

# $STUDIO_SERVER: the server to test it with, if not the installed one (install.sh tests its own).
# Start a release on a spare localhost port with a throwaway root, models and outputs dir and an
# in-memory database: the real database, models, images and settings are not touched. Runs as a
# transient unit so every process gets cleaned up.
smoke_test() {  # <release id>
  local dir=$GS_HOME/releases/$1 py tmp
  py=$dir/.venv/bin/python

  # Keep PyTorch/Triton compile caches inside the install folder (same as the unit).
  export TORCHINDUCTOR_CACHE_DIR=$GS_HOME/cache/torchinductor TRITON_CACHE_DIR=$GS_HOME/cache/triton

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
    -p "Environment=INVOKEAI_HOST=127.0.0.1 INVOKEAI_PORT=$SMOKE_PORT INVOKEAI_USE_MEMORY_DB=true INVOKEAI_LOG_FORMAT=plain INVOKEAI_MULTIUSER=false" \
    -p "Environment=INVOKEAI_OUTPUTS_DIR=$tmp/out INVOKEAI_MODELS_DIR=$tmp/models" \
    "$py" "${STUDIO_SERVER:-$GS_HOME/lib/studio_server.py}" --root "$tmp/root"

  local waited=0 ok=0
  while (( waited < START_TIMEOUT )); do
    if http_ok "$SMOKE_PORT"; then page_ok "$SMOKE_PORT" && ok=1; break; fi
    systemctl --user is-active --quiet "$SMOKE_UNIT" || break
    sleep 1; (( waited += 1 ))
  done
  (( ok )) || journalctl --user -u "$SMOKE_UNIT" -n 30 --no-pager >&2 2>/dev/null || true
  stop_smoke
  rm -rf "$tmp"
  (( ok )) && log "InvokeAI and the studio page responded after ${waited}s"
  (( ok ))
}

# build_and_test <id> <lock> <source> <version> <python> — leaves nothing behind if the build or the
# test fails, and sets BUILD_FAILURE to which of the two it was.
build_and_test() {
  check_disk
  ev_step build 2 5 "Building InvokeAI $4 beside the current version"
  BUILD_FAILURE=""
  if ! build_release "$@"; then
    # shellcheck disable=SC2034  # read by install.sh and bin/golem-studio
    BUILD_FAILURE="couldn't be installed: a package download or install failed (see the lines above)"
    rm -rf "${GS_HOME:?}/releases/$1"
    return 1
  fi
  ev_step test 3 5 "Testing InvokeAI $4 on a spare port"
  if ! smoke_test "$1"; then
    # shellcheck disable=SC2034
    BUILD_FAILURE="failed its test"
    rm -rf "${GS_HOME:?}/releases/$1"
    return 1
  fi
}

# Minimum NVIDIA driver major version for a PyTorch CUDA build tag (cu128 → 525, cu130 → 580).
# CUDA 12.x wheels run on >= 525 through minor-version compatibility; 13.x need >= 580.
# Empty for a CUDA major this version of golem-studio doesn't know: the caller can't tell, so refuses.
min_driver_for() {
  case $1 in
    cu11*) echo 450 ;;
    cu12*) echo 525 ;;
    cu13*) echo 580 ;;
    *) echo "" ;;
  esac
}

# name==version for Linux x86_64, from a lock file (with environment markers) or `pip freeze`,
# normalised and sorted by name. Where a lock lists a package twice for different platforms, the
# local build (e.g. torch 2.7.1+cu128) wins.
pkg_versions() {
  awk '
    /^[A-Za-z0-9]/ {
      spec = $1
      if ((i = index($0, ";")) > 0) {
        m = substr($0, i)
        if (m !~ /linux/) next
        if (m ~ /aarch64/ && m !~ /x86_64/) next
      }
      if (split(spec, part, "==") < 2) next
      name = tolower(part[1]); gsub(/[._]/, "-", name); ver = part[2]; sub(/\\$/, "", ver)
      if (!(name in v) || ver ~ /\+/) v[name] = ver
    }
    END { for (n in v) print n "==" v[n] }' "$1" | LC_ALL=C sort
}

# CUDA build tag of the torch a lock file pins for Linux x86_64 ("cu130"), or empty for CPU/other
# builds. A lock can pin other builds for other platforms (7.0's has cu134 for Windows on ARM).
lock_cuda_tag() { pkg_versions "$1" | sed -n 's/^torch==.*+\(cu[0-9][0-9]*\)$/\1/p'; }

# The installed NVIDIA driver version ("595.99"), or empty.
driver_version() { nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>/dev/null | head -1 | tr -d ' ' || true; }
