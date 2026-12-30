#!/usr/bin/env bash
# Install golem-studio, or upgrade an existing install in place.
# Run by the release's self-extracting installer (golem-studio-install-<version>.sh),
# which unpacks this repo's files to a temp dir.
# Safe to re-run: finished steps are skipped, and config, models, images, workflows and settings
# are never deleted. Downloads uv from its public release (checksum verified), Python via uv, and
# InvokeAI with its Python packages from the lock file (hashes verified).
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
    "$src/lib/update_preview.py" "$src/lib/studio_server.py" "$src/lib/studio_pick.py" "$GS_HOME/lib/"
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
  install -m 644 "$src/versions.env" "$src/README.md" "$src/SETUP.md" "$GS_HOME/"
  # The owner's guides, linked from the README, readable on the rig without the repo.
  mkdir -p "$GS_HOME/docs"
  install -m 644 "$src"/docs/{STUDIO,FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS}.md "$GS_HOME/docs/"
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
# touch it.
install_app() {
  local admin=$GS_HOME/admin lock=$src/lock/admin.txt sha
  uv_env
  "$GS_HOME/bin/uv" python install --no-bin "$ADMIN_PYTHON_VERSION"
  sha=$(sha256sum "$lock" | cut -c1-64)
  if [[ -x $admin/.venv/bin/python && $(cat "$admin/.lock-sha" 2>/dev/null) == "$sha" ]]; then
    log "the app's packages are up to date"
  else
    rm -rf "$admin/.venv"
    mkdir -p "$admin"
    "$GS_HOME/bin/uv" venv --quiet --python "$ADMIN_PYTHON_VERSION" "$admin/.venv"
    "$GS_HOME/bin/uv" pip sync --require-hashes --python "$admin/.venv/bin/python" "$lock"
    echo "$sha" > "$admin/.lock-sha"
    log "installed the app's packages (PySide6, with its own Qt)"
  fi
  rm -rf "$admin/app"
  mkdir -p "$admin/app"
  cp -R "$src/app/golem_studio_admin" "$src/app/qml" "$admin/app/"
  find "$admin/app" -name __pycache__ -prune -exec rm -rf {} +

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

fill() {  # <template> — replace @GS_*@ placeholders with this install's paths
  sed -e "s|@GS_HOME@|$GS_HOME|g" -e "s|@GS_USER@|$GS_USER|g" -e "s|@GS_OUTPUT@|$GS_OUTPUT|g" \
      -e "s|@GS_MODELS@|$GS_MODELS|g" -e "s|@APP_ICON@|$app_icon|g" "$1"
}

install_integration() {
  mkdir -p "$GS_UNIT_DIR" "$GS_APPS_DIR" "$(dirname "$GS_BIN_LINK")"
  fill "$src/systemd/golem-studio.service" > "$GS_UNIT_DIR/$GS_UNIT"
  # Written beside it and moved into place: KDE rereads its launcher only when the folder's own date
  # changes (KSycoca), which writing over the old file doesn't do, and the launcher kept the old icon.
  fill "$src/desktop/golem-studio.desktop.in" > "$GS_APPS_DIR/.golem-studio.desktop.new"
  mv -f "$GS_APPS_DIR/.golem-studio.desktop.new" "$GS_APPS_DIR/golem-studio.desktop"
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

main() {
  step "Checking the system"
  preflight

  local was_on=0 upgrading=0 app_was=""
  if [[ -f $GS_HOME/$GS_MARKER ]]; then
    upgrading=1
    # The app quits on SIGTERM without touching the service; it's started again at the end.
    app_was=$(stop_app)
    [[ -n $app_was ]] && log "closed the Golem Studio app for the upgrade"
    if unit_active; then
      was_on=1
      step "Stopping the running service for the upgrade"
      "$GS_HOME/bin/golem-studio" stop
    fi
    step "Upgrading golem-studio $(cat "$GS_HOME/VERSION" 2>/dev/null || echo '?') → $GOLEM_STUDIO_VERSION in $GS_HOME"
  else
    step "Installing golem-studio $GOLEM_STUDIO_VERSION into $GS_HOME"
  fi
  mkdir -p "$GS_HOME"
  install_files
  load_config
  ensure_uv

  local lock=$src/lock/invokeai-$INVOKE_VERSION.txt id cur cur_version
  id=$(release_id_for "$INVOKE_VERSION" "$lock")
  cur=$(release_target current)
  cur_version=$(release_version "$cur")
  if [[ $cur == "releases/$id" ]]; then
    step "InvokeAI $INVOKE_VERSION is already the current release"
  elif [[ -n $cur ]] && { version_lt "$INVOKE_VERSION" "$cur_version" ||
       { [[ $INVOKE_VERSION == "$cur_version" ]] && [[ $(release_info "$cur" SOURCE) == update ]]; }; }; then
    # Never downgrade what `golem-studio update` installed.
    step "Keeping InvokeAI $cur_version (from golem-studio update; this installer's tested version is $INVOKE_VERSION)"
  else
    step "Building InvokeAI $INVOKE_VERSION ($id)${cur:+ next to the current InvokeAI $cur_version}"
    build_and_test "$id" "$lock" installer "$INVOKE_VERSION" "$PYTHON_VERSION" \
      || die "InvokeAI $INVOKE_VERSION $BUILD_FAILURE; nothing was switched (current: ${cur_version:-none})"
    switch_release "$id"
    log "current release: $id"
  fi

  step "Installing the Golem Studio app"
  install_app

  step "Installing the service, launcher and command"
  install_integration

  if (( was_on )); then
    step "Starting InvokeAI again"
    "$GS_HOME/bin/golem-studio" start --force || true
  fi
  if [[ -n $app_was ]]; then
    local hidden=(); [[ $app_was == hidden ]] && hidden=(--hidden)
    setsid -f "$GS_HOME/bin/golem-studio" app "${hidden[@]}" </dev/null >/dev/null 2>&1 || true
    log "opened the Golem Studio app again"
  fi

  cat <<EOF

Done. golem-studio $GOLEM_STUDIO_VERSION$( (( upgrading )) && echo " (upgraded)"), InvokeAI $(release_version "$(release_target current)").

  Everything:   the "Golem Studio" app (app launcher, or the Stream Deck): start, stop, updates,
                verify, models, rollback, uninstall
  Laptop:       http://10.10.51.45:$PORT/studio/
  Your models:  $GS_MODELS (registered with InvokeAI in place at each start)
  Images:       $GS_OUTPUT/images
EOF
}

main "$@"
