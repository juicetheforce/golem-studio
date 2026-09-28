#!/usr/bin/env bash
# Laptop end-to-end test of the real self-extracting installer, systemd user manager and ComfyUI,
# using CPU PyTorch. GitHub is made unreachable (dead proxy for everything except PyPI and
# pytorch.org), so the install also proves the installer never fetches from GitHub.
# Installs into a throwaway $HOME under the given work dir; the unit goes into $XDG_RUNTIME_DIR
# (cleared at logout), so nothing lands in the real ~/.config. nvidia-smi and notify-send are stubbed.
# Needs ~3 GB free in the work dir. Cleans up after itself, including on failure.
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

# A release tree (from the working copy) whose lock uses CPU wheels, packed into an installer.
mkdir -p "$work/rel"
cp -r "$repo"/{install.sh,uninstall.sh,bin,lib,systemd,desktop,config,lock,scripts,versions.env,README.md,SETUP.md,PLAN.md} "$work/rel/"
sed -i 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' "$work/rel/versions.env"
"$work/rel/scripts/lock.sh" >/dev/null
rm -rf "$work/rel/scripts"
"$repo/scripts/vendor.sh" "$work/rel" >/dev/null
"$repo/scripts/build-installer.sh" "$work/rel" "$work/local-ig-install-e2e.sh" >/dev/null
rm -rf "$work/rel"

mkdir -p "$work/stub" "$work/stubbin" "$work/home/local-ig/config"
cp "$repo/tests/stubs/nvidia-smi" "$repo/tests/stubs/notify-send" "$work/stubbin/"
echo "600 8000 0" > "$work/stub/vram"
printf 'PORT=%s\nEXTRA_ARGS="--cpu"\n' "${E2E_PORT:-8188}" > "$work/home/local-ig/config/local-ig.conf"

export HOME=$work/home STUB_DIR=$work/stub PATH=$work/stubbin:$PATH
export LOCAL_IG_UNIT_DIR=$run_dir LOCAL_IG_APPS_DIR=$work/apps LOCAL_IG_BIN_LINK=$work/bin/local-ig
export LOCAL_IG_MIN_FREE_GB=3
unset XDG_CONFIG_HOME XDG_DATA_HOME
L=$HOME/local-ig/bin/local-ig

export TMPDIR=$work/tmp; mkdir -p "$TMPDIR"
dead=http://127.0.0.1:9 allow=pypi.org,.pypi.org,files.pythonhosted.org,.pytorch.org,127.0.0.1,localhost
HTTPS_PROXY=$dead HTTP_PROXY=$dead https_proxy=$dead http_proxy=$dead NO_PROXY=$allow no_proxy=$allow \
  bash "$work/local-ig-install-e2e.sh" > "$work/install.log" 2>&1 || { tail -30 "$work/install.log"; fail "installer"; }
left=$(find "$TMPDIR" -mindepth 1 -maxdepth 1 -printf '%f ')
[[ -z $left ]] || fail "installer left files in \$TMPDIR: $left"
pass "self-extracting installer: verified, installed with GitHub unreachable, cleaned up"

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

"$HOME/local-ig/uninstall.sh" >/dev/null
[[ ! -e $HOME/local-ig && ! -e $run_dir/local-ig.service ]] || fail "uninstall left files"
[[ -d $HOME/local-ig-models && -d $HOME/local-ig-user && -d $HOME/Pictures/local-ig ]] || fail "uninstall removed data"
[[ -z $(find "$HOME" -maxdepth 2 -name '.*') ]] || fail "stray hidden files in \$HOME: $(find "$HOME" -maxdepth 2 -name '.*')"
pass "uninstall removes everything except models, images and user data"
