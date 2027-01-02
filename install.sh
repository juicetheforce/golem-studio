#!/usr/bin/env bash
# Install golem-studio, or upgrade an existing install in place.
# Run by the release's self-extracting installer (golem-studio-install-<version>.sh),
# which unpacks this repo's files to a temp dir.
# Safe to re-run: finished steps are skipped, and config, models, images, workflows and settings
# are never deleted. Downloads uv from its public release (checksum verified), Python via uv, and
# InvokeAI with its Python packages from the lock file (hashes verified).
# GOLEM_STUDIO_APP=no leaves out the desktop app and its launcher, and yes adds them (the installer's --no-app
# and --app). Empty keeps what was chosen before; the app is there unless someone left it out.
set -euo pipefail

src=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
# shellcheck source=lib/common.sh
source "$src/lib/common.sh"
# shellcheck source=lib/release.sh
source "$src/lib/release.sh"
# shellcheck source=versions.env
source "$src/versions.env"

step() { printf '\n==> %s\n' "$*"; }

preflight() {
  (( EUID != 0 )) || die "run install.sh as your normal user, not as root or with sudo"
  local c
  for c in curl tar sha256sum systemctl systemd-run flock nvidia-smi; do
    command -v "$c" >/dev/null 2>&1 || die "required command not found: $c"
  done
  # A service needs this account's own systemd, which su and sudo don't start.
  systemctl --user show-environment >/dev/null 2>&1 \
    || die "can't reach your account's systemd. Sign in as this user directly or over SSH, not with su or sudo"
  # InvokeAI's OpenCV needs these two from the system. Every desktop has them, a server often doesn't, and
  # without them InvokeAI only fails after several GB of downloads.
  local libs lib
  libs=$(PATH=$PATH:/usr/sbin:/sbin ldconfig -p 2>/dev/null || true)
  if [[ -n $libs ]]; then
    for lib in libGL.so.1 libgthread-2.0.so.0; do
      [[ $libs == *"$lib "* ]] || die "InvokeAI needs the system library $lib, which isn't installed here. To add it:
  Fedora:          sudo dnf install mesa-libGL glib2
  Ubuntu, Debian:  sudo apt install libgl1 libglib2.0-0
Then run this again."
    done
  fi
  local driver
  driver=$(driver_version)
  [[ -n $driver ]] || die "nvidia-smi failed; is the NVIDIA driver loaded?"
  (( ${driver%%.*} >= MIN_DRIVER_MAJOR )) \
    || die "NVIDIA driver $driver is too old; PyTorch $TORCH_BACKEND needs >= $MIN_DRIVER_MAJOR"
  log "NVIDIA driver $driver ok"
}

ensure_uv() {
  local uv=$GS_HOME/bin/uv
  if [[ -x $uv && $("$uv" --version 2>/dev/null) == "uv $UV_VERSION"* ]]; then
    log "uv $UV_VERSION ok"; return 0
  fi
  local tgz=$GS_HOME/cache/downloads/uv-$UV_VERSION.tar.gz tmp
  download "$UV_URL" "$UV_SHA256" "$tgz"
  tmp=$(mktemp -d)
  tar -xzf "$tgz" -C "$tmp" --strip-components=1
  install -m 755 "$tmp/uv" "$uv"
  rm -rf "$tmp"
  log "installed uv $UV_VERSION"
}

