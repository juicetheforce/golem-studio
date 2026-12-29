#!/usr/bin/env bash
# Install local-ig, or upgrade an existing install in place (including migrating a 0.1.x ComfyUI
# install to InvokeAI). Run by the release's self-extracting installer (local-ig-install-<version>.sh),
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
  local uv=$LIG_HOME/bin/uv
  if [[ -x $uv && $("$uv" --version 2>/dev/null) == "uv $UV_VERSION"* ]]; then
    log "uv $UV_VERSION ok"; return 0
  fi
  local tgz=$LIG_HOME/cache/downloads/uv-$UV_VERSION.tar.gz tmp
  download "$UV_URL" "$UV_SHA256" "$tgz"
  tmp=$(mktemp -d)
  tar -xzf "$tgz" -C "$tmp" --strip-components=1
  install -m 755 "$tmp/uv" "$uv"
  rm -rf "$tmp"
  log "installed uv $UV_VERSION"
}

install_files() {
  mkdir -p "$LIG_HOME"/{bin,lib,share,config,releases,cache}
  touch "$LIG_HOME/$LIG_MARKER"
  install -m 755 "$src/bin/local-ig" "$LIG_HOME/bin/local-ig"
  install -m 755 "$src/uninstall.sh" "$LIG_HOME/uninstall.sh"
  install -m 644 "$src/lib/common.sh" "$src/lib/release.sh" "$src/lib/models.sh" "$src/lib/models_sync.py" \
    "$src/lib/update_preview.py" "$LIG_HOME/lib/"
  install -m 755 "$src/lib/invoke-lock.sh" "$LIG_HOME/lib/"
  install -m 644 "$src/desktop/local-ig.svg" "$LIG_HOME/share/local-ig.svg"
  install -m 644 "$src/versions.env" "$src/README.md" "$src/SETUP.md" "$LIG_HOME/"
  # The owner's guides, linked from the README, readable on the rig without the repo.
  mkdir -p "$LIG_HOME/docs"
  install -m 644 "$src"/docs/{FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS}.md "$LIG_HOME/docs/"
  echo "$LOCAL_IG_VERSION" > "$LIG_HOME/VERSION"

  # Config: written only if absent, so edits survive re-installs and upgrades.
  [[ -e $LIG_HOME/config/local-ig.conf ]] \
    || install -m 644 "$src/config/local-ig.conf.default" "$LIG_HOME/config/local-ig.conf"
  mkdir -p "$LIG_INVOKE_ROOT"
  [[ -e $LIG_INVOKE_ROOT/invokeai.yaml ]] \
    || install -m 644 "$src/config/invokeai.yaml.in" "$LIG_INVOKE_ROOT/invokeai.yaml"

  local d
  for d in "${LIG_MODEL_DIRS[@]}"; do mkdir -p "$LIG_MODELS/$d"; done
  mkdir -p "$LIG_INVOKE_MODELS" "$LIG_OUTPUT"
}

