#!/usr/bin/env bats
# The studio page: its server, and how the installer and the commands treat it. The page itself is
# checked in a real browser against a real InvokeAI by tests/check-page.mjs and check-graphs.mjs.

load helper

setup() {
  common_setup
  export GOLEM_STUDIO_MIN_FREE_GB=0
  REL1=$BATS_TEST_TMPDIR/rel1; make_release "$REL1" 1.0.0
  H=$HOME/golem-studio
}

@test "the page server: serves only the web folder, everything else is InvokeAI's" {
  run python3 "$REPO/tests/test_studio_server.py"
  echo "$output"
  [ "$status" -eq 0 ]
}

@test "install puts the page in place, and an upgrade drops files that are gone" {
  "$REL1/install.sh"
  [ -f "$H/lib/studio_server.py" ] && [ -f "$H/lib/studio_pick.py" ] && [ -f "$H/web/index.html" ] && [ -f "$H/web/recipes.js" ]
  touch "$H/web/old.js"
  "$REL1/install.sh"
  [ ! -e "$H/web/old.js" ]
  [ -f "$H/web/index.html" ]
}

@test "an InvokeAI that starts without the page fails its test and is not switched to" {
  touch "$STUB_DIR/no_page"
  run "$REL1/install.sh"
  echo "$output"
  [ "$status" -ne 0 ]
  [[ $output == *"failed its test"* ]]
  [ ! -e "$H/current" ]
}

@test "verify says whether the page answers" {
  "$REL1/install.sh"
  touch "$STUB_DIR/http_up.8188"
  "$H/bin/golem-studio" start --force
  run "$H/bin/golem-studio" verify
  [[ $output == *"page:      ok"* ]]
  touch "$STUB_DIR/no_page"
  run "$H/bin/golem-studio" verify
  [[ $output == *"page:      NOT ANSWERING"* ]]
  run "$H/bin/golem-studio" verify --json
  [[ $output == *'"id":"page","status":"fail"'* ]]
}
