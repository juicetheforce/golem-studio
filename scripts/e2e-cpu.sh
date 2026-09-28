#!/usr/bin/env bash
# Laptop end-to-end test with the real systemd user manager and real ComfyUI, using CPU PyTorch.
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

# A release copy whose lock uses CPU wheels.
git -C "$repo" archive --prefix=rel/ HEAD | tar -x -C "$work"
cp "$repo"/{install.sh,update.sh,uninstall.sh} "$work/rel/"; cp -r "$repo"/{bin,lib,systemd,config} "$work/rel/"
sed -i 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' "$work/rel/versions.env"
"$work/rel/scripts/lock.sh" >/dev/null

mkdir -p "$work/stub" "$work/stubbin" "$work/home/local-ig/config"
cp "$repo/tests/stubs/nvidia-smi" "$repo/tests/stubs/notify-send" "$work/stubbin/"
echo "600 8000 0" > "$work/stub/vram"
printf 'PORT=%s\nEXTRA_ARGS="--cpu"\n' "${E2E_PORT:-8188}" > "$work/home/local-ig/config/local-ig.conf"

export HOME=$work/home STUB_DIR=$work/stub PATH=$work/stubbin:$PATH
export LOCAL_IG_UNIT_DIR=$run_dir LOCAL_IG_APPS_DIR=$work/apps LOCAL_IG_BIN_LINK=$work/bin/local-ig
export LOCAL_IG_MIN_FREE_GB=3
unset XDG_CONFIG_HOME XDG_DATA_HOME
L=$HOME/local-ig/bin/local-ig

"$work/rel/install.sh" > "$work/install.log" 2>&1 || { tail -30 "$work/install.log"; fail "install.sh"; }
pass "install (real uv, Python, ComfyUI, smoke test)"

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
