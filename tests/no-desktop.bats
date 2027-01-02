#!/usr/bin/env bats
# A computer without a desktop: installing without the app, the settings by command, staying on and starting at
# boot, the page's models by command, and updates that outlive the SSH connection.

load helper

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0 GOLEM_STUDIO_HELPER_PYTHON=python3 GOLEM_STUDIO_POLL_SECS=0.05
  export TMPDIR=$BATS_TEST_TMPDIR/tmp; mkdir -p "$TMPDIR"
  unset SSH_CONNECTION
  H=$HOME/golem-studio; GS=$H/bin/golem-studio
  LAUNCHER=$HOME/.local/share/applications/golem-studio.desktop
  BOOT=$HOME/.config/systemd/user/golem-studio-boot.service
}

teardown() { [[ -z ${FAKE_API_PID:-} ]] || kill "$FAKE_API_PID" 2>/dev/null || true; }

installer() {  # <version> [invoke version]
  make_release "$BATS_TEST_TMPDIR/tree-$1" "${2:-1.0.0}" "$1"
  "$REPO/scripts/build-installer.sh" "$BATS_TEST_TMPDIR/tree-$1" "$BATS_TEST_TMPDIR/golem-studio-install-$1.sh" >/dev/null
  INST=$BATS_TEST_TMPDIR/golem-studio-install-$1.sh
}

publish() {  # <version>
  local n=golem-studio-install-$1.sh
  mkdir -p "$STUB_DIR/downloads"; cp "$BATS_TEST_TMPDIR/$n" "$STUB_DIR/downloads/$n"
  printf '{"tag_name": "v%s", "published_at": "2027-01-05T10:00:00Z", "assets": [{"name": "%s", "digest": "sha256:%s"}]}\n' \
    "$1" "$n" "$(sha256sum "$STUB_DIR/downloads/$n" | cut -d' ' -f1)" > "$STUB_DIR/downloads/latest-studio"
}

no_app() { [ ! -e "$H/admin" ] && [ ! -e "$LAUNCHER" ] && [ -f "$H/state/no-app" ]; }

# installed — an install without the app, with no background model sync.
installed() {
  installer 0.9.0
  bash "$INST" --no-app >/dev/null
  echo "AUTO_SYNC_MODELS=0" >> "$H/config/golem-studio.conf"
  : > "$STUB_DIR/calls.log"
}

# --- installing ----------------------------------------------------------------

@test "--no-app: no app, no launcher, nothing fetched for them; it says what to run" {
  installer 0.9.0
  run bash "$INST" --no-app
  echo "$output"
  [ "$status" -eq 0 ]
  no_app
  ! called "phosphor-icons"
  ! called "admin/.venv"
  [ -f "$H/docs/NO-DESKTOP.md" ] && [ -x "$GS" ]
  [[ $output == *"without the desktop app"* && $output == *"golem-studio start"* && $output == *"/studio/"* ]]
  [[ $output != *"app launcher"* ]]
  [ ! -e "$BOOT" ]
  ! called "systemctl --user enable"
  ! called "loginctl enable-linger"
}

@test "updates remember --no-app; --app adds the app; --no-app takes it away again" {
  installer 0.9.0; bash "$INST" --no-app
  installer 0.9.1; bash "$INST"
  [ "$(cat "$H/VERSION")" = 0.9.1 ]; no_app
  bash "$INST" --app
  [ -f "$H/admin/app/golem_studio_admin/main.py" ] && [ -f "$LAUNCHER" ] && [ ! -e "$H/state/no-app" ]
  bash "$INST"
  [ -f "$LAUNCHER" ]
  bash "$INST" --no-app; no_app
}

@test "update and rollback by command keep the app out" {
  installed; unit_on
  latest_release 1.0.0; installer 0.9.1; publish 0.9.1
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" update --yes; echo "$output"
  [ "$status" -eq 0 ]; [ "$(cat "$H/VERSION")" = 0.9.1 ]; no_app; is_on
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" rollback; echo "$output"
  [ "$status" -eq 0 ]; [ "$(cat "$H/VERSION")" = 0.9.0 ]; no_app
}

