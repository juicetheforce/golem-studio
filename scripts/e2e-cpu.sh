#!/usr/bin/env bash
# The end-to-end test with the real systemd user manager, the real installer and real InvokeAI,
# using CPU PyTorch:
#   1. install this working copy, pinned to the second-newest InvokeAI, and start it;
#   2. run the same installer again while it's running: an upgrade in place;
#   3. start, LAN access, `models sync` with a real SDXL LoRA (in place), `models import` from a
#      Downloads folder on another filesystem (copy, verify, remove), stop leaves no processes;
#   4. `golem-studio update --invoke` to the newest InvokeAI, re-run the older installer (no downgrade), rollback;
#   5. the Golem Studio app: it loads (verify), a kill -9 of the app leaves InvokeAI and a running job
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
  pkill -f "$work/home/golem-studio/admin/.venv/bin/python" 2>/dev/null || true
  rm -rf "${XDG_RUNTIME_DIR:?}/golem-studio-admin.pid" "$XDG_RUNTIME_DIR/golem-studio-admin.sock" "$XDG_RUNTIME_DIR/golem-studio" \
    "$XDG_RUNTIME_DIR"/golem-studio.{op,stop-wait,stop-request,lock}
  systemctl --user stop golem-studio.service golem-studio-smoke.service >/dev/null 2>&1 || true
  rm -f "$run_dir/golem-studio.service"
  systemctl --user daemon-reload || true
  rm -rf "$work" "${dl:-}"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }
api() { curl -fsS -m 10 "http://127.0.0.1:$port$1"; }