# 0.1.x → 0.2.0: once InvokeAI is current, remove the ComfyUI engine and move ComfyUI's own user
# data (settings, workflows, database) aside. Models and images are not touched. Safe to re-run.
migrate_from_comfyui() {
  local d removed=0 moved=0
  for d in "$LIG_HOME"/releases/*/; do
    [[ -d $d ]] || continue
    if [[ $(release_engine "releases/$(basename "$d")") == comfyui ]]; then
      rm -rf "${d:?}"; removed=1
    fi
  done
  # A dangling previous link (it pointed at ComfyUI) can't be rolled back to.
  [[ -e $LIG_HOME/previous ]] || rm -f "$LIG_HOME/previous"
  rm -f "$LIG_HOME"/backups/comfyui.db.*
  rm -rf "$LIG_HOME/config/extra_model_paths.yaml" "$LIG_HOME/input" "$LIG_HOME/temp"
  if compgen -G "$LIG_HOME/python/cpython-3.13*" >/dev/null; then
    uv_env
    "$LIG_HOME/bin/uv" python uninstall 3.13 >/dev/null 2>&1 || true
  fi

  # ComfyUI kept its user data directly in ~/local-ig-user; InvokeAI's lives in invokeai/.
  local legacy=$LIG_USER/comfyui-legacy item name
  for item in "$LIG_USER"/* "$LIG_USER"/.[!.]*; do
    [[ -e $item ]] || continue
    name=$(basename "$item")
    [[ $name == invokeai || $name == comfyui-legacy ]] && continue
    mkdir -p "$legacy"
    if [[ -e $legacy/$name ]]; then mv "$item" "$legacy/$name.$(date +%Y%m%d%H%M%S)"
    else mv "$item" "$legacy/"; fi
    moved=1
  done
  (( removed )) && log "removed the ComfyUI engine"
  (( moved )) && log "moved ComfyUI's settings, workflows and database to $legacy"
  return 0
}

# The Local IG app: its own venv (PySide6 from lock/admin.txt, hashes checked), rebuilt only when
# that lock changes; its code; and the Phosphor icon font. Engine updates and rollbacks never
# touch it.
install_app() {
  local admin=$LIG_HOME/admin lock=$src/lock/admin.txt sha
  uv_env
  "$LIG_HOME/bin/uv" python install --no-bin "$ADMIN_PYTHON_VERSION"
  sha=$(sha256sum "$lock" | cut -c1-64)
  if [[ -x $admin/.venv/bin/python && $(cat "$admin/.lock-sha" 2>/dev/null) == "$sha" ]]; then
    log "the app's packages are up to date"
  else
    rm -rf "$admin/.venv"
    mkdir -p "$admin"
    "$LIG_HOME/bin/uv" venv --quiet --python "$ADMIN_PYTHON_VERSION" "$admin/.venv"
    "$LIG_HOME/bin/uv" pip sync --require-hashes --python "$admin/.venv/bin/python" "$lock"
    echo "$sha" > "$admin/.lock-sha"
    log "installed the app's packages (PySide6, with its own Qt)"
  fi
  rm -rf "$admin/app"
  mkdir -p "$admin/app"
  cp -R "$src/app/local_ig_admin" "$src/app/qml" "$admin/app/"
  find "$admin/app" -name __pycache__ -prune -exec rm -rf {} +

  if [[ ! -f $admin/fonts/.phosphor-$PHOSPHOR_VERSION ]]; then
    local tgz=$LIG_HOME/cache/downloads/phosphor-$PHOSPHOR_VERSION.tgz tmp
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

fill() {  # <template> — replace @LIG_*@ placeholders with this install's paths
  sed -e "s|@LIG_HOME@|$LIG_HOME|g" -e "s|@LIG_USER@|$LIG_USER|g" -e "s|@LIG_OUTPUT@|$LIG_OUTPUT|g" \
      -e "s|@LIG_MODELS@|$LIG_MODELS|g" "$1"
}

install_integration() {
  mkdir -p "$LIG_UNIT_DIR" "$LIG_APPS_DIR" "$(dirname "$LIG_BIN_LINK")"
  fill "$src/systemd/local-ig.service" > "$LIG_UNIT_DIR/$LIG_UNIT"
  fill "$src/desktop/local-ig.desktop.in" > "$LIG_APPS_DIR/local-ig.desktop"
  if [[ -e $LIG_BIN_LINK && ! -L $LIG_BIN_LINK ]]; then
    warn "$LIG_BIN_LINK exists and is not a symlink; left alone. Use $LIG_HOME/bin/local-ig"
  else
    ln -sfn "$LIG_HOME/bin/local-ig" "$LIG_BIN_LINK"
  fi
  systemctl --user daemon-reload
  # Never enabled: the unit has no [Install] section. Double-check nothing enabled it anyway.
  [[ $(systemctl --user is-enabled "$LIG_UNIT" 2>/dev/null || true) != enabled ]] \
    || warn "$LIG_UNIT is enabled; it should not be. Run: systemctl --user disable $LIG_UNIT"
}

main() {
  step "Checking the system"
  preflight

  local was_on=0 upgrading=0 app_was=""
  if [[ -f $LIG_HOME/$LIG_MARKER ]]; then
    upgrading=1
    # The app quits on SIGTERM without touching the service; it's started again at the end.
    app_was=$(stop_app)
    [[ -n $app_was ]] && log "closed the Local IG app for the upgrade"
    if unit_active; then
      was_on=1
      step "Stopping the running service for the upgrade"
      "$LIG_HOME/bin/local-ig" stop
    fi
    step "Upgrading local-ig $(cat "$LIG_HOME/VERSION" 2>/dev/null || echo '?') → $LOCAL_IG_VERSION in $LIG_HOME"
  else
    step "Installing local-ig $LOCAL_IG_VERSION into $LIG_HOME"
  fi
  mkdir -p "$LIG_HOME"
  install_files
  load_config
  ensure_uv

  local lock=$src/lock/invokeai-$INVOKE_VERSION.txt id cur cur_engine cur_version
  id=$(release_id_for "$INVOKE_VERSION" "$lock")
  cur=$(release_target current)
  cur_engine=$(release_engine "$cur")
  cur_version=$(release_version "$cur")
  if [[ $cur == "releases/$id" ]]; then
    step "InvokeAI $INVOKE_VERSION is already the current release"
  elif [[ $cur_engine == invokeai ]] && { version_lt "$INVOKE_VERSION" "$cur_version" ||
       { [[ $INVOKE_VERSION == "$cur_version" ]] && [[ $(release_info "$cur" SOURCE) == update ]]; }; }; then
    # Never downgrade what `local-ig update` installed.
    step "Keeping InvokeAI $cur_version (from local-ig update; this installer's tested version is $INVOKE_VERSION)"
  else
    step "Building InvokeAI $INVOKE_VERSION ($id)${cur:+ next to the current $cur_engine $cur_version}"
    build_and_test "$id" "$lock" installer "$INVOKE_VERSION" "$PYTHON_VERSION" \
      || die "InvokeAI $INVOKE_VERSION $BUILD_FAILURE; nothing was switched (current: ${cur_version:-none})"
    switch_release "$id"
    log "current release: $id"
  fi
  if [[ $cur_engine == comfyui ]]; then
    step "Migrating from ComfyUI"
    migrate_from_comfyui
  fi

  step "Installing the Local IG app"
  install_app

  step "Installing the service, launcher and command"
  install_integration

  if (( was_on )); then
    step "Starting InvokeAI again"
    "$LIG_HOME/bin/local-ig" start --force || true
  fi
  if [[ -n $app_was ]]; then
    local hidden=(); [[ $app_was == hidden ]] && hidden=(--hidden)
    setsid -f "$LIG_HOME/bin/local-ig" app "${hidden[@]}" </dev/null >/dev/null 2>&1 || true
    log "opened the Local IG app again"
  fi

  cat <<EOF

Done. local-ig $LOCAL_IG_VERSION$( (( upgrading )) && echo " (upgraded)"), InvokeAI $(release_version "$(release_target current)").

  Everything:   the "Local IG" app (app launcher, or the Stream Deck): start, stop, updates,
                verify, models, rollback, uninstall
  Laptop:       http://10.10.51.45:$PORT
  Your models:  $LIG_MODELS (registered with InvokeAI in place at each start)
  Images:       $LIG_OUTPUT/images
EOF
}

main "$@"