install_files() {
  mkdir -p "$GS_HOME"/{bin,lib,share,config,releases,cache}
  touch "$GS_HOME/$GS_MARKER"
  install -m 755 "$src/bin/golem-studio" "$GS_HOME/bin/golem-studio"
  install -m 755 "$src/uninstall.sh" "$GS_HOME/uninstall.sh"
  install -m 644 "$src/lib/common.sh" "$src/lib/release.sh" "$src/lib/models.sh" "$src/lib/models_sync.py" \
    "$src/lib/settings.sh" "$src/lib/model_sets.py" "$src/lib/follow_job.py" \
    "$src/lib/update_preview.py" "$src/lib/studio_update.py" "$src/lib/studio_server.py" "$src/lib/studio_pick.py" "$GS_HOME/lib/"
  rm -rf "${GS_HOME:?}/web"                 # our own page; only this repo's files
  cp -R "$src/web" "$GS_HOME/web"
  install -m 755 "$src/lib/invoke-lock.sh" "$GS_HOME/lib/"
  install -m 644 "$src/desktop/golem-studio.svg" "$GS_HOME/share/golem-studio.svg"
  # The launcher names a copy with the picture's checksum in its name: a desktop can keep showing the
  # old picture for a file name it already knows, so a changed icon needs a new name.
  local sum
  sum=$(sha256sum "$src/desktop/golem-studio.svg" | cut -c1-8)
  rm -f "$GS_HOME"/share/golem-studio-*.svg
  app_icon=$GS_HOME/share/golem-studio-$sum.svg
  install -m 644 "$src/desktop/golem-studio.svg" "$app_icon"
  install -m 644 "$src/versions.env" "$src/README.md" "$src/SETUP.md" "$src/CHANGES.md" "$src/LICENSE" "$GS_HOME/"
  # The guides, linked from the README, readable on the host without the repo.
  mkdir -p "$GS_HOME/docs"
  install -m 644 "$src"/docs/{STUDIO,FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS,NO-DESKTOP}.md "$GS_HOME/docs/"
  echo "$GOLEM_STUDIO_VERSION" > "$GS_HOME/VERSION"

  # Config: written only if absent, so edits survive re-installs and upgrades.
  [[ -e $GS_HOME/config/golem-studio.conf ]] \
    || install -m 644 "$src/config/golem-studio.conf.default" "$GS_HOME/config/golem-studio.conf"
  mkdir -p "$GS_INVOKE_ROOT"
  [[ -e $GS_INVOKE_ROOT/invokeai.yaml ]] \
    || install -m 644 "$src/config/invokeai.yaml.in" "$GS_INVOKE_ROOT/invokeai.yaml"

  local d
  for d in "${GS_MODEL_DIRS[@]}"; do mkdir -p "$GS_MODELS/$d"; done
  mkdir -p "$GS_INVOKE_MODELS" "$GS_OUTPUT"
}

# The Golem Studio app: its own venv (PySide6 from lock/admin.txt, hashes checked), rebuilt only when
# that lock changes; its code; and the Phosphor icon font. Engine updates and rollbacks never
# touch it. prepare_app does the downloading, beside the app that's still running; install_app swaps
# it in once that app is closed.
prepare_app() {
  local admin=$GS_HOME/admin lock=$src/lock/admin.txt sha new=$GS_HOME/admin/.venv.new
  uv_env
  "$GS_HOME/bin/uv" python install --no-bin "$ADMIN_PYTHON_VERSION"
  sha=$(sha256sum "$lock" | cut -c1-64)
  if [[ -x $admin/.venv/bin/python && $(cat "$admin/.lock-sha" 2>/dev/null) == "$sha" ]]; then
    log "the app's packages are up to date"
    rm -rf "$new"
  else
    rm -rf "$new"
    mkdir -p "$admin"
    "$GS_HOME/bin/uv" venv --quiet --python "$ADMIN_PYTHON_VERSION" "$new"
    "$GS_HOME/bin/uv" pip sync --require-hashes --python "$new/bin/python" "$lock"
    echo "$sha" > "$new/.lock-sha"
    log "downloaded the app's packages (PySide6, with its own Qt)"
  fi

  if [[ ! -f $admin/fonts/.phosphor-$PHOSPHOR_VERSION ]]; then
    local tgz=$GS_HOME/cache/downloads/phosphor-$PHOSPHOR_VERSION.tgz tmp
    download "$PHOSPHOR_URL" "$PHOSPHOR_SHA256" "$tgz"
    tmp=$(mktemp -d)
    tar -xzf "$tgz" -C "$tmp" package/src/regular/Phosphor.ttf package/src/fill/Phosphor-Fill.ttf package/LICENSE
    mkdir -p "$admin/fonts"
    install -m 644 "$tmp/package/src/regular/Phosphor.ttf" "$tmp/package/src/fill/Phosphor-Fill.ttf" "$admin/fonts/"
    install -m 644 "$tmp/package/LICENSE" "$admin/fonts/Phosphor-LICENSE"
    rm -rf "$tmp"
    rm -f "$admin"/fonts/.phosphor-*; touch "$admin/fonts/.phosphor-$PHOSPHOR_VERSION"
    log "installed the Phosphor icon font $PHOSPHOR_VERSION"
  fi
}

