# shellcheck shell=bash
# Shared helpers for bin/local-ig, install.sh and uninstall.sh.
# Every path can be overridden through the environment so the tests can run against a fake $HOME.
# shellcheck disable=SC2034  # variables below are used by the scripts that source this file

LIG_HOME=${LOCAL_IG_HOME:-$HOME/local-ig}
LIG_MODELS=${LOCAL_IG_MODELS:-$HOME/local-ig-models}
LIG_USER=${LOCAL_IG_USER:-$HOME/local-ig-user}
LIG_OUTPUT=${LOCAL_IG_OUTPUT:-$HOME/Pictures/local-ig}
LIG_UNIT=local-ig.service
LIG_UNIT_DIR=${LOCAL_IG_UNIT_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user}
LIG_APPS_DIR=${LOCAL_IG_APPS_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/applications}
LIG_BIN_LINK=${LOCAL_IG_BIN_LINK:-$HOME/.local/bin/local-ig}
LIG_CGROUP_ROOT=${LOCAL_IG_CGROUP_ROOT:-/sys/fs/cgroup}
LIG_MARKER=.local-ig-install   # present in $LIG_HOME; uninstall refuses to delete a dir without it
LIG_INVOKE_ROOT=$LIG_USER/invokeai     # InvokeAI's root: invokeai.yaml, databases/, presets, …
LIG_INVOKE_MODELS=$LIG_MODELS/invoke   # Invoke-managed models dir (downloads through Invoke's UI)
LIG_INVOKE_DB=$LIG_INVOKE_ROOT/databases/invokeai.db

# Folders for your own model files under $LIG_MODELS, sorted by Civitai's Type field. They are
# registered with InvokeAI in place by `local-ig models sync`; Invoke never deletes files here.
LIG_MODEL_DIRS=(checkpoints clip_vision configs controlnet diffusion_models embeddings loras
  latent_upscale_models model_patches style_models text_encoders upscale_models vae vae_approx)

# Defaults; config/local-ig.conf overrides them.
PORT=8188
GPU_MAX_VRAM_MB=8192
GPU_MAX_UTIL=50
START_TIMEOUT=180
AUTO_SYNC_MODELS=1   # `local-ig start` registers new model files in the background
STOP_VERIFY_SECS=${LOCAL_IG_STOP_VERIFY_SECS:-10}   # how long stop waits for the driver to release VRAM

log()  { printf '%s\n' "$*"; }
warn() { printf 'local-ig: %s\n' "$*" >&2; }
die()  { warn "$*"; exit 1; }

load_config() {
  local conf="$LIG_HOME/config/local-ig.conf"
  # shellcheck source=config/local-ig.conf.default
  [[ -r $conf ]] && source "$conf"
  return 0
}

# notify <urgency> <summary> [body] — best effort; never fails the caller.
notify() {
  local urgency=$1 summary=$2 body=${3:-}
  command -v notify-send >/dev/null 2>&1 || return 0
  local icon=dialog-information
  [[ -r $LIG_HOME/share/local-ig.svg ]] && icon=$LIG_HOME/share/local-ig.svg
  notify-send --app-name=local-ig --urgency="$urgency" --icon="$icon" "$summary" "$body" >/dev/null 2>&1 || true
}

http_ok() { curl -fsS -o /dev/null -m 2 "http://127.0.0.1:$1/api/v1/app/version" 2>/dev/null; }

unit_active() { systemctl --user is-active --quiet "$LIG_UNIT"; }

# --- GPU -------------------------------------------------------------------

# Prints "<used_mb> <total_mb> <util_pct>" for GPU 0.
gpu_sample() {
  nvidia-smi --query-gpu=memory.used,memory.total,utilization.gpu \
    --format=csv,noheader,nounits -i 0 | tr -d ' ' | tr ',' ' '
}

vram_used_mb() { local u _; read -r u _ < <(gpu_sample) && printf '%s\n' "$u"; }

# PIDs of processes holding a CUDA context, one per line.
gpu_compute_pids() {
  nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | tr -d ' ' | grep -E '^[0-9]+$' || true
}

mb_to_gb() { awk -v m="$1" 'BEGIN { printf "%.1f", m / 1024 }'; }

# --- releases ----------------------------------------------------------------

uv_env() {
  export UV_CACHE_DIR="$LIG_HOME/cache"
  export UV_PYTHON_INSTALL_DIR="$LIG_HOME/python"
  export UV_PYTHON_BIN_DIR="$LIG_HOME/python/bin"
  export UV_MANAGED_PYTHON=1
  export UV_PYTHON_DOWNLOADS=manual   # only an explicit `uv python install` adds a Python
  export UV_NO_CONFIG=1
  export UV_NO_MODIFY_PATH=1
}

release_target() { readlink "$LIG_HOME/$1" 2>/dev/null || true; }   # current|previous → releases/<id>

set_link() {  # <name> <target> — atomic symlink replace
  ln -sfn "$2" "$LIG_HOME/.$1.tmp" && mv -T "$LIG_HOME/.$1.tmp" "$LIG_HOME/$1"
}

# Snapshot InvokeAI's database before a version switch: a newer Invoke migrates it on first start,
# and an older one may not open the migrated file. Only called while the service is stopped.
backup_db() {  # <release id the db currently belongs to>
  [[ -f $LIG_INVOKE_DB ]] || return 0
  mkdir -p "$LIG_HOME/backups"
  local f
  for f in "$LIG_INVOKE_DB" "$LIG_INVOKE_DB-wal" "$LIG_INVOKE_DB-shm"; do
    rm -f "$LIG_HOME/backups/$(basename "$f").$1"
    [[ -f $f ]] && cp -p "$f" "$LIG_HOME/backups/$(basename "$f").$1"
  done
  return 0
}

restore_db() {  # <release id>
  local b=$LIG_HOME/backups/invokeai.db.$1 f
  [[ -f $b ]] || return 0
  for f in "$LIG_INVOKE_DB" "$LIG_INVOKE_DB-wal" "$LIG_INVOKE_DB-shm"; do
    rm -f "$f"
    [[ -f $LIG_HOME/backups/$(basename "$f").$1 ]] && cp -p "$LIG_HOME/backups/$(basename "$f").$1" "$f"
  done
  return 0
}

# Make releases/<id> current; the old current becomes previous. Older releases are pruned.
switch_release() {  # <release id>
  local new="releases/$1" old
  old=$(release_target current)
  [[ $old == "$new" ]] && return 0
  if [[ -n $old ]]; then
    backup_db "$(basename "$old")"
    set_link previous "$old"
  fi
  set_link current "$new"
  prune_releases
}

rollback_release() {
  local cur prev
  cur=$(release_target current); prev=$(release_target previous)
  [[ -n $prev && -d $LIG_HOME/$prev ]] || die "no previous release to roll back to"
  backup_db "$(basename "$cur")"
  set_link current "$prev"
  set_link previous "$cur"
  restore_db "$(basename "$prev")"
  log "rolled back: $(basename "$cur") → $(basename "$prev")"
}

prune_releases() {
  local cur prev d
  cur=$(release_target current); prev=$(release_target previous)
  for d in "$LIG_HOME"/releases/*/; do
    [[ -d $d ]] || continue
    d=releases/$(basename "$d")
    [[ $d == "$cur" || $d == "$prev" ]] && continue
    rm -rf "${LIG_HOME:?}/$d"
    rm -f "$LIG_HOME/backups/"*".$(basename "$d")"
  done
}
