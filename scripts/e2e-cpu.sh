#!/usr/bin/env bash
# Laptop end-to-end test of the real self-extracting installer, `local-ig update`, the systemd
# user manager and ComfyUI, using CPU PyTorch. The installer is pinned to ComfyUI's
# second-newest release, so `local-ig update` has a real newer release to move to.
# Installs into a throwaway $HOME under the given work dir; the unit goes into $XDG_RUNTIME_DIR
# (cleared at logout), so nothing lands in the real ~/.config. nvidia-smi and notify-send are stubbed.
# Needs ~5 GB free in the work dir and network access. Cleans up after itself, including on failure.
#   scripts/e2e-cpu.sh <work dir>
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
work=${1:?usage: scripts/e2e-cpu.sh <work dir>}
[[ ! -e $work/home ]] || { echo "$work/home already exists; use an empty work dir" >&2; exit 1; }
mkdir -p "$work"; work=$(cd "$work" && pwd)
run_dir=${XDG_RUNTIME_DIR:?}/systemd/user

cleanup() {
  systemctl --user stop local-ig.service local-ig-smoke.service >/dev/null 2>&1 || true
  rm -f "$run_dir/local-ig.service"
  systemctl --user daemon-reload || true
  rm -rf "$work"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

# A release tree (from the working copy) pinned to the second-newest ComfyUI, with CPU wheels.
mapfile -t tags < <(gh release list -R Comfy-Org/ComfyUI -L 2 --exclude-pre-releases --json tagName --jq '.[].tagName')
newest=${tags[0]} older=${tags[1]}
mkdir -p "$work/rel"
cp -r "$repo"/{install.sh,uninstall.sh,bin,lib,systemd,desktop,config,lock,scripts,versions.env,README.md,SETUP.md,PLAN.md} "$work/rel/"
older_url=https://github.com/Comfy-Org/ComfyUI/archive/refs/tags/$older.tar.gz
older_sha=$(curl -fsSL "$older_url" | sha256sum | cut -d' ' -f1)
sed -i -e 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' -e "s/^COMFY_TAG=.*/COMFY_TAG=$older/" \
  -e "s|^COMFY_URL=.*|COMFY_URL=$older_url|" -e "s/^COMFY_SHA256=.*/COMFY_SHA256=$older_sha/" "$work/rel/versions.env"
"$work/rel/scripts/lock.sh" >/dev/null
rm -rf "$work/rel/scripts"
"$repo/scripts/build-installer.sh" "$work/rel" "$work/local-ig-install-e2e.sh" >/dev/null
rm -rf "$work/rel"
echo "installer pinned to ComfyUI $older; update target $newest"

mkdir -p "$work/stub" "$work/stubbin" "$work/home/local-ig/config"
cp "$repo/tests/stubs/nvidia-smi" "$repo/tests/stubs/notify-send" "$work/stubbin/"
echo "600 8000 0" > "$work/stub/vram"
printf 'PORT=%s\nEXTRA_ARGS="--cpu"\n' "${E2E_PORT:-8188}" > "$work/home/local-ig/config/local-ig.conf"

export HOME=$work/home STUB_DIR=$work/stub PATH=$work/stubbin:$PATH
export LOCAL_IG_UNIT_DIR=$run_dir LOCAL_IG_APPS_DIR=$work/apps LOCAL_IG_BIN_LINK=$work/bin/local-ig
export LOCAL_IG_MIN_FREE_GB=4
unset XDG_CONFIG_HOME XDG_DATA_HOME
L=$HOME/local-ig/bin/local-ig

export TMPDIR=$work/tmp; mkdir -p "$TMPDIR"
bash "$work/local-ig-install-e2e.sh" > "$work/install.log" 2>&1 || { tail -30 "$work/install.log"; fail "installer"; }
left=$(find "$TMPDIR" -mindepth 1 -maxdepth 1 -printf '%f ')
[[ -z $left ]] || fail "installer left files in \$TMPDIR: $left"
pass "self-extracting installer: verified, installed ComfyUI $older, cleaned up"

bash "$work/local-ig-install-e2e.sh" > "$work/install2.log" 2>&1 || fail "re-running the installer"
grep -q "already the current release" "$work/install2.log" || fail "re-run rebuilt the release"
pass "re-running the installer is a no-op"

[[ $(systemctl --user is-enabled local-ig.service) == static ]] || fail "unit should be static"
pass "unit is static (cannot be enabled)"

! "$L" status >/dev/null || fail "status should be off"
"$L" start >/dev/null || fail "start"
[[ $("$L" status) == on ]] || fail "status should be on"
pass "start waits for ComfyUI; status on/off with exit codes"

port=$(sed -n 's/^PORT=//p' "$HOME/local-ig/config/local-ig.conf")
ip=$(ip -4 route get 1.1.1.1 | awk '{for (i=1;i<NF;i++) if ($i=="src") print $(i+1)}')
curl -fsS -m 3 -o /dev/null "http://$ip:$port/system_stats" || fail "not reachable on $ip:$port"
pass "reachable on the LAN address $ip:$port"

cg=$(systemctl --user show -p ControlGroup --value local-ig.service)
pids=$(cat "/sys/fs/cgroup$cg/cgroup.procs")
"$L" stop >/dev/null || fail "stop"
for p in $pids; do ! kill -0 "$p" 2>/dev/null || fail "process $p survived stop"; done
pass "stop leaves no processes"

# local-ig update: real GitHub lookup, fresh resolution, build beside, smoke test, switch.
"$L" update --check > "$work/update-check.log" 2>&1 || { cat "$work/update-check.log"; fail "update --check"; }
grep -q "$older → $newest" "$work/update-check.log" || { cat "$work/update-check.log"; fail "update preview"; }
[[ $(readlink "$HOME/local-ig/current") == releases/$older-* ]] || fail "--check changed the current release"
pass "update --check previews $older → $newest and changes nothing"
sed -n '/Packages/,/What happens/p' "$work/update-check.log" | head -12

"$L" start >/dev/null || fail "start before update"
"$L" update --yes > "$work/update.log" 2>&1 || { tail -30 "$work/update.log"; fail "update --yes"; }
[[ $(readlink "$HOME/local-ig/current") == releases/$newest-* ]] || fail "update did not switch"
[[ $(readlink "$HOME/local-ig/previous") == releases/$older-* ]] || fail "previous not kept"
[[ $("$L" status) == on ]] || fail "not running again after the update"
v=$(curl -fsS "http://127.0.0.1:$port/system_stats" | grep -oE '"comfyui_version": *"[^"]+"' | cut -d'"' -f4)
[[ v$v == "$newest" ]] || fail "running ComfyUI reports $v, expected $newest"
pass "update --yes: built $newest beside $older, tested, switched, restarted (ComfyUI reports $v)"

bash "$work/local-ig-install-e2e.sh" > "$work/install3.log" 2>&1 || fail "installer after update"
grep -q "Keeping ComfyUI $newest" "$work/install3.log" || fail "installer downgraded the updated ComfyUI"
[[ $("$L" status) == on ]] || fail "installer upgrade did not restart ComfyUI"
pass "re-running the older installer keeps $newest and restarts ComfyUI"

"$L" rollback >/dev/null || fail "rollback"
[[ $(readlink "$HOME/local-ig/current") == releases/$older-* ]] || fail "rollback did not switch back"
"$L" start >/dev/null || fail "start after rollback"
"$L" stop >/dev/null
pass "rollback returns to $older and it starts"

bash "$work/local-ig-install-e2e.sh" --uninstall > "$work/uninstall.log" 2>&1 || fail "installer --uninstall"
[[ -z $(find "$TMPDIR" -mindepth 1 -maxdepth 1) ]] || fail "--uninstall left files in \$TMPDIR"
[[ ! -e $HOME/local-ig && ! -e $run_dir/local-ig.service ]] || fail "uninstall left files"
[[ -d $HOME/local-ig-models && -d $HOME/local-ig-user && -d $HOME/Pictures/local-ig ]] || fail "uninstall removed data"
[[ -z $(find "$HOME" -maxdepth 2 -name '.*') ]] || fail "stray hidden files in \$HOME: $(find "$HOME" -maxdepth 2 -name '.*')"
pass "uninstall removes everything except models, images and user data"