@test "verify doesn't call the left-out app missing, and app says why it can't open" {
  installed
  run "$GS" verify --json
  echo "$output"
  [[ $output == *'"id":"app","status":"info","label":"Installed without the desktop app"'* ]]
  [[ $output != *'"id":"tray"'* ]]
  run "$GS" verify
  [[ $output == *"app:       left out (--no-app)"* && $output == *"stay on:   no (at boot: no)"* ]]
  run "$GS" app
  [ "$status" -eq 1 ]; [[ $output == *"run the installer with --app"* ]]
}

@test "a missing system library is said before anything is downloaded" {
  installer 0.9.0
  echo libGL.so.1 > "$STUB_DIR/no_lib"
  run bash "$INST" --no-app
  [ "$status" -eq 1 ]
  [[ $output == *"libGL.so.1"* && $output == *"mesa-libGL"* ]]
  ! called "curl"
  [ ! -e "$H" ]
}

# --- addresses -------------------------------------------------------------------

@test "start and open print the address of the studio page" {
  installed
  echo 1 > "$STUB_DIR/up_after"
  run "$GS" start
  [ "$status" -eq 0 ]; [ "${lines[0]}" = on ]
  [[ $output == *"http://127.0.0.1:8188/studio/"* && $output == *"From another computer:"* ]]
  run "$GS" start; [[ $output == *"already running"*"/studio/"* ]]
  run "$GS" open; [[ $output == *"http://127.0.0.1:8188/studio/"* ]]
  run "$GS" open images; [ "$output" = "$HOME/Pictures/golem-studio" ]
}

# --- settings --------------------------------------------------------------------

@test "config lists every setting, shows one, and changes it in the file without touching the rest" {
  installed
  run "$GS" config
  [ "$status" -eq 0 ]
  for s in port gpu-max-vram-mb gpu-max-util start-timeout auto-sync-models stay-on start-at-boot; do [[ $output == *"$s "* ]]; done
  local comments; comments=$(grep -c '^#' "$H/config/golem-studio.conf")
  run "$GS" config port 8200; echo "$output"
  [ "$status" -eq 0 ]; [ "$output" = "port: 8200" ]
  [ "$("$GS" config port)" = 8200 ]
  grep -q '^PORT=8200$' "$H/config/golem-studio.conf"
  grep -q '^GPU_MAX_UTIL=50$' "$H/config/golem-studio.conf"
  [ "$(grep -c '^#' "$H/config/golem-studio.conf")" = "$comments" ]
  "$GS" config auto-sync-models yes; [ "$("$GS" config auto-sync-models)" = yes ]
  "$GS" config start-timeout 240; grep -q '^START_TIMEOUT=240$' "$H/config/golem-studio.conf"
}

@test "config refuses values that can't work and settings that don't exist" {
  installed
  cp "$H/config/golem-studio.conf" "$BATS_TEST_TMPDIR/before"
  for bad in 80 70000 abc '1;ls' 08200 18188 ''; do run "$GS" config port "$bad"; echo "$bad: $output"; [ "$status" -eq 1 ]; done
  run "$GS" config gpu-max-util 101; [ "$status" -eq 1 ]
  run "$GS" config auto-sync-models maybe; [ "$status" -eq 1 ]
  run "$GS" config colour blue; [ "$status" -eq 1 ]; [[ $output == *'no setting "colour"'* ]]
  cmp "$H/config/golem-studio.conf" "$BATS_TEST_TMPDIR/before"
}

@test "the port stays while InvokeAI is on" {
  installed; unit_on
  run "$GS" config port 8200
  [ "$status" -eq 1 ]; [[ $output == *"stop it first"* ]]
  [ "$("$GS" config port)" = 8188 ]
}

# --- staying on, starting at boot ------------------------------------------------

@test "stay-on turns lingering on and off again" {
  installed
  run "$GS" config stay-on yes; [ "$status" -eq 0 ]; [ "$output" = "stay-on: yes" ]
  called "loginctl enable-linger $(id -un)"
  run "$GS" config stay-on no; [ "$status" -eq 0 ]; [ "$output" = "stay-on: no" ]
  called "loginctl disable-linger $(id -un)"
}

