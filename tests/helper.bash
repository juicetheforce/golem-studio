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

# comfy_fixture <tag> — a fake ComfyUI source tarball, served by the curl stub at
# github.com/Comfy-Org/ComfyUI/archive/refs/tags/<tag>.tar.gz. Prints its sha256.
comfy_fixture() {
  local tag=$1 d=$BATS_TEST_TMPDIR/comfy-$1
  mkdir -p "$d/ComfyUI-$tag" "$STUB_DIR/downloads"
  echo "print('fake comfy $tag')" > "$d/ComfyUI-$tag/main.py"
  echo "comfyui-frontend-package==1.0" > "$d/ComfyUI-$tag/requirements.txt"
  tar -czf "$STUB_DIR/downloads/$tag.tar.gz" -C "$d" "ComfyUI-$tag"
  sha256sum "$STUB_DIR/downloads/$tag.tar.gz" | cut -d' ' -f1
}

# latest_release <tag> — what the GitHub API stub reports as ComfyUI's latest release.
latest_release() {
  printf '{"url": "x", "html_url": "https://github.com/Comfy-Org/ComfyUI/releases/tag/%s", "tag_name": "%s", "published_at": "2026-10-01T10:00:00Z"}\n' "$1" "$1" \
    > "$STUB_DIR/downloads/latest"
}

# make_release <dir> <comfy tag> [local-ig version] — a release tree like the installer unpacks.
make_release() {
  local rel=$1 tag=$2 ver=${3:-0.0.1} f sha
  mkdir -p "$rel/lock" "$STUB_DIR/downloads"
  for f in bin lib systemd desktop config install.sh uninstall.sh README.md SETUP.md; do
    cp -r "$REPO/$f" "$rel/"
  done
  mkdir -p "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu"
  cp "$REPO/tests/fake-uv" "$BATS_TEST_TMPDIR/uvpkg/uv-x86_64-unknown-linux-gnu/uv"
  tar -czf "$STUB_DIR/downloads/uv-x86_64-unknown-linux-gnu.tar.gz" -C "$BATS_TEST_TMPDIR/uvpkg" uv-x86_64-unknown-linux-gnu
  sha=$(comfy_fixture "$tag")
  printf 'torch==0.0+cu130 \\\n    --hash=sha256:%s\n' "$tag" > "$rel/lock/requirements-$tag.txt"
  cat > "$rel/versions.env" <<EOF
LOCAL_IG_VERSION=$ver
COMFY_TAG=$tag
COMFY_URL=https://github.com/Comfy-Org/ComfyUI/archive/refs/tags/$tag.tar.gz
COMFY_SHA256=$sha
TORCH_VERSION=0.0
TORCH_BACKEND=cu130
MIN_DRIVER_MAJOR=580
PYTHON_VERSION=3.13.15
UV_VERSION=9.9.9
UV_URL=https://github.com/astral-sh/uv/releases/download/9.9.9/uv-x86_64-unknown-linux-gnu.tar.gz
UV_SHA256=$(sha256sum "$STUB_DIR/downloads/uv-x86_64-unknown-linux-gnu.tar.gz" | cut -d' ' -f1)
EOF
}