# --- build the installer -----------------------------------------------------------------------
mapfile -t inv < <(gh release list -R invoke-ai/InvokeAI -L 10 --exclude-pre-releases --json tagName --jq '.[].tagName' | head -2)
newest=${inv[0]#v} older=${inv[1]#v}

mkdir -p "$work/new"
cp -R "$repo"/{install.sh,uninstall.sh,bin,lib,web,systemd,desktop,config,scripts,versions.env,README.md,SETUP.md,CHANGES.md,LICENSE,PLAN.md} "$work/new/"
mkdir -p "$work/new/app" "$work/new/lock" "$work/new/docs"
cp "$repo"/docs/{STUDIO,FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS,NO-DESKTOP}.md "$work/new/docs/"
cp -R "$repo/app/golem_studio_admin" "$repo/app/qml" "$work/new/app/"
cp "$repo/lock/admin.txt" "$work/new/lock/"
find "$work/new" -name __pycache__ -prune -exec rm -rf {} +
sed -i -e "s/^INVOKE_VERSION=.*/INVOKE_VERSION=$older/" -e 's/^TORCH_EXTRA=.*/TORCH_EXTRA=cpu/' \
  -e 's/^TORCH_BACKEND=.*/TORCH_BACKEND=cpu/' "$work/new/versions.env"
"$work/new/scripts/lock.sh" >/dev/null
rm -rf "$work/new/scripts"
"$repo/scripts/build-installer.sh" "$work/new" "$work/golem-studio-install-new.sh" >/dev/null
rm -rf "$work/new"
echo "installer pinned to InvokeAI $older; update target $newest"

# --- environment -------------------------------------------------------------------------------
mkdir -p "$work/stub" "$work/stubbin" "$work/home/golem-studio/config" "$work/tmp"
cp "$repo/tests/stubs/nvidia-smi" "$repo/tests/stubs/notify-send" "$work/stubbin/"
echo "600 8000 0" > "$work/stub/vram"; : > "$work/stub/notify.log"
port=${E2E_PORT:-8188}
printf 'PORT=%s\n' "$port" > "$work/home/golem-studio/config/golem-studio.conf"
export HOME=$work/home STUB_DIR=$work/stub PATH=$work/stubbin:$PATH TMPDIR=$work/tmp
export GOLEM_STUDIO_UNIT_DIR=$run_dir GOLEM_STUDIO_APPS_DIR=$work/apps GOLEM_STUDIO_BIN_LINK=$work/bin/golem-studio
export GOLEM_STUDIO_MIN_FREE_GB=4
export GOLEM_STUDIO_JOB_ENV=STUB_DIR QT_QPA_PLATFORM=offscreen
unset XDG_CONFIG_HOME XDG_DATA_HOME
L=$HOME/golem-studio/bin/golem-studio

# --- 1. a fresh install ---------------------------------------------------------------------------
bash "$work/golem-studio-install-new.sh" > "$work/install.log" 2>&1 || { tail -40 "$work/install.log"; fail "installer"; }
[[ -z $(find "$TMPDIR" -mindepth 1 -maxdepth 1) ]] || fail "installer left files in \$TMPDIR: $(ls "$TMPDIR")"
[[ $(readlink "$HOME/golem-studio/current") == releases/invokeai-$older-* ]] || fail "current is not InvokeAI $older"
echo png > "$HOME/Pictures/golem-studio/mine.png"
pass "a fresh install of InvokeAI $older"

# A real SDXL LoRA in your models folder, checked against the sha256 Hugging Face publishes.
lora=$HOME/golem-studio-models/loras/anime-slider.safetensors
lora_sha=$(curl -fsS https://huggingface.co/api/models/ntc-ai/SDXL-LoRA-slider.anime/tree/main \
  | python3 -c 'import json,sys; print([f["lfs"]["oid"] for f in json.load(sys.stdin) if f["path"]=="anime.safetensors"][0])') \
  || fail "could not read the LoRA's sha256 from Hugging Face"
curl -fsSL -o "$lora" https://huggingface.co/ntc-ai/SDXL-LoRA-slider.anime/resolve/main/anime.safetensors
echo "$lora_sha  $lora" | sha256sum -c --quiet || fail "LoRA download checksum"

# --- 2. the installer again, while running ---------------------------------------------------------
"$L" start >/dev/null || fail "start before the upgrade"
bash "$work/golem-studio-install-new.sh" > "$work/install2.log" 2>&1 || { tail -40 "$work/install2.log"; fail "installer over a running install"; }
[[ -f $HOME/Pictures/golem-studio/mine.png && -f $lora ]] || fail "images or models touched"
[[ $("$L" status) == on ]] || fail "InvokeAI not running after upgrading a running install"
pass "the installer over a running install: stopped, upgraded, started again, data kept"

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
[[ -z $(find "$HOME/golem-studio-models/invoke" -name '*.safetensors') ]] || fail "model was copied into Invoke's folder"
pass "models sync: real SDXL LoRA registered in place (not copied); a second sync finds nothing new"

# Import from a Downloads folder on another filesystem (/tmp is tmpfs on the development machine), as the app
# does it: a job. The file is the real LoRA with one metadata key added, so it isn't a duplicate.
dl=$(mktemp -d /tmp/gs-e2e-dl.XXXXXX)
[[ $(stat -c %d "$dl") != "$(stat -c %d "$HOME/golem-studio-models")" ]] || fail "$dl is on the same filesystem as the models"
python3 - "$lora" "$dl/anime-import.safetensors" <<'EOF'
import json, struct, sys
src = open(sys.argv[1], "rb").read()
(n,) = struct.unpack("<Q", src[:8])
h = json.loads(src[8:8 + n]); h.setdefault("__metadata__", {})["golem_studio_e2e"] = "import"
raw = json.dumps(h).encode()
open(sys.argv[2], "wb").write(struct.pack("<Q", len(raw)) + raw + src[8 + n:])
EOF
echo png > "$dl/anime-import.preview.png"
touch -d '-2 min' "$dl/anime-import.safetensors" "$dl/anime-import.preview.png"
scan=$(GOLEM_STUDIO_DOWNLOADS=$dl "$L" models scan --json)
python3 -c 'import json,sys; f=json.loads(sys.argv[1])["files"]; assert len(f)==1 and f[0]["inspect"]["folder"]=="loras" and f[0]["inspect"]["base"]=="SDXL" and not f[0]["same_drive"] and f[0]["duplicate"] is None and f[0]["companions"][0]["name"]=="anime-import.preview.png", f' "$scan" \
  || fail "models scan: $scan"
job=$("$L" job run models import "$dl/anime-import.safetensors=loras" | grep -oE '"id":"[^"]+"' | cut -d'"' -f4)
for _ in $(seq 120); do [[ -f $XDG_RUNTIME_DIR/golem-studio/jobs/$job.exit ]] && break; sleep 1; done
events=$XDG_RUNTIME_DIR/golem-studio/jobs/$job.jsonl
[[ $(cat "$XDG_RUNTIME_DIR/golem-studio/jobs/$job.exit" 2>/dev/null) == 0 ]] || { cat "$events"; fail "models import job"; }
grep -q '"phase":"verifying"' "$events" || { cat "$events"; fail "import didn't copy and verify across filesystems"; }
[[ -f $HOME/golem-studio-models/loras/anime-import.safetensors && -f $HOME/golem-studio-models/loras/anime-import.preview.png ]] \
  || fail "imported files not in loras/"
[[ -z $(ls -A "$dl") ]] || fail "originals left in Downloads: $(ls "$dl")"
[[ -z $(find "$HOME/golem-studio-models" -name '.*.importing') ]] || fail "temp copy left behind"
grep -q "\"path\": *\"$HOME/golem-studio-models/loras/anime-import.safetensors\"" <<<"$(api /api/v2/models/)" \
  || fail "imported LoRA not registered by the import's sync"
pass "models import: copied across filesystems, verified, original and preview moved, registered in place"

grep -q "INVOKEAI_OUTPUTS_DIR=$HOME/Pictures/golem-studio" "$run_dir/golem-studio.service" || fail "outputs dir"
[[ -f $HOME/golem-studio-user/invokeai/databases/invokeai.db ]] || fail "Invoke database not in ~/golem-studio-user/invokeai"
cg=$(systemctl --user show -p ControlGroup --value golem-studio.service)
pids=$(cat "/sys/fs/cgroup$cg/cgroup.procs")
"$L" stop >/dev/null || fail "stop"
for p in $pids; do ! kill -0 "$p" 2>/dev/null || fail "process $p survived stop"; done
pass "stop leaves no processes; database in ~/golem-studio-user/invokeai"

# --- 4. update, no-downgrade, rollback -----------------------------------------------------------
"$L" update --invoke --check > "$work/update-check.log" 2>&1 || { cat "$work/update-check.log"; fail "update --check"; }
grep -q "InvokeAI:  $older → $newest" "$work/update-check.log" || { cat "$work/update-check.log"; fail "update preview"; }
grep -q "Driver:    no CUDA build in this lock (cpu)" "$work/update-check.log" || { cat "$work/update-check.log"; fail "driver line"; }
sed -n '/Packages/,/What happens/p' "$work/update-check.log" | head -8
"$L" start >/dev/null || fail "start before update"
"$L" update --invoke --yes > "$work/update.log" 2>&1 || { tail -30 "$work/update.log"; fail "update --yes"; }
[[ $(readlink "$HOME/golem-studio/current") == releases/invokeai-$newest-* ]] || fail "update did not switch"
[[ $(readlink "$HOME/golem-studio/previous") == releases/invokeai-$older-* ]] || fail "previous not kept"
[[ $("$L" status) == on ]] || fail "not running again after the update"
v=$(api /api/v1/app/version | grep -oE '"version": *"[^"]+"' | cut -d'"' -f4)
[[ $v == "$newest" ]] || fail "after update InvokeAI reports $v"
grep -q anime-slider <<<"$(api /api/v2/models/)" || fail "model registration lost in the update"
pass "update --yes: $older → $newest from Invoke's own lock, tested, switched, restarted; models kept"

bash "$work/golem-studio-install-new.sh" > "$work/install3.log" 2>&1 || fail "installer after update"
grep -q "Keeping InvokeAI $newest" "$work/install3.log" || fail "the older installer downgraded InvokeAI"
[[ $("$L" status) == on ]] || fail "installer upgrade did not restart InvokeAI"
pass "re-running the older installer keeps $newest and restarts InvokeAI"

"$L" rollback >/dev/null || fail "rollback"
[[ $(readlink "$HOME/golem-studio/current") == releases/invokeai-$older-* ]] || fail "rollback did not switch back"
"$L" start >/dev/null || fail "start after rollback"
v=$(api /api/v1/app/version | grep -oE '"version": *"[^"]+"' | cut -d'"' -f4)
[[ $v == "$older" ]] || fail "after rollback InvokeAI reports $v"
grep -q anime-slider <<<"$(api /api/v2/models/)" || fail "model registration lost in the rollback"
"$L" stop >/dev/null
pass "rollback returns to $older with its database; it starts and still knows the LoRA"

# --- 5. the Golem Studio app -------------------------------------------------------------------------
app_pid() { head -1 "$XDG_RUNTIME_DIR/golem-studio-admin.pid" 2>/dev/null; }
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
GOLEM_STUDIO_ADMIN_SHOT=/dev/null,overview,call:requestStop GOLEM_STUDIO_ADMIN_SHOT_MS=600000 \
  setsid -f "$L" app --hidden </dev/null >"$work/app2.log" 2>&1
wait_app "$old"
for _ in $(seq 40); do compgen -G "$XDG_RUNTIME_DIR/golem-studio/jobs/*-stop-*.cmd" >/dev/null && break; sleep 0.5; done
compgen -G "$XDG_RUNTIME_DIR/golem-studio/jobs/*-stop-*.cmd" >/dev/null || { cat "$work/app2.log"; fail "the app didn't start a stop job"; }
kill -9 "$(app_pid)"
# "off" comes as soon as systemd has stopped the unit; the job then checks the VRAM was freed.
for _ in $(seq 60); do compgen -G "$XDG_RUNTIME_DIR/golem-studio/jobs/*-stop-*.exit" >/dev/null && break; sleep 1; done
[[ $("$L" status) == off ]] || fail "the stop job didn't stop InvokeAI after the app was killed"
[[ $("$L" job list --json) == *'"state":"done","exit":0'* ]] || fail "job list: $("$L" job list --json)"
pass "a stop started by the app finishes after the app is killed"

old=$(app_pid)
setsid -f "$L" app --hidden </dev/null >"$work/app3.log" 2>&1
wait_app "$old"
running=$(app_pid)

# --- 6. uninstall --------------------------------------------------------------------------------
bash "$work/golem-studio-install-new.sh" > "$work/install4.log" 2>&1 || fail "installer with the app running"
grep -q "closed the Golem Studio app for the upgrade" "$work/install4.log" || fail "the upgrade didn't close the app"
! kill -0 "$running" 2>/dev/null || fail "the old app is still running after the upgrade"
wait_app "$running"
pass "an upgrade closes the app and opens it again (hidden, as it was)"

running=$(app_pid)
bash "$work/golem-studio-install-new.sh" --uninstall > "$work/uninstall.log" 2>&1 || fail "installer --uninstall"
! kill -0 "$running" 2>/dev/null || fail "uninstall left the app running"
[[ ! -e $HOME/golem-studio && ! -e $run_dir/golem-studio.service ]] || fail "uninstall left files"
[[ -f $lora && -f $HOME/Pictures/golem-studio/mine.png \
   && -f $HOME/golem-studio-user/invokeai/databases/invokeai.db ]] \
  || fail "uninstall removed data"
stray=$(find "$HOME" -maxdepth 2 -name '.*' -printf '%P ')
[[ -z $stray ]] || fail "stray hidden files in \$HOME: $stray"
[[ -z $(find "$TMPDIR" -mindepth 1 -maxdepth 1) ]] || fail "files left in \$TMPDIR"
pass "uninstall removes everything except models, images and user data"
