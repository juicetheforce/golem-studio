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
notified() { grep -qE -- "$1" "$STUB_DIR/notify.log"; }
called()   { grep -q -- "$1" "$STUB_DIR/calls.log"; }

# mkst <file> <tensor-name>... [-- <json metadata>] — a minimal .safetensors with only a header.
mkst() {
  python3 - "$@" <<'PY'
import json, struct, sys
f, rest = sys.argv[1], sys.argv[2:]
meta = None
if "--" in rest:
    i = rest.index("--"); meta = json.loads(rest[i + 1]); rest = rest[:i]
h = {k: {"dtype": "F16", "shape": [1], "data_offsets": [0, 2]} for k in rest}
if meta: h["__metadata__"] = meta
raw = json.dumps(h).encode()
open(f, "wb").write(struct.pack("<Q", len(raw)) + raw + b"\0\0")
PY
}

# make_release <dir> <comfy tag> [local-ig version] — a release tree like the installer unpacks.
make_release() {
  local rel=$1 tag=$2 ver=${3:-0.0.1} f
  mkdir -p "$rel/lock" "$rel/vendor/python/20990101"
  for f in bin lib systemd desktop config install.sh uninstall.sh README.md SETUP.md; do
    cp -r "$REPO/$f" "$rel/"
  done
  # uv tarball
  mkdir -p "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu"
  cp "$REPO/tests/fake-uv" "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu/uv"
  tar -czf "$rel/vendor/uv-x86_64-unknown-linux-gnu.tar.gz" -C "$BATS_TEST_TMPDIR/uvpkg" uv-x86_64-unknown-linux-gnu
  # ComfyUI tarball
  mkdir -p "$BATS_TEST_TMPDIR/comfy-$tag/ComfyUI-$tag"
  echo "print('fake comfy')" > "$BATS_TEST_TMPDIR/comfy-$tag/ComfyUI-$tag/main.py"
  tar -czf "$rel/vendor/ComfyUI-$tag.tar.gz" -C "$BATS_TEST_TMPDIR/comfy-$tag" "ComfyUI-$tag"
  # Python archive (content irrelevant to the fake uv)
  echo "fake python" > "$rel/vendor/python/20990101/cpython-fake.tar.gz"
  echo "torch==0.0 --hash=sha256:$tag" > "$rel/lock/requirements-$tag.txt"
  cat > "$rel/versions.env" <<EOF
LOCAL_IG_VERSION=$ver
COMFY_TAG=$tag
COMFY_URL=https://example.invalid/$tag.tar.gz
COMFY_SHA256=$(sha256sum "$rel/vendor/ComfyUI-$tag.tar.gz" | cut -d' ' -f1)
TORCH_VERSION=0.0
TORCH_BACKEND=cu130
MIN_DRIVER_MAJOR=580
PYTHON_VERSION=3.13.15
PYTHON_BUILD=20990101
PYTHON_ARCHIVE=cpython-fake.tar.gz
PYTHON_URL=https://example.invalid/cpython-fake.tar.gz
PYTHON_SHA256=$(sha256sum "$rel/vendor/python/20990101/cpython-fake.tar.gz" | cut -d' ' -f1)
UV_VERSION=9.9.9
UV_URL=https://example.invalid/uv-x86_64-unknown-linux-gnu.tar.gz
UV_SHA256=$(sha256sum "$rel/vendor/uv-x86_64-unknown-linux-gnu.tar.gz" | cut -d' ' -f1)
EOF
}
