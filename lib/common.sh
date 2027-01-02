# shellcheck shell=bash
# Shared helpers for bin/golem-studio, install.sh and uninstall.sh.
# Every path can be overridden through the environment so the tests can run against a fake $HOME.
# shellcheck disable=SC2034  # variables below are used by the scripts that source this file

GS_HOME=${GOLEM_STUDIO_HOME:-$HOME/golem-studio}
GS_MODELS=${GOLEM_STUDIO_MODELS:-$HOME/golem-studio-models}
GS_USER=${GOLEM_STUDIO_USER:-$HOME/golem-studio-user}
GS_OUTPUT=${GOLEM_STUDIO_OUTPUT:-$HOME/Pictures/golem-studio}
GS_UNIT=golem-studio.service
GS_BOOT_UNIT=golem-studio-boot.service   # only there while the user has start-at-boot on (lib/settings.sh)
GS_UNIT_DIR=${GOLEM_STUDIO_UNIT_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user}
GS_APPS_DIR=${GOLEM_STUDIO_APPS_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/applications}
GS_BIN_LINK=${GOLEM_STUDIO_BIN_LINK:-$HOME/.local/bin/golem-studio}
GS_CGROUP_ROOT=${GOLEM_STUDIO_CGROUP_ROOT:-/sys/fs/cgroup}
GS_MARKER=.golem-studio-install   # present in $GS_HOME; uninstall refuses to delete a dir without it
GS_INVOKE_ROOT=$GS_USER/invokeai     # InvokeAI's root: invokeai.yaml, databases/, presets, …
GS_INVOKE_MODELS=$GS_MODELS/invoke   # Invoke-managed models dir (downloads through Invoke's UI)
GS_INVOKE_DB=$GS_INVOKE_ROOT/databases/invokeai.db

GS_NO_APP=$GS_HOME/state/no-app             # there when installed with --no-app; updates follow it
GS_LINGER_OURS=$GS_HOME/state/stay-on      # there when `config stay-on yes` turned lingering on, so we turn it off

# Folders for your own model files under $GS_MODELS, sorted by Civitai's Type field. They are
# registered with InvokeAI in place by `golem-studio models sync`; Invoke never deletes files here.
GS_MODEL_DIRS=(checkpoints clip_vision configs controlnet diffusion_models embeddings loras
  latent_upscale_models model_patches style_models text_encoders upscale_models vae vae_approx)

# Defaults; config/golem-studio.conf overrides them.
PORT=8188
GPU_MAX_VRAM_MB=8192
GPU_MAX_UTIL=50
START_TIMEOUT=180
AUTO_SYNC_MODELS=1   # `golem-studio start` registers new model files in the background
STOP_VERIFY_SECS=${GOLEM_STUDIO_STOP_VERIFY_SECS:-10}   # how long stop waits for the driver to release VRAM

# Runtime state, gone at logout or shutdown: the start/stop lock, what holds it, a stop waiting
# for Invoke's queue, and the app's detached jobs.
GS_RUN=${XDG_RUNTIME_DIR:-/tmp}
GS_OP_FILE=$GS_RUN/golem-studio.op                 # "<command> <pid> <epoch>" while the lock is held
GS_STOP_WAIT=$GS_RUN/golem-studio.stop-wait        # pid of a `stop --when-idle` that is waiting
GS_STOP_REQUEST=$GS_RUN/golem-studio.stop-request  # "cancel-queue" or "abort", for that waiting stop
GS_JOBS=$GS_RUN/golem-studio/jobs

# --events: long commands print JSON lines instead of text, for the app (bin/golem-studio, main).
EVENTS=${EVENTS:-0}
LAST_ERROR=""

log()  { printf '%s\n' "$*"; }
warn() {
  LAST_ERROR=$*
  if (( EVENTS )); then ev error text "$*"; else printf 'golem-studio: %s\n' "$*" >&2; fi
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
  local conf="$GS_HOME/config/golem-studio.conf"
  # shellcheck source=config/golem-studio.conf.default
  [[ -r $conf ]] && source "$conf"
  return 0
}

# notify <urgency> <summary> [body] — best effort; never fails the caller.
notify() {
  local urgency=$1 summary=$2 body=${3:-}
  command -v notify-send >/dev/null 2>&1 || return 0
  local icon=dialog-information
  [[ -r $GS_HOME/share/golem-studio.svg ]] && icon=$GS_HOME/share/golem-studio.svg
  notify-send --app-name=golem-studio --urgency="$urgency" --icon="$icon" "$summary" "$body" >/dev/null 2>&1 || true
}

# This computer's address on the network, or nothing. Only looks up the route; sends no traffic.
lan_ip() {
  command -v ip >/dev/null 2>&1 || return 0
  ip -4 route get 1.1.1.1 2>/dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit } }'
}

