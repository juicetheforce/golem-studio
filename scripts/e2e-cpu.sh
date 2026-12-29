#!/usr/bin/env bash
# Laptop end-to-end test with the real systemd user manager, real installers, real ComfyUI and
# InvokeAI, using CPU PyTorch:
#   1. install local-ig v0.1.2 (ComfyUI) from its git tag, run it once so it has real user data;
#   2. run this working copy's installer, pinned to the second-newest InvokeAI: migration;
#   3. start, LAN access, `models sync` with a real SDXL LoRA (in place), `models import` from a
#      Downloads folder on another filesystem (copy, verify, remove), stop leaves no processes;
#   4. `local-ig update` to the newest InvokeAI, re-run the older installer (no downgrade), rollback;
#   5. the Local IG app: it loads (verify), a kill -9 of the app leaves InvokeAI and a running job
#      alone, an upgrade reopens it;
#   6. `--uninstall` keeps models, images and user data, and leaves nothing else behind.
# Installs into a throwaway $HOME under <work dir> (use a real disk: ~8 GB); the unit goes into
# $XDG_RUNTIME_DIR (cleared at logout). nvidia-smi and notify-send are stubbed. Needs network.
# Cleans up after itself, including on failure.
#   scripts/e2e-cpu.sh <work dir>
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
work=${1:?usage: scripts/e2e-cpu.sh <work dir>}
[[ ! -e $work/home ]] || { echo "$work/home already exists; use an empty work dir" >&2; exit 1; }
mkdir -p "$work"; work=$(cd "$work" && pwd)
run_dir=${XDG_RUNTIME_DIR:?}/systemd/user

cleanup() {
  pkill -f "$work/home/local-ig/admin/.venv/bin/python" 2>/dev/null || true
  rm -rf "${XDG_RUNTIME_DIR:?}/local-ig-admin.pid" "$XDG_RUNTIME_DIR/local-ig-admin.sock" "$XDG_RUNTIME_DIR/local-ig" \
    "$XDG_RUNTIME_DIR"/local-ig.{op,stop-wait,stop-request,lock}
  systemctl --user stop local-ig.service local-ig-smoke.service >/dev/null 2>&1 || true
  rm -f "$run_dir/local-ig.service"
  systemctl --user daemon-reload || true
  rm -rf "$work" "${dl:-}"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }
api() { curl -fsS -m 10 "http://127.0.0.1:$port$1"; }

