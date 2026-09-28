# Shared setup for bats tests: a fake $HOME, stubbed system commands, and helpers.
REPO=$(cd "$BATS_TEST_DIRNAME/.." && pwd)

common_setup() {
  export HOME=$BATS_TEST_TMPDIR/home
  export STUB_DIR=$BATS_TEST_TMPDIR/stub
  export XDG_RUNTIME_DIR=$BATS_TEST_TMPDIR/run
  export XDG_CONFIG_HOME=$HOME/.config XDG_DATA_HOME=$HOME/.local/share
  export LOCAL_IG_CGROUP_ROOT=$BATS_TEST_TMPDIR/cg
  export LOCAL_IG_STOP_VERIFY_SECS=2
  mkdir -p "$HOME" "$STUB_DIR" "$XDG_RUNTIME_DIR" "$LOCAL_IG_CGROUP_ROOT/fake.slice/local-ig.service"
  export PATH="$REPO/tests/stubs:$PATH"
  echo "1000 24564 3" > "$STUB_DIR/vram"
  : > "$STUB_DIR/calls.log"; : > "$STUB_DIR/notify.log"
}

unit_on()  { touch "$STUB_DIR/active.local-ig.service" "$STUB_DIR/http_up.8188"; }
is_on()    { [[ -f $STUB_DIR/active.local-ig.service ]]; }
gpu()      { echo "$1 24564 $2" > "$STUB_DIR/vram"; }            # gpu <used MB> <util %>
cg_pids()  { printf '%s\n' "$@" > "$LOCAL_IG_CGROUP_ROOT/fake.slice/local-ig.service/cgroup.procs"; }
# fake_app <shown|hidden> — a process that looks like the running Local IG app, with its pid file.
fake_app() {
  python3 -c 'import sys, time; time.sleep(120)' -m local_ig_admin &
  FAKE_APP_PID=$!
  printf '%s\n%s\n' "$FAKE_APP_PID" "$1" > "$XDG_RUNTIME_DIR/local-ig-admin.pid"
}
notified() { grep -qE -- "$1" "$STUB_DIR/notify.log"; }
called()   { grep -q -- "$1" "$STUB_DIR/calls.log"; }

# mkst <file> <tensor-name[=AxB]>... [-- <json metadata>] — a minimal .safetensors with only a header.
mkst() {
  python3 - "$@" <<'PY'
import json, struct, sys
f, rest = sys.argv[1], sys.argv[2:]
meta = None
if "--" in rest:
    i = rest.index("--"); meta = json.loads(rest[i + 1]); rest = rest[:i]
h = {k.split("=")[0]: {"dtype": "F16", "shape": [int(d) for d in k.split("=")[1].split("x")] if "=" in k else [1],
                       "data_offsets": [0, 2]} for k in rest}
if meta: h["__metadata__"] = meta
raw = json.dumps(h).encode()
open(f, "wb").write(struct.pack("<Q", len(raw)) + raw + b"\0\0")
PY
}

# latest_release <version> — what the GitHub API stub reports as InvokeAI's latest release, and
# the files lib/invoke-lock.sh fetches for it (pyproject.toml, uv.lock, pins.json, PyPI index).
latest_release() {
  local v=$1 dl=$STUB_DIR/downloads
  mkdir -p "$dl"
  printf '{"url": "x", "html_url": "https://github.com/invoke-ai/InvokeAI/releases/tag/v%s", "tag_name": "v%s", "published_at": "2026-10-01T10:00:00Z", "body": "%s"}\n' \
    "$v" "$v" '## New Features\r\n* Custom fonts for the Canvas text tool (@DustyShoe)\r\n\r\n## Bug fixes\r\n* Fix the I hotkey by @someone in https://github.com/invoke-ai/InvokeAI/pull/1\r\n\r\n## New Contributors\r\n* @someone made their first contribution' > "$dl/latest"
  echo "[project]" > "$dl/pyproject.toml"
  echo "# fake uv.lock for $v" > "$dl/uv.lock"
  echo '{ "python": "3.12" }' > "$dl/pins.json"
  printf '<a href="https://files/invokeai-%s-py3-none-any.whl#sha256=%064d">x</a>\n' "$v" 7 > "$dl/invokeai"
}