install_app() {
  local admin=$GS_HOME/admin
  if [[ -f $admin/.venv.new/.lock-sha ]]; then
    # Moving it is fine: the app only ever runs its python directly, never its scripts.
    rm -rf "$admin/.venv"
    mv "$admin/.venv.new" "$admin/.venv"
    mv "$admin/.venv/.lock-sha" "$admin/.lock-sha"
  fi
  rm -rf "$admin/app" "$GS_NO_APP"
  mkdir -p "$admin/app"
  cp -R "$src/app/golem_studio_admin" "$src/app/qml" "$admin/app/"
  find "$admin/app" -name __pycache__ -prune -exec rm -rf {} +
}

# Without the app: none of it stays behind from an earlier install that had it.
leave_out_app() {
  mkdir -p "$GS_HOME/state"
  touch "$GS_NO_APP"
  rm -rf "${GS_HOME:?}/admin"
  rm -f "$GS_APPS_DIR/golem-studio.desktop"
}

fill() {  # <template> — replace @GS_*@ placeholders with this install's paths
  sed -e "s|@GS_HOME@|$GS_HOME|g" -e "s|@GS_USER@|$GS_USER|g" -e "s|@GS_OUTPUT@|$GS_OUTPUT|g" \
      -e "s|@GS_MODELS@|$GS_MODELS|g" -e "s|@APP_ICON@|$app_icon|g" "$1"
}

install_integration() {
  mkdir -p "$GS_UNIT_DIR" "$(dirname "$GS_BIN_LINK")"
  fill "$src/systemd/golem-studio.service" > "$GS_UNIT_DIR/$GS_UNIT"
  # Only kept ready here. `golem-studio config start-at-boot yes` is what puts it in place.
  fill "$src/systemd/$GS_BOOT_UNIT" > "$GS_HOME/share/$GS_BOOT_UNIT"
  if [[ -f $GS_UNIT_DIR/$GS_BOOT_UNIT ]]; then cp "$GS_HOME/share/$GS_BOOT_UNIT" "$GS_UNIT_DIR/$GS_BOOT_UNIT"; fi
  if (( with_app )); then
    # Written beside it and moved into place: KDE rereads its launcher only when the folder's own date
    # changes (KSycoca), which writing over the old file doesn't do, and the launcher kept the old icon.
    mkdir -p "$GS_APPS_DIR"
    fill "$src/desktop/golem-studio.desktop.in" > "$GS_APPS_DIR/.golem-studio.desktop.new"
    mv -f "$GS_APPS_DIR/.golem-studio.desktop.new" "$GS_APPS_DIR/golem-studio.desktop"
  fi
  if [[ -e $GS_BIN_LINK && ! -L $GS_BIN_LINK ]]; then
    warn "$GS_BIN_LINK exists and is not a symlink; left alone. Use $GS_HOME/bin/golem-studio"
  else
    ln -sfn "$GS_HOME/bin/golem-studio" "$GS_BIN_LINK"
  fi
  systemctl --user daemon-reload
  # Never enabled: the unit has no [Install] section. Double-check nothing enabled it anyway.
  [[ $(systemctl --user is-enabled "$GS_UNIT" 2>/dev/null || true) != enabled ]] \
    || warn "$GS_UNIT is enabled; it should not be. Run: systemctl --user disable $GS_UNIT"
}

# The installed golem-studio, for the stop and the start. When `golem-studio update` runs this
# installer with --events, its lines are passed on, except its "done": the update isn't over yet.
studio() {
  if (( EVENTS )); then
    env -u GOLEM_STUDIO_JOB_EXIT "$GS_HOME/bin/golem-studio" "$@" | sed '/^{"event":"done"/d'
  else
    "$GS_HOME/bin/golem-studio" "$@"
  fi
}