# --- build both installers ---------------------------------------------------------------------
mapfile -t inv < <(gh release list -R invoke-ai/InvokeAI -L 10 --exclude-pre-releases --json tagName --jq '.[].tagName' | head -2)
newest=${inv[0]#v} older=${inv[1]#v}

mkdir -p "$work/old" "$work/new"
git -C "$repo" archive v0.1.2 | tar -x -C "$work/old"
sed -i 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' "$work/old/versions.env"
"$work/old/scripts/lock.sh" >/dev/null
"$work/old/scripts/build-installer.sh" "$work/old" "$work/local-ig-install-0.1.2.sh" >/dev/null

cp -R "$repo"/{install.sh,uninstall.sh,bin,lib,systemd,desktop,config,scripts,versions.env,README.md,SETUP.md,PLAN.md} "$work/new/"
mkdir -p "$work/new/app" "$work/new/lock" "$work/new/docs"
cp "$repo"/docs/{FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS}.md "$work/new/docs/"
cp -R "$repo/app/local_ig_admin" "$repo/app/qml" "$work/new/app/"
cp "$repo/lock/admin.txt" "$work/new/lock/"
find "$work/new" -name __pycache__ -prune -exec rm -rf {} +
sed -i -e "s/^INVOKE_VERSION=.*/INVOKE_VERSION=$older/" -e 's/^TORCH_EXTRA=.*/TORCH_EXTRA=cpu/' \
  -e 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' "$work/new/versions.env"
"$work/new/scripts/lock.sh" >/dev/null
rm -rf "$work/new/scripts"
"$repo/scripts/build-installer.sh" "$work/new" "$work/local-ig-install-new.sh" >/dev/null
rm -rf "$work/old" "$work/new"
echo "old installer: local-ig 0.1.2 (ComfyUI); new installer pinned to InvokeAI $older; update target $newest"

# --- environment -------------------------------------------------------------------------------
mkdir -p "$work/stub" "$work/stubbin" "$work/home/local-ig/config" "$work/tmp"
cp "$repo/tests/stubs/nvidia-smi" "$repo/tests/stubs/notify-send" "$work/stubbin/"
echo "600 8000 0" > "$work/stub/vram"; : > "$work/stub/notify.log"
port=${E2E_PORT:-8188}
printf 'PORT=%s\nEXTRA_ARGS="--cpu"\n' "$port" > "$work/home/local-ig/config/local-ig.conf"
export HOME=$work/home STUB_DIR=$work/stub PATH=$work/stubbin:$PATH TMPDIR=$work/tmp
export LOCAL_IG_UNIT_DIR=$run_dir LOCAL_IG_APPS_DIR=$work/apps LOCAL_IG_BIN_LINK=$work/bin/local-ig
export LOCAL_IG_MIN_FREE_GB=4
export LOCAL_IG_JOB_ENV=STUB_DIR QT_QPA_PLATFORM=offscreen
unset XDG_CONFIG_HOME XDG_DATA_HOME
L=$HOME/local-ig/bin/local-ig

# --- 1. the 0.1.2 ComfyUI install, used once ------------------------------------------------------
bash "$work/local-ig-install-0.1.2.sh" > "$work/install-old.log" 2>&1 || { tail -30 "$work/install-old.log"; fail "0.1.2 installer"; }
"$L" start >/dev/null || fail "ComfyUI start"
mkdir -p "$HOME/local-ig-user/default/workflows"; echo '{"nodes": []}' > "$HOME/local-ig-user/default/workflows/mine.json"
echo png > "$HOME/Pictures/local-ig/ComfyUI_00001_.png"
"$L" stop >/dev/null || fail "ComfyUI stop"
[[ -f $HOME/local-ig-user/comfyui.db ]] || fail "ComfyUI did not create its database"
pass "local-ig 0.1.2 (ComfyUI) installed and used once"

# A real SDXL LoRA in your models folder, checked against the sha256 Hugging Face publishes.
lora=$HOME/local-ig-models/loras/anime-slider.safetensors
lora_sha=$(curl -fsS https://huggingface.co/api/models/ntc-ai/SDXL-LoRA-slider.anime/tree/main \
  | python3 -c 'import json,sys; print([f["lfs"]["oid"] for f in json.load(sys.stdin) if f["path"]=="anime.safetensors"][0])') \
  || fail "could not read the LoRA's sha256 from Hugging Face"
curl -fsSL -o "$lora" https://huggingface.co/ntc-ai/SDXL-LoRA-slider.anime/resolve/main/anime.safetensors
echo "$lora_sha  $lora" | sha256sum -c --quiet || fail "LoRA download checksum"

# --- 2. migration --------------------------------------------------------------------------------
"$L" start >/dev/null || fail "ComfyUI start before migration"
bash "$work/local-ig-install-new.sh" > "$work/install.log" 2>&1 || { tail -40 "$work/install.log"; fail "new installer (migration)"; }
[[ -z $(find "$TMPDIR" -mindepth 1 -maxdepth 1) ]] || fail "installer left files in \$TMPDIR: $(ls "$TMPDIR")"
[[ $(readlink "$HOME/local-ig/current") == releases/invokeai-$older-* ]] || fail "current is not InvokeAI $older"
if compgen -G "$HOME/local-ig/releases/v0.*" >/dev/null; then fail "ComfyUI release left behind"; fi
[[ -f $HOME/local-ig-user/comfyui-legacy/comfyui.db && -f $HOME/local-ig-user/comfyui-legacy/default/workflows/mine.json ]] \
  || fail "ComfyUI user data not moved to comfyui-legacy/"
[[ -f $HOME/Pictures/local-ig/ComfyUI_00001_.png && -f $lora ]] || fail "images or models touched"
[[ $("$L" status) == on ]] || fail "InvokeAI not running after migrating a running install"
pass "migration: ComfyUI stopped and removed, InvokeAI $older installed and started, data kept"

# --- 3. InvokeAI running: version, LAN, models sync, stop ----------------------------------------
v=$(api /api/v1/app/version | grep -oE '"version": *"[^"]+"' | cut -d'"' -f4)
[[ $v == "$older" ]] || fail "InvokeAI reports $v, expected $older"
ip=$(ip -4 route get 1.1.1.1 | awk '{for (i=1;i<NF;i++) if ($i=="src") print $(i+1)}')
curl -fsS -m 5 -o /dev/null "http://$ip:$port/api/v1/app/version" || fail "not reachable on $ip:$port"
pass "InvokeAI $v answers on 127.0.0.1 and the LAN address $ip:$port"

# The background sync after start registers the LoRA in place.
for _ in $(seq 60); do grep -q anime-slider <<<"$(api /api/v2/models/)" && break; sleep 2; done
models=$(api /api/v2/models/)
grep -q "\"path\": *\"$lora\"" <<<"$models" || { echo "$models" | head -c 800; fail "LoRA not registered in place by the background sync"; }
grep -q '"base": *"sdxl"' <<<"$models" || fail "LoRA not identified as SDXL"
"$L" models sync > "$work/sync.log" 2>&1 || { cat "$work/sync.log"; fail "models sync"; }
grep -q "Registered 0 new model(s) in place; 1 already known" "$work/sync.log" || { cat "$work/sync.log"; fail "second sync"; }
[[ -z $(find "$HOME/local-ig-models/invoke" -name '*.safetensors') ]] || fail "model was copied into Invoke's folder"
pass "models sync: real SDXL LoRA registered in place (not copied); a second sync finds nothing new"

# Import from a Downloads folder on another filesystem (/tmp is tmpfs on the laptop), as the app
# does it: a job. The file is the real LoRA with one metadata key added, so it isn't a duplicate.
dl=$(mktemp -d /tmp/lig-e2e-dl.XXXXXX)
[[ $(stat -c %d "$dl") != "$(stat -c %d "$HOME/local-ig-models")" ]] || fail "$dl is on the same filesystem as the models"
python3 - "$lora" "$dl/anime-import.safetensors" <<'EOF'
import json, struct, sys
src = open(sys.argv[1], "rb").read()
(n,) = struct.unpack("<Q", src[:8])
h = json.loads(src[8:8 + n]); h.setdefault("__metadata__", {})["local_ig_e2e"] = "import"
raw = json.dumps(h).encode()
open(sys.argv[2], "wb").write(struct.pack("<Q", len(raw)) + raw + src[8 + n:])
EOF
echo png > "$dl/anime-import.preview.png"
touch -d '-2 min' "$dl/anime-import.safetensors" "$dl/anime-import.preview.png"
scan=$(LOCAL_IG_DOWNLOADS=$dl "$L" models scan --json)
python3 -c 'import json,sys; f=json.loads(sys.argv[1])["files"]; assert len(f)==1 and f[0]["inspect"]["folder"]=="loras" and f[0]["inspect"]["base"]=="SDXL" and not f[0]["same_drive"] and f[0]["duplicate"] is None and f[0]["companions"][0]["name"]=="anime-import.preview.png", f' "$scan" \
  || fail "models scan: $scan"
job=$("$L" job run models import "$dl/anime-import.safetensors=loras" | grep -oE '"id":"[^"]+"' | cut -d'"' -f4)
for _ in $(seq 120); do [[ -f $XDG_RUNTIME_DIR/local-ig/jobs/$job.exit ]] && break; sleep 1; done
events=$XDG_RUNTIME_DIR/local-ig/jobs/$job.jsonl
[[ $(cat "$XDG_RUNTIME_DIR/local-ig/jobs/$job.exit" 2>/dev/null) == 0 ]] || { cat "$events"; fail "models import job"; }
grep -q '"phase":"verifying"' "$events" || { cat "$events"; fail "import didn't copy and verify across filesystems"; }
[[ -f $HOME/local-ig-models/loras/anime-import.safetensors && -f $HOME/local-ig-models/loras/anime-import.preview.png ]] \
  || fail "imported files not in loras/"
[[ -z $(ls -A "$dl") ]] || fail "originals left in Downloads: $(ls "$dl")"
[[ -z $(find "$HOME/local-ig-models" -name '.*.importing') ]] || fail "temp copy left behind"
grep -q "\"path\": *\"$HOME/local-ig-models/loras/anime-import.safetensors\"" <<<"$(api /api/v2/models/)" \
  || fail "imported LoRA not registered by the import's sync"
pass "models import: copied across filesystems, verified, original and preview moved, registered in place"

grep -q "INVOKEAI_OUTPUTS_DIR=$HOME/Pictures/local-ig" "$run_dir/local-ig.service" || fail "outputs dir"
[[ -f $HOME/local-ig-user/invokeai/databases/invokeai.db ]] || fail "Invoke database not in ~/local-ig-user/invokeai"
cg=$(systemctl --user show -p ControlGroup --value local-ig.service)
pids=$(cat "/sys/fs/cgroup$cg/cgroup.procs")
"$L" stop >/dev/null || fail "stop"
for p in $pids; do ! kill -0 "$p" 2>/dev/null || fail "process $p survived stop"; done
pass "stop leaves no processes; database in ~/local-ig-user/invokeai"

# --- 4. update, no-downgrade, rollback -----------------------------------------------------------
"$L" update --check > "$work/update-check.log" 2>&1 || { cat "$work/update-check.log"; fail "update --check"; }
grep -q "InvokeAI:  $older → $newest" "$work/update-check.log" || { cat "$work/update-check.log"; fail "update preview"; }
grep -q "Driver:    no CUDA build in this lock (cpu)" "$work/update-check.log" || { cat "$work/update-check.log"; fail "driver line"; }
sed -n '/Packages/,/What happens/p' "$work/update-check.log" | head -8
"$L" start >/dev/null || fail "start before update"
"$L" update --yes > "$work/update.log" 2>&1 || { tail -30 "$work/update.log"; fail "update --yes"; }
[[ $(readlink "$HOME/local-ig/current") == releases/invokeai-$newest-* ]] || fail "update did not switch"
[[ $(readlink "$HOME/local-ig/previous") == releases/invokeai-$older-* ]] || fail "previous not kept"
[[ $("$L" status) == on ]] || fail "not running again after the update"
v=$(api /api/v1/app/version | grep -oE '"version": *"[^"]+"' | cut -d'"' -f4)
[[ $v == "$newest" ]] || fail "after update InvokeAI reports $v"
grep -q anime-slider <<<"$(api /api/v2/models/)" || fail "model registration lost in the update"
pass "update --yes: $older → $newest from Invoke's own lock, tested, switched, restarted; models kept"

bash "$work/local-ig-install-new.sh" > "$work/install3.log" 2>&1 || fail "installer after update"
grep -q "Keeping InvokeAI $newest" "$work/install3.log" || fail "the older installer downgraded InvokeAI"
[[ $("$L" status) == on ]] || fail "installer upgrade did not restart InvokeAI"
pass "re-running the older installer keeps $newest and restarts InvokeAI"

"$L" rollback >/dev/null || fail "rollback"
[[ $(readlink "$HOME/local-ig/current") == releases/invokeai-$older-* ]] || fail "rollback did not switch back"
"$L" start >/dev/null || fail "start after rollback"
v=$(api /api/v1/app/version | grep -oE '"version": *"[^"]+"' | cut -d'"' -f4)
[[ $v == "$older" ]] || fail "after rollback InvokeAI reports $v"
grep -q anime-slider <<<"$(api /api/v2/models/)" || fail "model registration lost in the rollback"
"$L" stop >/dev/null
pass "rollback returns to $older with its database; it starts and still knows the LoRA"

# --- 5. the Local IG app -------------------------------------------------------------------------
app_pid() { head -1 "$XDG_RUNTIME_DIR/local-ig-admin.pid" 2>/dev/null; }
wait_app() {  # until an app other than $1 has written its pid file
  local _; for _ in $(seq 60); do [[ -n $(app_pid) && $(app_pid) != "${1:-}" ]] && kill -0 "$(app_pid)" 2>/dev/null && return 0; sleep 0.5; done
  fail "the app didn't start"
}
"$L" verify --json > "$work/verify.json" || fail "verify --json"
python3 -c 'import json,sys; c={x["id"]: x for x in json.load(open(sys.argv[1]))["checks"]}; sys.exit(c["app"]["status"] == "fail")' "$work/verify.json" \
  || { cat "$work/verify.json"; fail "the app's self-check (real PySide6, offscreen)"; }
pass "the app is installed with its own Qt and loads its screens (verify)"

"$L" start >/dev/null || fail "start before the app tests"
setsid -f "$L" app --hidden </dev/null >"$work/app1.log" 2>&1
wait_app
kill -9 "$(app_pid)"; sleep 2
[[ $("$L" status) == on ]] || fail "killing the app stopped InvokeAI"
pass "kill -9 on the app leaves InvokeAI running"

# The app starts a stop as a job; killed while it runs, the job still finishes.
old=$(app_pid)
LOCAL_IG_ADMIN_SHOT=/dev/null,overview,call:requestStop LOCAL_IG_ADMIN_SHOT_MS=600000 \
  setsid -f "$L" app --hidden </dev/null >"$work/app2.log" 2>&1
wait_app "$old"
for _ in $(seq 40); do compgen -G "$XDG_RUNTIME_DIR/local-ig/jobs/*-stop-*.cmd" >/dev/null && break; sleep 0.5; done
compgen -G "$XDG_RUNTIME_DIR/local-ig/jobs/*-stop-*.cmd" >/dev/null || { cat "$work/app2.log"; fail "the app didn't start a stop job"; }
kill -9 "$(app_pid)"
# "off" comes as soon as systemd has stopped the unit; the job then checks the VRAM was freed.
for _ in $(seq 60); do compgen -G "$XDG_RUNTIME_DIR/local-ig/jobs/*-stop-*.exit" >/dev/null && break; sleep 1; done
[[ $("$L" status) == off ]] || fail "the stop job didn't stop InvokeAI after the app was killed"
[[ $("$L" job list --json) == *'"state":"done","exit":0'* ]] || fail "job list: $("$L" job list --json)"
pass "a stop started by the app finishes after the app is killed"

old=$(app_pid)
setsid -f "$L" app --hidden </dev/null >"$work/app3.log" 2>&1
wait_app "$old"
running=$(app_pid)

# --- 6. uninstall --------------------------------------------------------------------------------
bash "$work/local-ig-install-new.sh" > "$work/install4.log" 2>&1 || fail "installer with the app running"
grep -q "closed the Local IG app for the upgrade" "$work/install4.log" || fail "the upgrade didn't close the app"
! kill -0 "$running" 2>/dev/null || fail "the old app is still running after the upgrade"
wait_app "$running"
pass "an upgrade closes the app and opens it again (hidden, as it was)"

running=$(app_pid)
bash "$work/local-ig-install-new.sh" --uninstall > "$work/uninstall.log" 2>&1 || fail "installer --uninstall"
! kill -0 "$running" 2>/dev/null || fail "uninstall left the app running"
[[ ! -e $HOME/local-ig && ! -e $run_dir/local-ig.service ]] || fail "uninstall left files"
[[ -f $lora && -f $HOME/Pictures/local-ig/ComfyUI_00001_.png \
   && -f $HOME/local-ig-user/invokeai/databases/invokeai.db && -d $HOME/local-ig-user/comfyui-legacy ]] \
  || fail "uninstall removed data"
stray=$(find "$HOME" -maxdepth 2 -name '.*' -printf '%P ')
[[ -z $stray ]] || fail "stray hidden files in \$HOME: $stray"
[[ -z $(find "$TMPDIR" -mindepth 1 -maxdepth 1) ]] || fail "files left in \$TMPDIR"
pass "uninstall removes everything except models, images and user data (incl. comfyui-legacy)"