# make_release <dir> <invoke version> [local-ig version] — a release tree like the installer unpacks.
make_release() {
  local rel=$1 inv=$2 ver=${3:-0.0.1} f
  mkdir -p "$rel/lock" "$STUB_DIR/downloads"
  for f in bin lib systemd desktop config install.sh uninstall.sh README.md SETUP.md; do
    cp -r "$REPO/$f" "$rel/"
  done
  mkdir -p "$rel/app" "$rel/docs"
  cp -r "$REPO/app/local_ig_admin" "$REPO/app/qml" "$rel/app/"
  cp "$REPO"/docs/{FIRST-IMAGE,MODELS,TROUBLESHOOTING,COMMANDS}.md "$rel/docs/"
  cp "$REPO/lock/admin.txt" "$rel/lock/"
  # The Phosphor icon font, as npm's tarball lays it out.
  mkdir -p "$BATS_TEST_TMPDIR/phpkg/package/src/regular" "$BATS_TEST_TMPDIR/phpkg/package/src/fill"
  echo ttf > "$BATS_TEST_TMPDIR/phpkg/package/src/regular/Phosphor.ttf"
  echo ttf > "$BATS_TEST_TMPDIR/phpkg/package/src/fill/Phosphor-Fill.ttf"
  echo MIT > "$BATS_TEST_TMPDIR/phpkg/package/LICENSE"
  tar -czf "$STUB_DIR/downloads/web-9.9.9.tgz" -C "$BATS_TEST_TMPDIR/phpkg" package
  mkdir -p "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu"
  cp "$REPO/tests/fake-uv" "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu/uv"
  tar -czf "$STUB_DIR/downloads/uv-x86_64-unknown-linux-gnu.tar.gz" -C "$BATS_TEST_TMPDIR/uvpkg" uv-x86_64-unknown-linux-gnu
  printf 'torch==0.0+cu128 ; sys_platform == '"'"'linux'"'"' \\\n    --hash=sha256:aa\ninvokeai==%s \\\n    --hash=sha256:%s\n' \
    "$inv" "$(printf '%064d' 1)" > "$rel/lock/invokeai-$inv.txt"
  cat > "$rel/versions.env" <<EOF
LOCAL_IG_VERSION=$ver
ENGINE=invokeai
INVOKE_VERSION=$inv
TORCH_EXTRA=cuda
TORCH_BACKEND=cu128
MIN_DRIVER_MAJOR=570
PYTHON_VERSION=3.12.14
UV_VERSION=9.9.9
UV_URL=https://github.com/astral-sh/uv/releases/download/9.9.9/uv-x86_64-unknown-linux-gnu.tar.gz
UV_SHA256=$(sha256sum "$STUB_DIR/downloads/uv-x86_64-unknown-linux-gnu.tar.gz" | cut -d' ' -f1)
ADMIN_PYTHON_VERSION=3.12.14
PHOSPHOR_VERSION=9.9.9
PHOSPHOR_URL=https://registry.npmjs.org/@phosphor-icons/web/-/web-9.9.9.tgz
PHOSPHOR_SHA256=$(sha256sum "$STUB_DIR/downloads/web-9.9.9.tgz" | cut -d' ' -f1)
EOF
}

# comfy_install — a local-ig 0.1.x (ComfyUI) install as v0.1.2 left it, with user data.
comfy_install() {
  local h=$HOME/local-ig
  mkdir -p "$h"/{bin,config,input,temp,backups,cache,python/cpython-3.13.15-linux-x86_64-gnu} \
    "$h/releases/v0.37.0-aaaa1111/.venv/bin" "$h/releases/v0.36.0-bbbb2222" \
    "$HOME/local-ig-user/default/workflows" "$HOME/local-ig-models/checkpoints" "$HOME/Pictures/local-ig"
  touch "$h/.local-ig-install" "$h/config/extra_model_paths.yaml" "$h/backups/comfyui.db.v0.36.0-bbbb2222"
  echo 0.1.2 > "$h/VERSION"
  printf 'COMFY_TAG=v0.37.0\nSOURCE=installer\n' > "$h/releases/v0.37.0-aaaa1111/.release"
  ln -s releases/v0.37.0-aaaa1111 "$h/current"; ln -s releases/v0.36.0-bbbb2222 "$h/previous"
  printf 'PORT=8188\nEXTRA_ARGS=\nGPU_MAX_VRAM_MB=8192\n' > "$h/config/local-ig.conf"
  cp "$REPO/bin/local-ig" "$h/bin/local-ig"; mkdir -p "$h/lib"; cp "$REPO/lib/"*.sh "$h/lib/"
  echo db > "$HOME/local-ig-user/comfyui.db"
  echo '{}' > "$HOME/local-ig-user/default/workflows/wallpaper.json"
  echo model > "$HOME/local-ig-models/checkpoints/noob.safetensors"
  echo png > "$HOME/Pictures/local-ig/ComfyUI_00001_.png"
}

# fake_invoke_api — start a fake InvokeAI model-manager API on a free port; sets PORT in the config.
fake_invoke_api() {
  export FAKE_API_STATE=$BATS_TEST_TMPDIR/api
  mkdir -p "$FAKE_API_STATE"
  [[ -f $FAKE_API_STATE/models.json ]] || echo '[]' > "$FAKE_API_STATE/models.json"
  python3 "$REPO/tests/fake-invoke-api.py" "$FAKE_API_STATE" > "$FAKE_API_STATE/port" 2>"$FAKE_API_STATE/log" &
  FAKE_API_PID=$!
  local i; for i in $(seq 50); do [[ -s $FAKE_API_STATE/port ]] && break; sleep 0.1; done
  API_PORT=$(cat "$FAKE_API_STATE/port")
  mkdir -p "$HOME/local-ig/config"
  echo "PORT=$API_PORT" >> "$HOME/local-ig/config/local-ig.conf"
  touch "$STUB_DIR/active.local-ig.service" "$STUB_DIR/http_up.$API_PORT"
}

# mkgguf <file> <architecture> — a minimal GGUF header whose first metadata key is
# general.architecture, as the gguf library writes it.
mkgguf() {
  python3 - "$1" "$2" <<'PY'
import struct, sys
key, val = b"general.architecture", sys.argv[2].encode()
raw = b"GGUF" + struct.pack("<IQQ", 3, 0, 1) + struct.pack("<Q", len(key)) + key \
    + struct.pack("<IQ", 8, len(val)) + val
open(sys.argv[1], "wb").write(raw)
PY
}

# old <file>… — make files look finished downloading (older than models scan's 30 s).
old() { touch -d '-2 min' "$@"; }
