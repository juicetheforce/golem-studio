# shellcheck shell=bash
# `golem-studio config`: every setting, shown and changed by command. Needs lib/common.sh sourced first.
#
# The ones in golem-studio.conf have their name there in small letters with dashes (START_TIMEOUT is
# start-timeout). Two more aren't in that file, because systemd keeps them. Both are off unless the user
# turns them on (CLAUDE.md):
#   stay-on        this account's services keep running after logging out (systemd calls it lingering)
#   start-at-boot  a small unit of its own starts InvokeAI with the computer; golem-studio.service itself
#                  still can't be enabled

SETTINGS=(port gpu-max-vram-mb gpu-max-util start-timeout auto-sync-models stay-on start-at-boot)

conf_key() { local k=${1//-/_}; printf '%s\n' "${k^^}"; }

setting_about() {
  case $1 in
    port) echo "the page's port" ;;
    gpu-max-vram-mb) echo "start refuses when other programs use more graphics memory than this, in MB" ;;
    gpu-max-util) echo "start refuses when the graphics card is busier than this, in %" ;;
    start-timeout) echo "seconds to wait for InvokeAI to answer" ;;
    auto-sync-models) echo "register new model files at each start" ;;
    stay-on) echo "keep running after you log out" ;;
    start-at-boot) echo "start when the computer starts" ;;
  esac
}

setting_value() {
  local key
  case $1 in
    stay-on) if lingering; then echo yes; else echo no; fi ;;
    start-at-boot) if [[ -f $GS_UNIT_DIR/$GS_BOOT_UNIT ]]; then echo yes; else echo no; fi ;;
    auto-sync-models) if (( AUTO_SYNC_MODELS )); then echo yes; else echo no; fi ;;
    *) key=$(conf_key "$1"); printf '%s\n' "${!key}" ;;
  esac
}

# Write one value into golem-studio.conf, keeping its comments. A key that's there twice is changed in both
# places: bash and systemd both take the last one.
conf_write() {  # <KEY> <value>
  local conf=$GS_HOME/config/golem-studio.conf
  mkdir -p "$GS_HOME/config"
  [[ -e $conf ]] || : > "$conf"
  if grep -q "^$1=" "$conf"; then
    sed "s/^$1=.*/$1=$2/" "$conf" > "$conf.part"
  else
    { cat "$conf"; [[ -z $(tail -c1 "$conf") ]] || echo; echo "$1=$2"; } > "$conf.part"
  fi
  mv "$conf.part" "$conf"
}

yes_no() {  # <setting> <value> — prints yes or no
  case ${2,,} in
    yes|on|1|true) echo yes ;;
    no|off|0|false) echo no ;;
    *) die "$1 is yes or no" ;;
  esac
}

whole_number() {  # <setting> <value> <lowest> <highest>
  if [[ ! $2 =~ ^(0|[1-9][0-9]{0,8})$ ]] || (( $2 < $3 || $2 > $4 )); then die "$1 is a whole number from $3 to $4"; fi
}

set_stay_on() {  # yes|no
  local me; me=$(id -un)
  if [[ $1 == yes ]]; then
    lingering && return 0
    loginctl enable-linger "$me" || die "this computer doesn't let you turn that on. Its administrator can: loginctl enable-linger $me"
    lingering || die "the computer didn't keep it; stay-on is still no"
    mkdir -p "$GS_HOME/state"
    touch "$GS_LINGER_OURS"
  else
    [[ ! -f $GS_UNIT_DIR/$GS_BOOT_UNIT ]] || die "start-at-boot needs stay-on. Turn that off first: golem-studio config start-at-boot no"
    lingering || { rm -f "$GS_LINGER_OURS"; return 0; }
    # Something else may depend on it if it was on before Golem Studio asked for it.
    [[ -f $GS_LINGER_OURS ]] || die "this account already stayed on before Golem Studio did that, so it's left alone. To turn it off for everything: loginctl disable-linger $me"
    stop_lingering || die "loginctl could not turn it off"
  fi
}

set_start_at_boot() {  # yes|no
  if [[ $1 == yes ]]; then
    set_stay_on yes
    mkdir -p "$GS_UNIT_DIR"
    cp "$GS_HOME/share/$GS_BOOT_UNIT" "$GS_UNIT_DIR/$GS_BOOT_UNIT" || die "its unit file is missing; run the installer again"
    systemctl --user daemon-reload
    if ! systemctl --user enable "$GS_BOOT_UNIT" >/dev/null 2>&1; then
      remove_boot_unit
      die "systemd could not turn it on; start-at-boot is still no"
    fi
  else
    remove_boot_unit
  fi
}

cmd_config() {
  (( $# <= 2 )) || { usage >&2; exit 64; }
  local name=${1:-} value s known=0
  if [[ -z $name ]]; then
    for s in "${SETTINGS[@]}"; do printf '  %-17s %-7s %s\n' "$s" "$(setting_value "$s")" "$(setting_about "$s")"; done
    printf '\nChange one with: golem-studio config <setting> <value>\n'
    return 0
  fi
  for s in "${SETTINGS[@]}"; do [[ $s == "$name" ]] && known=1; done
  (( known )) || die "there is no setting \"$name\"; golem-studio config lists them"
  if (( $# == 1 )); then setting_value "$name"; return 0; fi

  value=$2
  case $name in
    port)
      whole_number port "$value" 1024 65535
      [[ $value != "$SMOKE_PORT" ]] || die "port $SMOKE_PORT is the one updates are tested on; choose another" ;;
    gpu-max-vram-mb) whole_number "$name" "$value" 0 9999999 ;;
    gpu-max-util) whole_number "$name" "$value" 0 100 ;;
    start-timeout) whole_number "$name" "$value" 10 3600 ;;
    *) value=$(yes_no "$name" "$value") ;;
  esac
  take_lock config
  case $name in
    stay-on) set_stay_on "$value" ;;
    start-at-boot) set_start_at_boot "$value" ;;
    auto-sync-models) conf_write AUTO_SYNC_MODELS "$([[ $value == yes ]] && echo 1 || echo 0)" ;;
    port)
      # The running InvokeAI keeps its port, and every command would look for it on the new one.
      if [[ $value != "$PORT" ]] && unit_active; then die "stop it first (golem-studio stop), then change the port"; fi
      conf_write PORT "$value" ;;
    *) conf_write "$(conf_key "$name")" "$value" ;;
  esac
  load_config
  log "$name: $(setting_value "$name")"
  if [[ $name == start-at-boot && $value == yes ]]; then log "stay-on: yes (it needs that)"; fi
}
