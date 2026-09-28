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

# Runtime state, gone at logout or shutdown: the start/stop lock, what holds it, a stop waiting
# for Invoke's queue, and the app's detached jobs.
LIG_RUN=${XDG_RUNTIME_DIR:-/tmp}
LIG_OP_FILE=$LIG_RUN/local-ig.op                 # "<command> <pid> <epoch>" while the lock is held
LIG_STOP_WAIT=$LIG_RUN/local-ig.stop-wait        # pid of a `stop --when-idle` that is waiting
LIG_STOP_REQUEST=$LIG_RUN/local-ig.stop-request  # "cancel-queue" or "abort", for that waiting stop
LIG_JOBS=$LIG_RUN/local-ig/jobs

# --events: long commands print JSON lines instead of text, for the app (bin/local-ig, main).
EVENTS=${EVENTS:-0}
LAST_ERROR=""

log()  { printf '%s\n' "$*"; }
warn() {
  LAST_ERROR=$*
  if (( EVENTS )); then ev error text "$*"; else printf 'local-ig: %s\n' "$*" >&2; fi
}
die()  { warn "$*"; exit 1; }

# json_str <text> — a JSON string literal. Control characters other than tab and newline are dropped.
json_str() {
  local s=$1
  s=${s//\\/\\\\}; s=${s//\"/\\\"}; s=${s//$'\t'/\\t}; s=${s//$'\n'/\\n}; s=${s//$'\r'/}
  [[ $s == *[$'\x01'-$'\x1f']* ]] && s=$(printf '%s' "$s" | tr -d '\001-\037')
  printf '"%s"' "$s"
}

# json_num <value> — the value if it's an integer, else null.
json_num() { if [[ $1 =~ ^-?[0-9]+$ ]]; then printf '%s' "$1"; else printf null; fi; }

# ev <type> [<key> <value>]... — one event line in --events mode; nothing otherwise. Values are
# strings, except for the keys that are always counts (n, of, left, seconds, exit, …).
ev() {
  (( EVENTS )) || return 0
  local out k v
  out="{\"event\":$(json_str "$1")"; shift
  while (( $# >= 2 )); do
    k=$1 v=$2; shift 2
    case $k in
      n|of|left|seconds|exit|pending|in_progress|used_mb|total_mb|done_mb|util) out+=",\"$k\":$(json_num "$v")" ;;
      *) out+=",\"$k\":$(json_str "$v")" ;;
    esac
  done
  printf '%s}\n' "$out"
}

# ev_step <id> <n> <of> <text> — a numbered step of a long command (update's five, start's three).
ev_step() { ev step id "$1" n "$2" of "$3" text "$4"; }

# at_exit <command> — run at exit, after any registered earlier. One EXIT trap for everything.
_EXIT_HOOKS=()
_EXIT_RC=0
at_exit() { _EXIT_HOOKS+=("$1"); trap _run_exit_hooks EXIT; }
_run_exit_hooks() {
  _EXIT_RC=$?
  local h
  for h in "${_EXIT_HOOKS[@]}"; do eval "$h" || true; done
  return "$_EXIT_RC"
}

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

# --- the Local IG app -----------------------------------------------------------

LIG_APP_PID=$LIG_RUN/local-ig-admin.pid   # "<pid>\n<shown|hidden>", written by the running app

# stop_app — ask a running Local IG app to quit (SIGTERM; it never stops the service when it
# quits) and wait for it. Prints "shown" or "hidden" if it was running, so it can be restarted
# the same way. The pid must really be the app's (its command line names local_ig_admin).
stop_app() {
  local pid vis i
  [[ -r $LIG_APP_PID ]] || return 0
  pid=$(sed -n 1p "$LIG_APP_PID"); vis=$(sed -n 2p "$LIG_APP_PID")
  [[ $pid =~ ^[0-9]+$ ]] && grep -qa local_ig_admin "/proc/$pid/cmdline" 2>/dev/null || return 0
  kill -TERM "$pid" 2>/dev/null || return 0
  for i in $(seq 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
  echo "${vis:-hidden}"
}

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

# Prints "<name>|<used_mb>|<total_mb>|<util_pct>|<temp_c>" for GPU 0, or nothing if nvidia-smi fails.
gpu_info() {
  nvidia-smi --query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu \
    --format=csv,noheader,nounits -i 0 2>/dev/null | head -1 | sed 's/ *, */|/g' || true
}

# MB of VRAM held by the given PIDs (one per line on stdin), from nvidia-smi's compute apps.
vram_of_pids() {
  local apps
  apps=$(nvidia-smi --query-compute-apps=pid,used_memory --format=csv,noheader,nounits 2>/dev/null | tr -d ' ') || true
  awk -F, 'NR == FNR { if ($1 != "") want[$1] = 1; next } ($1 in want) { s += $2 } END { print s + 0 }' \
    - <(printf '%s\n' "$apps")
}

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