# Keep this installer, and the one of the version it replaces, for Rollback. Nothing else is kept.
keep_installers() {  # <version replaced, or empty> <InvokeAI release that version ran, releases/id>
  local was=$1 engine=$2 dir=$GS_HOME/installers f keep
  local self=$dir/golem-studio-install-$GOLEM_STUDIO_VERSION.sh
  mkdir -p "$dir" "$GS_HOME/state"
  if [[ -f ${GOLEM_STUDIO_INSTALLER:-} && ! $GOLEM_STUDIO_INSTALLER -ef $self ]]; then
    cp "$GOLEM_STUDIO_INSTALLER" "$self.part" && mv "$self.part" "$self"
  fi
  if [[ -n $was && $was != "$GOLEM_STUDIO_VERSION" ]]; then
    rm -f "$GS_BEFORE"
    if [[ -f $dir/golem-studio-install-$was.sh ]]; then
      printf 'VERSION=%s\nRELEASE=%s\n' "$was" "$engine" > "$GS_BEFORE"
    fi
  fi
  keep=$(before VERSION)
  for f in "$dir"/*; do
    [[ $f == "$self" || $f == "$dir/golem-studio-install-$keep.sh" ]] || rm -f "$f"
  done
}

main() {
  with_app=1                                  # global: install_integration reads it
  case ${GOLEM_STUDIO_APP:-} in
    no) with_app=0 ;;
    yes) ;;
    *) [[ ! -f $GS_NO_APP ]] || with_app=0 ;;
  esac

  step "Checking the system"
  preflight

  local was="" was_on=0 upgrading=0 app_was=""
  if [[ -f $GS_HOME/$GS_MARKER ]]; then
    upgrading=1
    was=$(cat "$GS_HOME/VERSION" 2>/dev/null || true)
    step "Upgrading golem-studio ${was:-?} → $GOLEM_STUDIO_VERSION in $GS_HOME"
  else
    step "Installing golem-studio $GOLEM_STUDIO_VERSION into $GS_HOME"
  fi

  # First everything that can fail or takes long, beside what's installed: InvokeAI and the app keep
  # running, and if a download or a test fails, nothing has changed.
  mkdir -p "$GS_HOME"/{bin,cache,releases}
  touch "$GS_HOME/$GS_MARKER"
  load_config
  ensure_uv

  local lock=$src/lock/invokeai-$INVOKE_VERSION.txt id cur cur_version engine=keep
  local back=${GOLEM_STUDIO_BACK_TO:-}      # set by `golem-studio rollback`: the InvokeAI to go back to
  id=$(release_id_for "$INVOKE_VERSION" "$lock")
  cur=$(release_target current)
  cur_version=$(release_version "$cur")
  if [[ -n $back ]]; then
    if [[ $back != "$cur" && $back == "$(release_target previous)" && -d $GS_HOME/$back ]]; then engine=back; fi
  elif [[ $cur == "releases/$id" ]]; then
    step "InvokeAI $INVOKE_VERSION is already the current release"
  elif [[ -n $cur ]] && { version_lt "$INVOKE_VERSION" "$cur_version" ||
       { [[ $INVOKE_VERSION == "$cur_version" ]] && [[ $(release_info "$cur" SOURCE) == update ]]; }; }; then
    # Never downgrade what `golem-studio update --invoke` installed.
    step "Keeping InvokeAI $cur_version (from golem-studio update; this installer's tested version is $INVOKE_VERSION)"
  else
    step "Building InvokeAI $INVOKE_VERSION ($id)${cur:+ next to the current InvokeAI $cur_version}"
    # Tested with the page and server this installer brings, not the ones already installed.
    # shellcheck disable=SC2034  # read by smoke_test
    STUDIO_SERVER=$src/lib/studio_server.py
    build_and_test "$id" "$lock" installer "$INVOKE_VERSION" "$PYTHON_VERSION" \
      || die "InvokeAI $INVOKE_VERSION $BUILD_FAILURE; nothing was switched (current: ${cur_version:-none})"
    engine=new
  fi

  if (( with_app )); then
    step "Getting the Golem Studio app ready"
    prepare_app
  fi

  # Then the switch. Stopping can wait for Invoke's queue, so the app stays open until that's done.
  if (( upgrading )); then
    if unit_active; then
      was_on=1
      step "Stopping the running service for the upgrade"
      ev_step stop 4 5 "Waiting for InvokeAI to finish, then stopping it"
      local rc=0 stop_opts=()
      read -ra stop_opts <<<"${GOLEM_STUDIO_STOP_OPTS:-}"
      studio stop "${stop_opts[@]}" || rc=$?
      if (( rc == 3 )); then log "The stop was withdrawn; golem-studio stays on ${was:-this version}."; exit 3; fi
      (( rc == 0 )) || die "InvokeAI could not be stopped; nothing was switched"
    fi
    # The app quits on SIGTERM without touching the service; it's started again at the end.
    app_was=$(stop_app)
    [[ -n $app_was ]] && log "closed the Golem Studio app for the upgrade"
  fi
  ev_step switch 5 5 "Switching to Golem Studio $GOLEM_STUDIO_VERSION"

  if (( with_app )); then step "Installing the files, the app, the service, launcher and command"
  else step "Installing the files, the service and the command, without the desktop app"; fi
  install_files
  if (( with_app )); then install_app; else leave_out_app; fi
  case $engine in
    new) switch_release "$id"; log "current release: $id" ;;
    back) rollback_release ;;
  esac
  install_integration
  keep_installers "$was" "$cur"

  # The app first, so it can show the rest; then InvokeAI, which takes a moment to answer.
  if [[ -n $app_was ]] && (( with_app )); then
    local hidden=(); [[ $app_was == hidden ]] && hidden=(--hidden)
    # Without this update's lock (fd 9) and settings: the app outlives it.
    env -u GOLEM_STUDIO_LOCK_HELD -u GOLEM_STUDIO_JOB_EXIT -u GOLEM_STUDIO_INSTALLER -u GOLEM_STUDIO_STOP_OPTS \
      -u GOLEM_STUDIO_BACK_TO -u EVENTS \
      setsid -f "$GS_HOME/bin/golem-studio" app "${hidden[@]}" </dev/null 9>&- >/dev/null 2>&1 || true
    log "opened the Golem Studio app again"
  fi
  if (( was_on )); then
    step "Starting InvokeAI again"
    studio start --force || true
  fi

  # The settings as they are now: the ones above were read before the files were installed.
  load_config
  if (( ! with_app )); then
    local gs=golem-studio
    [[ $(command -v golem-studio 2>/dev/null || true) -ef $GS_HOME/bin/golem-studio ]] || gs=$GS_BIN_LINK
    cat <<EOF

Done. golem-studio $GOLEM_STUDIO_VERSION$( (( upgrading )) && echo " (upgraded)"), InvokeAI $(release_version "$(release_target current)"), without the desktop app.

  Start it:           $gs start
  Get the models:     $gs models sign-in, then $gs models download all
  After logging out:  $gs config stay-on yes keeps it running
  Everything else:    $gs --help, or $GS_HOME/docs/NO-DESKTOP.md

Once it's on, open the studio page in a browser:
$(addresses)

It has no sign-in, so anyone who can reach that address can use it. Keep it on a home network.
EOF
    return 0
  fi

  local ip; ip=$(lan_ip || true); ip=${ip:-<address>}
  cat <<EOF

Done. golem-studio $GOLEM_STUDIO_VERSION$( (( upgrading )) && echo " (upgraded)"), InvokeAI $(release_version "$(release_target current)").

  Everything:   the "Golem Studio" app (app launcher): start, stop, updates,
                verify, models, rollback, uninstall
  Elsewhere:    http://$ip:$PORT/studio/ (from another computer, while it's on)
  Your models:  $GS_MODELS (registered with InvokeAI in place at each start)
  Images:       $GS_OUTPUT/images
EOF
}

main "$@"
