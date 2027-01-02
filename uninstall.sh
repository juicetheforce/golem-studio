#!/usr/bin/env bash
# Remove golem-studio. By default keeps models, generated images, and InvokeAI's settings and database.
#   --purge-models   also delete ~/golem-studio-models (your model files and Invoke's downloads)
#   --purge-images   also delete ~/Pictures/golem-studio
#   --purge-user     also delete ~/golem-studio-user (InvokeAI's settings, database with the gallery,
#                    boards and model list, and workflows)
# Each purge asks you to type a confirmation. Without a terminal (the app), pass the same phrase
# with --confirm "<phrase>", once per purge. --plan --json shows what would be removed and kept.
# --when-idle / --cancel-queue: how to stop InvokeAI if it's generating (see golem-studio stop).
set -euo pipefail

src=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
# shellcheck source=lib/common.sh
source "$src/lib/common.sh"

purge_models=0 purge_images=0 purge_user=0 plan=0 json=0 confirmed=() stop_opts=()
while (( $# )); do
  case $1 in
    --purge-models) purge_models=1 ;;
    --purge-images) purge_images=1 ;;
    --purge-user)   purge_user=1 ;;
    --plan) plan=1 ;;
    --json) json=1 ;;
    --confirm) (( $# >= 2 )) || die "--confirm needs the phrase"; confirmed+=("$2"); shift ;;
    --when-idle|--cancel-queue) stop_opts+=("$1") ;;
    -h|--help) sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
  shift
done
(( EUID != 0 )) || die "run uninstall.sh as your normal user, not as root or with sudo"

PHRASE_MODELS="delete models" PHRASE_IMAGES="delete images" PHRASE_USER="delete settings"

# What would be removed and what kept, with sizes, for the app's confirmation dialog.
if (( plan )); then
  (( json )) || die "--plan needs --json"
  entry() {  # <path> <removed: true|false> [purge option] [phrase]
    local size=null
    [[ -e $1 ]] && size=$(du -sm "$1" 2>/dev/null | cut -f1)
    printf '{"path":%s,"exists":%s,"size_mb":%s,"purge":%s,"phrase":%s}' "$(json_str "$1")" \
      "$([[ -e $1 ]] && echo true || echo false)" "${size:-null}" \
      "$(if [[ -n ${3:-} ]]; then json_str "$3"; else printf null; fi)" \
      "$(if [[ -n ${4:-} ]]; then json_str "$4"; else printf null; fi)"
  }
  printf '{"remove":[%s,%s,%s,%s],"keep":[%s,%s,%s]}\n' \
    "$(entry "$GS_HOME")" "$(entry "$GS_UNIT_DIR/$GS_UNIT")" "$(entry "$GS_APPS_DIR/golem-studio.desktop")" \
    "$(entry "$GS_BIN_LINK")" \
    "$(entry "$GS_MODELS" false --purge-models "$PHRASE_MODELS")" \
    "$(entry "$GS_OUTPUT" false --purge-images "$PHRASE_IMAGES")" \
    "$(entry "$GS_USER" false --purge-user "$PHRASE_USER")"
  exit 0
fi

# confirm_purge <dir> <phrase> [what it contains] — returns 0 only if the user types the phrase,
# or it was passed with --confirm.
confirm_purge() {
  local dir=$1 phrase=$2 what=${3:-} size answer c
  [[ -d $dir ]] || { log "$dir does not exist; nothing to purge"; return 1; }
  for c in "${confirmed[@]+"${confirmed[@]}"}"; do
    [[ $c == "$phrase" ]] && { log "deleting $dir (confirmed: \"$phrase\")"; return 0; }
  done
  (( ${#confirmed[@]} == 0 )) || die "the confirmation for $dir must be exactly \"$phrase\"; nothing was removed"
  [[ -t 0 ]] || die "refusing to purge $dir without a terminal to confirm on"
  size=$(du -sh "$dir" 2>/dev/null | cut -f1)
  printf 'This permanently deletes %s (%s).\n' "$dir" "$size"
  [[ -n $what ]] && printf '%s\n' "$what"
  printf 'Type "%s" to confirm: ' "$phrase"
  read -r answer
  [[ $answer == "$phrase" ]] || { log "not confirmed; keeping $dir"; return 1; }
}

# Ask for all confirmations first, so nothing is removed if you change your mind halfway.
(( purge_models )) && { confirm_purge "$GS_MODELS" "$PHRASE_MODELS" || purge_models=0; }
(( purge_images )) && { confirm_purge "$GS_OUTPUT" "$PHRASE_IMAGES" || purge_images=0; }
(( purge_user ))   && { confirm_purge "$GS_USER" "$PHRASE_USER" \
  "That is InvokeAI's settings and database (gallery, boards, model list) and your workflows. Image files in ~/Pictures/golem-studio stay unless you purge those too." \
  || purge_user=0; }

app_was=$(stop_app)
[[ -n $app_was ]] && log "Closed the Golem Studio app"
log "Stopping golem-studio"
if systemctl --user is-active --quiet "$GS_UNIT" 2>/dev/null; then
  if [[ -x $GS_HOME/bin/golem-studio ]]; then
    rc=0; "$GS_HOME/bin/golem-studio" stop "${stop_opts[@]+"${stop_opts[@]}"}" || rc=$?
    (( rc != 3 )) || die "not uninstalled: the stop was withdrawn, and InvokeAI keeps running"
  else systemctl --user stop "$GS_UNIT" || true; fi
fi
systemctl --user stop golem-studio-smoke.service >/dev/null 2>&1 || true

log "Removing the service, launcher and command"
remove_boot_unit
rm -f "$GS_UNIT_DIR/$GS_UNIT" "$GS_APPS_DIR/golem-studio.desktop"
if [[ -L $GS_BIN_LINK && $(readlink "$GS_BIN_LINK") == "$GS_HOME/"* ]]; then rm -f "$GS_BIN_LINK"; fi
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user reset-failed "$GS_UNIT" >/dev/null 2>&1 || true

stop_lingering || warn "could not turn off staying on after logout; turn it off with: loginctl disable-linger $(id -un)"

if [[ -f $GS_HOME/$GS_MARKER ]]; then
  log "Removing $GS_HOME"
  rm -rf "${GS_HOME:?}"
elif [[ -e $GS_HOME ]]; then
  warn "$GS_HOME has no $GS_MARKER file, so it may not be a golem-studio install; left alone"
fi

(( purge_models )) && { log "Deleting $GS_MODELS"; rm -rf "${GS_MODELS:?}"; }
(( purge_images )) && { log "Deleting $GS_OUTPUT"; rm -rf "${GS_OUTPUT:?}"; }
(( purge_user ))   && { log "Deleting $GS_USER"; rm -rf "${GS_USER:?}"; }

log ""
log "golem-studio is uninstalled."
for d in "$GS_MODELS" "$GS_OUTPUT" "$GS_USER"; do
  [[ -d $d ]] && log "  kept: $d"
done
exit 0
