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
