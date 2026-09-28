#!/usr/bin/env bash
# Install local-ig, or upgrade an existing install in place. Run by the release's self-extracting
# installer (local-ig-install-<version>.sh), which unpacks this repo's files to a temp dir.
# Safe to re-run: finished steps are skipped, and config, models, images, workflows and settings
# are never touched. Downloads the tested ComfyUI, uv and Python from their public sources
# (checksums verified) and the Python packages from the lock file.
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
  driver=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>/dev/null | head -1) \
    || die "nvidia-smi failed; is the NVIDIA driver loaded?"
  (( ${driver%%.*} >= MIN_DRIVER_MAJOR )) \
    || die "NVIDIA driver $driver is too old; CUDA $TORCH_BACKEND needs >= $MIN_DRIVER_MAJOR"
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
  mkdir -p "$LIG_HOME"/{bin,lib,share,config,input,temp,releases,cache}
  touch "$LIG_HOME/$LIG_MARKER"
  install -m 755 "$src/bin/local-ig" "$LIG_HOME/bin/local-ig"
  install -m 755 "$src/uninstall.sh" "$LIG_HOME/uninstall.sh"
  install -m 644 "$src/lib/common.sh" "$src/lib/release.sh" "$LIG_HOME/lib/"
  install -m 644 "$src/desktop/local-ig.svg" "$LIG_HOME/share/local-ig.svg"
  install -m 644 "$src/versions.env" "$src/README.md" "$src/SETUP.md" "$LIG_HOME/"
  echo "$LOCAL_IG_VERSION" > "$LIG_HOME/VERSION"

  # Config: written only if absent, so edits survive re-installs and updates.
  [[ -e $LIG_HOME/config/local-ig.conf ]] \
    || install -m 644 "$src/config/local-ig.conf.default" "$LIG_HOME/config/local-ig.conf"
  [[ -e $LIG_HOME/config/extra_model_paths.yaml ]] \
    || sed "s|@MODELS@|$LIG_MODELS|" "$src/config/extra_model_paths.yaml.in" > "$LIG_HOME/config/extra_model_paths.yaml"

  local d
  for d in "${LIG_MODEL_DIRS[@]}"; do mkdir -p "$LIG_MODELS/$d"; done
  mkdir -p "$LIG_USER" "$LIG_OUTPUT"
}

fill() {  # <template> — replace @LIG_*@ placeholders with this install's paths
  sed -e "s|@LIG_HOME@|$LIG_HOME|g" -e "s|@LIG_USER@|$LIG_USER|g" -e "s|@LIG_OUTPUT@|$LIG_OUTPUT|g" "$1"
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

  local was_on=0 upgrading=0
  if [[ -f $LIG_HOME/$LIG_MARKER ]]; then
    upgrading=1
    if unit_active; then
      was_on=1
      step "Stopping ComfyUI for the upgrade"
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

  local lock=$src/lock/requirements-$COMFY_TAG.txt id cur cur_tag
  id=$(release_id_for "$COMFY_TAG" "$lock")
  cur=$(release_target current)
  cur_tag=$(release_tag "$cur")
  if [[ $cur == "releases/$id" ]]; then
    step "ComfyUI $COMFY_TAG is already the current release"
  elif [[ -n $cur_tag ]] && { version_lt "$COMFY_TAG" "$cur_tag" ||
       { [[ $COMFY_TAG == "$cur_tag" ]] && [[ $(release_info "$cur" SOURCE) == update ]]; }; }; then
    # Never downgrade what `local-ig update` installed.
    step "Keeping ComfyUI $cur_tag (from local-ig update; this installer's tested version is $COMFY_TAG)"
  else
    step "Building ComfyUI $COMFY_TAG ($id)${cur_tag:+ next to $cur_tag}"
    local tgz=$LIG_HOME/cache/downloads/ComfyUI-$COMFY_TAG.tar.gz
    download "$COMFY_URL" "$COMFY_SHA256" "$tgz"
    build_and_test "$id" "$tgz" "$lock" installer \
      || die "the new release failed its test; nothing was switched (current: ${cur_tag:-none})"
    switch_release "$id"
    log "current release: $id${cur:+ (previous: $(basename "$cur"), for local-ig rollback)}"
  fi

  step "Installing the service, launcher and command"
  install_integration

  if (( was_on )); then
    step "Starting ComfyUI again"
    "$LIG_HOME/bin/local-ig" start --force || true
  fi

  cat <<EOF

Done. local-ig $LOCAL_IG_VERSION$( (( upgrading )) && echo " (upgraded)"), ComfyUI $(release_tag "$(release_target current)").

  Turn on/off:  the "local-ig" app launcher, or: local-ig toggle
  Status:       local-ig status
  Laptop:       http://10.10.51.45:$PORT
  New ComfyUI:  local-ig update
  Uninstall:    local-ig uninstall
  Models:       $LIG_MODELS
  Images:       $LIG_OUTPUT
EOF
}

main "$@"