@test "lingering that was already on is left alone, by stay-on no and by uninstall" {
  installed; touch "$STUB_DIR/linger"
  run "$GS" config stay-on yes; [ "$status" -eq 0 ]
  run "$GS" config stay-on no; [ "$status" -eq 1 ]; [[ $output == *"already stayed on before"* ]]
  run "$GS" uninstall; [ "$status" -eq 0 ]
  ! called "loginctl disable-linger"
}

@test "a computer that refuses lingering: it says what the administrator can do, and nothing changes" {
  installed; touch "$STUB_DIR/linger_refused"
  run "$GS" config start-at-boot yes
  [ "$status" -eq 1 ]; [[ $output == *"loginctl enable-linger"* ]]
  [ ! -e "$BOOT" ]
}

@test "start-at-boot adds and enables its own unit, with stay-on; the service itself is never enabled" {
  installed
  run "$GS" config start-at-boot yes; echo "$output"
  [ "$status" -eq 0 ]; [[ $output == *"start-at-boot: yes"*"stay-on: yes"* ]]
  grep -q "^ExecStart=$H/bin/golem-studio start$" "$BOOT"
  called "systemctl --user enable golem-studio-boot.service"
  ! called "systemctl --user enable golem-studio.service"
  ! grep -q '^\[Install\]' "$HOME/.config/systemd/user/golem-studio.service"
  run "$GS" verify --json; [[ $output == *"starts with the computer"* ]]
  run "$GS" config stay-on no; [ "$status" -eq 1 ]; [[ $output == *"start-at-boot needs stay-on"* ]]
  run "$GS" config start-at-boot no; [ "$status" -eq 0 ]
  [ ! -e "$BOOT" ]; called "systemctl --user disable golem-studio-boot.service"
  [ "$("$GS" config stay-on)" = yes ]
}

@test "start-at-boot that systemd refuses leaves no unit behind" {
  installed; touch "$STUB_DIR/enable_fails"
  run "$GS" config start-at-boot yes
  [ "$status" -eq 1 ]; [ ! -e "$BOOT" ]
}

@test "an upgrade keeps start-at-boot and refreshes its unit; uninstall removes it and lingering" {
  installed; "$GS" config start-at-boot yes
  echo old > "$BOOT"
  installer 0.9.1; bash "$INST"
  grep -q "^ExecStart=" "$BOOT"; [ "$("$GS" config start-at-boot)" = yes ]
  run "$GS" uninstall; echo "$output"
  [ "$status" -eq 0 ]; [ ! -e "$BOOT" ] && [ ! -e "$H" ]
  called "systemctl --user disable golem-studio-boot.service"; called "loginctl disable-linger"
}

# before_0_17 <version> — an installer from before stay-on and start-at-boot: it leaves both alone.
before_0_17() {
  installer "$1"
  local tree=$BATS_TEST_TMPDIR/tree-$1
  sed -i '/remove_boot_unit/d; /stop_lingering/d' "$tree/uninstall.sh"
  sed -i '/GS_BOOT_UNIT/d' "$tree/install.sh"
  "$REPO/scripts/build-installer.sh" "$tree" "$INST" >/dev/null
}

@test "rollback to a version without stay-on and start-at-boot turns both off" {
  before_0_17 0.9.0; bash "$INST" --no-app; echo "AUTO_SYNC_MODELS=0" >> "$H/config/golem-studio.conf"
  installer 0.9.1; bash "$INST"
  "$GS" config start-at-boot yes; [ -e "$BOOT" ]
  run "$GS" rollback; echo "$output"
  [ "$status" -eq 0 ]; [ "$(cat "$H/VERSION")" = 0.9.0 ]
  [ ! -e "$BOOT" ] && [ ! -e "$STUB_DIR/linger" ] && [ ! -e "$H/state/stay-on" ]
  called "systemctl --user disable golem-studio-boot.service"
  [[ $output == *"doesn't have it: start-at-boot stay-on"* ]]
}