http_ok() { curl -fsS -o /dev/null -m 2 "http://127.0.0.1:$1/api/v1/app/version" 2>/dev/null; }
# Golem Studio's own page, added to InvokeAI by lib/studio_server.py. InvokeAI's UI answers any address
# with its own page, so look at what came back.
page_ok() { curl -fsS -m 5 "http://127.0.0.1:$1/studio/" 2>/dev/null | grep "<title>Golem Studio</title>" >/dev/null; }

unit_active() { systemctl --user is-active --quiet "$GS_UNIT"; }

# The addresses to open in a browser, one per line.
addresses() {
  local ip; ip=$(lan_ip || true)
  log "  On this computer:       http://127.0.0.1:$PORT/${1-studio/}"
  log "  From another computer:  http://${ip:-<address>}:$PORT/${1-studio/}"
}

# --- staying on and starting at boot: only for who turns them on (lib/settings.sh) -------

# Whether this account's services keep running after logging out.
lingering() { [[ $(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null || true) == yes ]]; }

# Turn that off again, if it was Golem Studio that turned it on.
stop_lingering() {
  [[ -f $GS_LINGER_OURS ]] || return 0
  loginctl disable-linger "$(id -un)" || return 1
  rm -f "$GS_LINGER_OURS"
}

remove_boot_unit() {
  [[ -f $GS_UNIT_DIR/$GS_BOOT_UNIT ]] || return 0
  systemctl --user disable "$GS_BOOT_UNIT" >/dev/null 2>&1 || true
  rm -f "$GS_UNIT_DIR/$GS_BOOT_UNIT"
  systemctl --user daemon-reload 2>/dev/null || true
}

# --- the Golem Studio app -----------------------------------------------------------

GS_APP_PID=$GS_RUN/golem-studio-admin.pid   # "<pid>\n<shown|hidden>", written by the running app

# stop_app — ask a running Golem Studio app to quit (SIGTERM; it never stops the service when it
# quits) and wait for it. Prints "shown" or "hidden" if it was running, so it can be restarted
# the same way. The pid must really be the app's (its command line names golem_studio_admin).
stop_app() {
  local pid vis i
  [[ -r $GS_APP_PID ]] || return 0
  pid=$(sed -n 1p "$GS_APP_PID"); vis=$(sed -n 2p "$GS_APP_PID")
  [[ $pid =~ ^[0-9]+$ ]] && grep -qa golem_studio_admin "/proc/$pid/cmdline" 2>/dev/null || return 0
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
  export UV_CACHE_DIR="$GS_HOME/cache"
  export UV_PYTHON_INSTALL_DIR="$GS_HOME/python"
  export UV_PYTHON_BIN_DIR="$GS_HOME/python/bin"
  export UV_MANAGED_PYTHON=1
  export UV_PYTHON_DOWNLOADS=manual   # only an explicit `uv python install` adds a Python
  export UV_NO_CONFIG=1
  export UV_NO_MODIFY_PATH=1
}

release_target() { readlink "$GS_HOME/$1" 2>/dev/null || true; }   # current|previous → releases/<id>

set_link() {  # <name> <target> — atomic symlink replace
  ln -sfn "$2" "$GS_HOME/.$1.tmp" && mv -T "$GS_HOME/.$1.tmp" "$GS_HOME/$1"
}

# Snapshot InvokeAI's database before a version switch: a newer Invoke migrates it on first start,
# and an older one may not open the migrated file. Only called while the service is stopped.
backup_db() {  # <release id the db currently belongs to>
  [[ -f $GS_INVOKE_DB ]] || return 0
  mkdir -p "$GS_HOME/backups"
  local f
  for f in "$GS_INVOKE_DB" "$GS_INVOKE_DB-wal" "$GS_INVOKE_DB-shm"; do
    rm -f "$GS_HOME/backups/$(basename "$f").$1"
    [[ -f $f ]] && cp -p "$f" "$GS_HOME/backups/$(basename "$f").$1"
  done
  return 0
}

restore_db() {  # <release id>
  local b=$GS_HOME/backups/invokeai.db.$1 f
  [[ -f $b ]] || return 0
  for f in "$GS_INVOKE_DB" "$GS_INVOKE_DB-wal" "$GS_INVOKE_DB-shm"; do
    rm -f "$f"
    [[ -f $GS_HOME/backups/$(basename "$f").$1 ]] && cp -p "$GS_HOME/backups/$(basename "$f").$1" "$f"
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
  [[ -n $prev && -d $GS_HOME/$prev ]] || die "no previous release to roll back to"
  backup_db "$(basename "$cur")"
  set_link current "$prev"
  set_link previous "$cur"
  restore_db "$(basename "$prev")"
  log "rolled back: $(basename "$cur") → $(basename "$prev")"
}

prune_releases() {
  local cur prev d
  cur=$(release_target current); prev=$(release_target previous)
  for d in "$GS_HOME"/releases/*/; do
    [[ -d $d ]] || continue
    d=releases/$(basename "$d")
    [[ $d == "$cur" || $d == "$prev" ]] && continue
    rm -rf "${GS_HOME:?}/$d"
    rm -f "$GS_HOME/backups/"*".$(basename "$d")"
  done
}