@test "rollback keeps them when the version has them, and when the rollback fails before changing anything" {
  installed; installer 0.9.1; bash "$INST"; "$GS" config start-at-boot yes
  run "$GS" rollback; echo "$output"
  [ "$status" -eq 0 ]; [ -e "$BOOT" ] && [ -e "$STUB_DIR/linger" ]
  [[ $output != *"Turned off"* ]]
  # A kept installer that fails before it changes anything.
  printf '#!/usr/bin/env bash\nexit 1\n' > "$H/installers/golem-studio-install-0.9.1.sh"
  run "$GS" rollback
  [ "$status" -eq 1 ]; [ -e "$BOOT" ] && [ -e "$STUB_DIR/linger" ]
}

@test "rollback to a version without them leaves lingering that was on before" {
  before_0_17 0.9.0; bash "$INST" --no-app
  touch "$STUB_DIR/linger"
  installer 0.9.1; bash "$INST"; "$GS" config start-at-boot yes
  run "$GS" rollback; echo "$output"
  [ "$status" -eq 0 ]; [ ! -e "$BOOT" ] && [ -e "$STUB_DIR/linger" ]
  ! called "loginctl disable-linger"
}

# --- the page's models -------------------------------------------------------------

api_up() { installed; fake_invoke_api; echo '{"polls": 3}' > "$FAKE_API_STATE/downloads.json"; }

@test "models sets: works while InvokeAI is off, and says what's installed while it's on" {
  installed
  run "$GS" models sets
  [ "$status" -eq 0 ]; [[ $output == *"editing"* && $output == *"InvokeAI is off"* ]]
  run "$GS" models download all; [ "$status" -eq 1 ]; [[ $output == *"start it first"* ]]
  api_up
  echo '[{"key":"a","name":"4xNomos2_hq_dat2","base":"any","type":"spandrel_image_to_image","source":"/x"}]' > "$FAKE_API_STATE/models.json"
  run "$GS" models sets; echo "$output"
  grep -qE '^ +4k +installed' <<<"$output"
  grep -qE '^ +faces +27 GB to download' <<<"$output"
  grep -qE 'Krea look \(optional\)' <<<"$output"
}

@test "models download: fetches what's missing, shows how far it is, and is done the second time" {
  api_up
  run "$GS" models download pictures 4k; echo "$output"
  [ "$status" -eq 0 ]
  [[ $output == *"Downloading 4 models"* && $output == *"%"* && $output == *"+ MOSS-Image SFT (int8)"* && $output == *"Everything asked for is downloaded"* ]]
  [ "$(wc -l < "$FAKE_API_STATE/installs.jsonl")" -eq 4 ]
  run "$GS" models download pictures
  [ "$output" = "Everything is downloaded." ]
  [ "$(wc -l < "$FAKE_API_STATE/installs.jsonl")" -eq 4 ]
}

@test "models download: a site that can't be reached is named, without the long address" {
  api_up
  printf '{"polls": 2, "fail": {"moss_image": "%s"}}' "X: Pool(host='cdn.example', port=443): Max retries exceeded with url: /a?Signature=secret" > "$FAKE_API_STATE/downloads.json"
  run "$GS" models download pictures; echo "$output"
  [ "$status" -eq 1 ]; [[ $output == *"Couldn't reach cdn.example."* && $output != *Signature* ]]
}

@test "models download all leaves the optional set out" {
  api_up
  run "$GS" models download all
  [ "$status" -eq 0 ]
  ! grep -q krea2_turbo "$FAKE_API_STATE/installs.jsonl"
  grep -q "text_encoder+tokenizer" "$FAKE_API_STATE/installs.jsonl"
}

@test "models download: one that fails is named with the reason, and the others finish" {
  api_up
  echo '{"polls": 2, "fail": {"vae": "OSError: No space left on device"}}' > "$FAKE_API_STATE/downloads.json"
  run "$GS" models download pictures; echo "$output"
  [ "$status" -eq 1 ]
  [[ $output == *"! FLUX.2 VAE: The disk is full."* && $output == *"+ Qwen3.5 9B Encoder (int8)"* && $output == *"1 could not be downloaded"* ]]
}

@test "models download asks for the sign-in first when FLUX.3 needs it, and starts nothing" {
  api_up; echo '"invalid"' > "$FAKE_API_STATE/hf_login"
  run "$GS" models download editing
  [ "$status" -eq 1 ]; [[ $output == *"models sign-in"* && $output == *"accept the licence"* ]]
  [ ! -e "$FAKE_API_STATE/installs.jsonl" ]
  run "$GS" models download 4k; [ "$status" -eq 0 ]
}

@test "models sign-in: the token is never shown, nor an argument" {
  api_up
  WITH_TTY_AFTER="press Enter" run "$REPO/tests/with-tty" hf_good "$GS" models sign-in; echo "$output"
  [ "$status" -eq 0 ]; [[ $output == *"Signed in to Hugging Face."* && $output != *hf_good* ]]
  grep -q hf_good "$FAKE_API_STATE/tokens.jsonl"
  run bash -c "echo hf_wrong | '$GS' models sign-in"
  [ "$status" -eq 1 ]; [[ $output == *"didn't accept that token"* ]]; [[ $output != *hf_wrong* ]]
  run "$GS" models sign-in hf_good; [ "$status" -ne 0 ]
}

@test "models remove: asks, and keeps what another complete set uses" {
  api_up; "$GS" models download pictures editing >/dev/null
  run "$GS" models remove pictures; [ "$status" -eq 1 ]; [ ! -e "$FAKE_API_STATE/removed.jsonl" ]
  run "$REPO/tests/with-tty" n "$GS" models remove pictures; [[ $output == *"Nothing removed"* ]]
  run "$REPO/tests/with-tty" y "$GS" models remove pictures; echo "$output"
  [ "$status" -eq 0 ]; [[ $output == *"MOSS-Image SFT"* && $output != *"FLUX.2 VAE"* ]]
  [ "$(wc -l < "$FAKE_API_STATE/removed.jsonl")" -eq 2 ]
  grep -q "FLUX.2 VAE" "$FAKE_API_STATE/models.json"
  run "$GS" models remove nonsense; [ "$status" -eq 64 ]; [[ $output == *"The sets are:"* ]]
}

@test "the model list is plain JSON after export default, and every set names models that exist" {
  python3 - "$REPO" <<'PY'
import sys
sys.path.insert(0, sys.argv[1] + "/lib")
from model_sets import read_list
d = read_list(sys.argv[1] + "/web/model-list.js")
assert all(m in d["models"] for s in d["sets"].values() for m in s["models"])
names = [s["command"] for s in d["sets"].values()]
assert len(set(names)) == len(names) and "all" not in names
assert all({"name", "gb", "base", "type", "source"} <= set(m) for m in d["models"].values())
PY
}

# --- over SSH ------------------------------------------------------------------------

@test "over SSH with stay-on, an update runs as a job and its lines show here" {
  installed; "$GS" config stay-on yes
  latest_release 1.0.0; installer 0.9.1; publish 0.9.1
  export SSH_CONNECTION="192.0.2.10 1 192.0.2.11 22"
  run "$GS" update --yes; echo "$output"
  [ "$status" -eq 0 ]; [ "$(cat "$H/VERSION")" = 0.9.1 ]
  called "systemd-run .*golem-studio-job-.*update --yes"
  [[ $output == *"goes on if the connection is lost"* && $output == *"[5/5] Switching to Golem Studio 0.9.1"* ]]
  [[ $output != *'{"event"'* ]]
  run "$GS" rollback; echo "$output"; [ "$status" -eq 0 ]; [ "$(cat "$H/VERSION")" = 0.9.0 ]
}

@test "over SSH, a job that fails gives its reason and its exit status" {
  installed; "$GS" config stay-on yes; export SSH_CONNECTION=x
  run "$GS" rollback
  [ "$status" -eq 1 ]; [[ $output == *"no previous release to roll back to"* ]]
}

@test "over SSH without stay-on, or not over SSH, an update runs right here" {
  installed
  latest_release 1.0.0; installer 0.9.1; publish 0.9.1
  SSH_CONNECTION=x run "$GS" update --yes
  [ "$status" -eq 0 ]; ! called "golem-studio-job-"
}
