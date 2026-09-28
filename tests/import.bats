#!/usr/bin/env bats
# Model import: inspect --json, models scan (what's waiting in Downloads), models import and
# models dismiss, against a temporary $HOME.

load helper

setup() {
  common_setup
  M=$HOME/local-ig-models
  D=$HOME/Downloads
  mkdir -p "$M"/{checkpoints,loras,vae,invoke} "$D" "$HOME/local-ig/config"
  export LOCAL_IG_HELPER_PYTHON=python3
  LIG="$REPO/bin/local-ig"
}

teardown() { [[ -n ${FAKE_API_PID:-} ]] && kill "$FAKE_API_PID" 2>/dev/null; return 0; }

j() { python3 -c "import json,sys; d=json.loads(sys.argv[1]); print(eval(sys.argv[2]))" "$output" "$1"; }

lora()  { mkst "$1" lora_unet_input_blocks_4_1.lora_down.weight lora_te2_text_model.x "${@:2}"; old "$1"; }
sdxl()  { mkst "$1" model.diffusion_model.x conditioner.embedders.1.y "${@:2}"; old "$1"; }

# --- inspect --json ------------------------------------------------------------------

@test "inspect --json: checkpoints, LoRAs, embeddings, VAEs, upscalers, FLUX" {
  local t=$BATS_TEST_TMPDIR
  mkst "$t/a.safetensors" model.diffusion_model.x conditioner.embedders.1.y v_pred ztsnr
  run "$LIG" inspect --json "$t/a.safetensors"
  [ "$status" -eq 0 ]
  [ "$(j 'd["kind"], d["base"], d["folder"], d["vpred"], d["ztsnr"], d["label"]')" = "('checkpoint', 'SDXL', 'checkpoints', True, True, 'Checkpoint · SDXL')" ]

  mkst "$t/b.safetensors" lora_unet_input_blocks_4.lora_down.weight lora_te1_x.lora_down.weight
  run "$LIG" inspect --json "$t/b.safetensors"
  [ "$(j 'd["kind"], d["base"], d["folder"], d["vpred"]')" = "('lora', 'SDXL', 'loras', False)" ]

  # diffusers naming: the base comes from the cross-attention width, not the block names
  mkst "$t/b2.safetensors" lora_unet_down_blocks_1_attentions_0_transformer_blocks_0_attn2_to_k.lora_down.weight=4x2048
  run "$LIG" inspect --json "$t/b2.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · SDXL" ]
  mkst "$t/b3.safetensors" lora_unet_down_blocks_0_attentions_0_transformer_blocks_0_attn2_to_k.lora_down.weight=4x768
  run "$LIG" inspect --json "$t/b3.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · SD 1.x" ]
  printf '%s' '{"unet.down_blocks.1.attentions.0.transformer_blocks.0.attn2.to_k.lora_A.weight":{"dtype":"F16","shape":[8,2048],"data_offsets":[0,2]}}' > "$BATS_TEST_TMPDIR/h"
  { python3 -c 'import struct,sys; sys.stdout.buffer.write(struct.pack("<Q", int(sys.argv[1])))' "$(wc -c < "$BATS_TEST_TMPDIR/h")"; cat "$BATS_TEST_TMPDIR/h"; } > "$t/b4.safetensors"
  run "$LIG" inspect --json "$t/b4.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · SDXL" ]      # compact JSON, as the safetensors library writes it
  # no cross-attention (a slider): the UNet's depth tells SDXL from SD 1.x
  mkst "$t/b5.safetensors" lora_unet_down_blocks_1_attentions_0_transformer_blocks_1_attn1_to_k.lora_down.weight
  run "$LIG" inspect --json "$t/b5.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · SDXL" ]
  mkst "$t/b6.safetensors" lora_unet_down_blocks_0_attentions_0_transformer_blocks_0_attn1_to_k.lora_down.weight
  run "$LIG" inspect --json "$t/b6.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · SD 1.x" ]

  mkst "$t/c.safetensors" lora_unet_double_blocks_0_img_attn.lora_down.weight
  run "$LIG" inspect --json "$t/c.safetensors"
  [ "$(j 'd["label"]')" = "LoRA · FLUX" ]

  mkst "$t/d.safetensors" clip_l clip_g
  run "$LIG" inspect --json "$t/d.safetensors"
  [ "$(j 'd["kind"], d["base"], d["folder"]')" = "('embedding', 'SDXL', 'embeddings')" ]

  mkst "$t/e.safetensors" emb_params
  run "$LIG" inspect --json "$t/e.safetensors"
  [ "$(j 'd["label"]')" = "Embedding · SD 1.x" ]

  mkst "$t/f.safetensors" conv_first.weight body.0.rdb1.conv1.weight
  run "$LIG" inspect --json "$t/f.safetensors"
  [ "$(j 'd["kind"], d["folder"]')" = "('upscaler', 'upscale_models')" ]

  mkst "$t/g.safetensors" double_blocks.0.img_attn.qkv.weight single_blocks.0.linear1.weight
  run "$LIG" inspect --json "$t/g.safetensors"
  [ "$(j 'd["label"], d["folder"]')" = "('Checkpoint · FLUX', 'checkpoints')" ]

  mkst "$t/h.safetensors" decoder.conv_in.weight encoder.conv_in.weight
  run "$LIG" inspect --json "$t/h.safetensors"
  [ "$(j 'd["kind"], d["folder"]')" = "('vae', 'vae')" ]
}

@test "inspect --json: GGUF by its architecture key; unreadable and pickle files are unknown" {
  local t=$BATS_TEST_TMPDIR
  mkgguf "$t/flux.gguf" flux
  run "$LIG" inspect --json "$t/flux.gguf"
  [ "$(j 'd["label"], d["readable"]')" = "('Checkpoint · FLUX', True)" ]
  mkgguf "$t/odd.gguf" llama
  run "$LIG" inspect --json "$t/odd.gguf"
  [ "$(j 'd["kind"], d["trained"], d["folder"]')" = "('unknown', 'llama', '')" ]
  echo junk > "$t/x.safetensors"
  run "$LIG" inspect --json "$t/x.safetensors"
  [ "$status" -eq 0 ]
  [ "$(j 'd["kind"], d["readable"]')" = "('unknown', False)" ]
  printf 'PK\x03\x04pickle' > "$t/m.ckpt"
  run "$LIG" inspect --json "$t/m.ckpt"
  [ "$(j 'd["readable"]')" = "False" ]
  run "$LIG" inspect "$t/m.ckpt"
  [ "$status" -eq 1 ]
  [[ $output == *"can run code when it's loaded"* ]]
}

# --- scan ---------------------------------------------------------------------------------

@test "scan: offers finished model files; partial, new, pickle and other files aren't offered" {
  lora "$D/detail.safetensors"
  mkst "$D/growing.safetensors" lora_unet_x.lora_down.weight                   # modified just now
  : > "$D/firefox.safetensors"; echo x > "$D/firefox.safetensors.part"        # Firefox's placeholder
  old "$D/firefox.safetensors" "$D/firefox.safetensors.part"
  echo x > "$D/chrome.safetensors.crdownload"; old "$D/chrome.safetensors.crdownload"
  echo x > "$D/old.ckpt"; echo x > "$D/weights.pt"; echo x > "$D/pytorch_model.bin"
  echo x > "$D/notes.txt"; echo x > "$D/setup.exe.part"
  run "$LIG" models scan --json
  [ "$status" -eq 0 ]
  [ "$(j '[f["name"] for f in d["files"]]')" = "['detail.safetensors']" ]
  [ "$(j 'd["files"][0]["inspect"]["folder"], d["files"][0]["duplicate"], d["files"][0]["same_drive"]')" = "('loras', None, True)" ]
  [ "$(j 'd["dir"] == d["models_dir"].replace("local-ig-models", "Downloads")')" = "True" ]
  run "$LIG" models scan --json
  [ "$(j 'sorted((s["name"], s["reason"].split(";")[0]) for s in d["skipped"])')" = "[('chrome.safetensors.crdownload', 'still downloading'), ('firefox.safetensors', 'still downloading'), ('firefox.safetensors.part', 'still downloading'), ('growing.safetensors', 'still being written'), ('old.ckpt', \"a .ckpt file can run code when it's loaded\"), ('pytorch_model.bin', \"a .bin file can run code when it's loaded\"), ('weights.pt', \"a .pt file can run code when it's loaded\")]" ]
}

@test "scan: duplicates by name and by contents, with the hashes cached" {
  lora "$D/same-name.safetensors"
  cp "$D/same-name.safetensors" "$M/loras/same-name.safetensors"
  sdxl "$D/renamed.safetensors"
  cp "$D/renamed.safetensors" "$M/checkpoints/original.safetensors"
  sdxl "$D/new.safetensors" -- '{"x": "different"}'
  mkdir -p "$BATS_TEST_TMPDIR/bin"
  printf '#!/usr/bin/env bash\necho "$*" >> "%s/hashed"\nexec /usr/bin/sha256sum "$@"\n' "$STUB_DIR" > "$BATS_TEST_TMPDIR/bin/sha256sum"
  chmod +x "$BATS_TEST_TMPDIR/bin/sha256sum"
  PATH=$BATS_TEST_TMPDIR/bin:$PATH run "$LIG" models scan --json
  [ "$status" -eq 0 ]
  [ "$(j '{f["name"]: f["duplicate"] for f in d["files"]}')" = "{'new.safetensors': None, 'renamed.safetensors': {'how': 'contents', 'path': 'checkpoints/original.safetensors'}, 'same-name.safetensors': {'how': 'name', 'path': 'loras/same-name.safetensors'}}" ]
  [ "$(wc -l < "$STUB_DIR/hashed")" -eq 2 ]      # only the same-size pair was hashed
  PATH=$BATS_TEST_TMPDIR/bin:$PATH run "$LIG" models scan
  [ "$(wc -l < "$STUB_DIR/hashed")" -eq 2 ]      # and not again
  [[ $output == *"= renamed.safetensors  already in checkpoints/ as original.safetensors"* ]]
  [[ $output == *"+ new.safetensors  Checkpoint · SDXL  → checkpoints/"* ]]
}

@test "scan: preview images and metadata are listed with their model" {
  lora "$D/detail.safetensors"
  echo png > "$D/detail.preview.png"; echo '{}' > "$D/detail.civitai.info"; echo x > "$D/detailer.png"
  run "$LIG" models scan --json
  [ "$(j 'sorted(c["name"] for c in d["files"][0]["companions"])')" = "['detail.civitai.info', 'detail.preview.png']" ]
}

@test "dismiss: Not these stays dismissed until the file changes; an explicit path still offers it" {
  lora "$D/a.safetensors"; lora "$D/b.safetensors" -- '{"x": "b"}'
  run "$LIG" models dismiss "$D/a.safetensors"
  [ "$status" -eq 0 ]
  run "$LIG" models scan --json
  [ "$(j '[f["name"] for f in d["files"]], [s["reason"] for s in d["skipped"]]')" = "(['b.safetensors'], ['you chose Not these for it'])" ]
  run "$LIG" models scan --json "$D/a.safetensors"
  [ "$(j '[f["name"] for f in d["files"]], d["dir"]')" = "(['a.safetensors'], None)" ]
  run "$LIG" models scan "$D/a.safetensors"
  [[ $output == "Model files in the given paths:"* ]]
  run "$LIG" models scan
  [[ $output == "Model files in ~/Downloads:"* ]]
  touch -d '-1 min' "$D/a.safetensors"      # a new download with the same name
  run "$LIG" models scan --json
  [ "$(j 'len(d["files"])')" = "2" ]
}

@test "scan: an explicit non-model file is listed as not a model" {
  echo x > "$D/cat.jpg"
  run "$LIG" models scan --json "$D/cat.jpg"
  [ "$(j 'd["files"], d["skipped"][0]["reason"]')" = "([], 'not a model file (.safetensors or .gguf)')" ]
}

# --- import ---------------------------------------------------------------------------------

@test "import: on the same drive it's a rename, and the preview and metadata go with it" {
  lora "$D/detail.safetensors"
  echo png > "$D/detail.preview.png"; echo '{}' > "$D/detail.json"
  ino=$(stat -c %i "$D/detail.safetensors")
  run "$LIG" models import "$D/detail.safetensors=loras"
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(stat -c %i "$M/loras/detail.safetensors")" = "$ino" ]
  [ -f "$M/loras/detail.preview.png" ] && [ -f "$M/loras/detail.json" ]
  [ -z "$(ls -A "$D")" ]
  [[ $output == *"detail.safetensors → loras/ (moved)"* ]]
  [[ $output == *"InvokeAI is off; the next start registers them."* ]]
}

@test "import: across drives it copies, verifies, then removes the original, with progress events" {
  export LOCAL_IG_IMPORT_OTHER_DRIVE=1
  sdxl "$D/big.safetensors"
  head -c 3000000 /dev/urandom >> "$D/big.safetensors"; old "$D/big.safetensors"
  echo png > "$D/big.png"
  sum=$(sha256sum < "$D/big.safetensors")
  run "$LIG" --events models import "$D/big.safetensors=checkpoints"
  [ "$status" -eq 0 ]
  [ "$(sha256sum < "$M/checkpoints/big.safetensors")" = "$sum" ]
  [ ! -e "$D/big.safetensors" ] && [ -f "$M/checkpoints/big.png" ] && [ ! -e "$D/big.png" ]
  [ -z "$(find "$M" -name '.*importing')" ]
  grep -q '"event":"progress","file":"big.safetensors","phase":"copying"' <<<"$output"
  grep -q '"phase":"verifying"' <<<"$output"
  grep -q '"event":"result","file":"big.safetensors","folder":"checkpoints","status":"imported"' <<<"$output"
  grep -q '"event":"step","id":"sync","n":2,"of":2' <<<"$output"
  grep -q '"event":"done","exit":0' <<<"$output"
}

@test "import --copy keeps the originals" {
  lora "$D/keep.safetensors"; echo png > "$D/keep.preview.png"
  run "$LIG" models import --copy "$D/keep.safetensors=loras"
  [ "$status" -eq 0 ]
  [ -f "$D/keep.safetensors" ] && [ -f "$M/loras/keep.safetensors" ]
  [ -f "$D/keep.preview.png" ] && [ -f "$M/loras/keep.preview.png" ]
  [[ $output == *"(copied)"* ]]
}

@test "import: a copy that doesn't match keeps the original and leaves no temp file" {
  export LOCAL_IG_IMPORT_OTHER_DRIVE=1
  lora "$D/flaky.safetensors"
  mkdir -p "$BATS_TEST_TMPDIR/bin"
  printf '#!/usr/bin/env bash\n/usr/bin/cp "$@" && echo corrupt >> "${@: -1}"\n' > "$BATS_TEST_TMPDIR/bin/cp"
  chmod +x "$BATS_TEST_TMPDIR/bin/cp"
  PATH=$BATS_TEST_TMPDIR/bin:$PATH run "$LIG" models import "$D/flaky.safetensors=loras"
  [ "$status" -eq 1 ]
  [[ $output == *"the copy didn't match the original; the original is untouched"* ]]
  [ -f "$D/flaky.safetensors" ]
  [ -z "$(ls -A "$M/loras")" ]
}

@test "import: refusals are per file; the rest still go in and nothing is overwritten" {
  lora "$D/good.safetensors" -- '{"x": "good"}'
  lora "$D/taken.safetensors" -- '{"x": "taken"}'; echo mine > "$M/loras/taken.safetensors"
  lora "$D/to-invoke.safetensors" -- '{"x": "i"}'
  lora "$D/nowhere.safetensors" -- '{"x": "n"}'
  echo x > "$D/old.ckpt"; old "$D/old.ckpt"
  mkst "$D/fresh.safetensors" lora_unet_x.lora_down.weight
  run "$LIG" models import "$D/good.safetensors=loras" "$D/taken.safetensors=loras" \
    "$D/to-invoke.safetensors=invoke" "$D/nowhere.safetensors=../../etc" "$D/old.ckpt=checkpoints" \
    "$D/fresh.safetensors=loras"
  echo "$output"
  [ "$status" -eq 1 ]
  [ -f "$M/loras/good.safetensors" ]
  [ "$(cat "$M/loras/taken.safetensors")" = mine ]
  [[ $output == *"taken.safetensors: already in loras/ as taken.safetensors"* ]]
  [[ $output == *"to-invoke.safetensors: invoke/ is Invoke's own folder"* ]]
  [[ $output == *"nowhere.safetensors: ../../etc isn't one of the model folders"* ]]
  [[ $output == *"old.ckpt: a .ckpt file can run code"* ]]
  [[ $output == *"fresh.safetensors: still being written"* ]]
  [[ $output == *"Imported 1 of 6."* ]]
  [ -f "$D/old.ckpt" ] && [ -f "$D/fresh.safetensors" ] && [ -f "$D/to-invoke.safetensors" ]
  [ -z "$(ls -A "$M/invoke")" ]
}

@test "import: refuses a copy that wouldn't fit" {
  export LOCAL_IG_IMPORT_OTHER_DRIVE=1
  lora "$D/huge.safetensors"
  mkdir -p "$BATS_TEST_TMPDIR/bin"
  printf '#!/usr/bin/env bash\necho "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/x 100 100 0 100%% /"\n' > "$BATS_TEST_TMPDIR/bin/df"
  chmod +x "$BATS_TEST_TMPDIR/bin/df"
  PATH=$BATS_TEST_TMPDIR/bin:$PATH run "$LIG" models import "$D/huge.safetensors=loras"
  [ "$status" -eq 1 ]
  [[ $output == *"not enough space"* ]]
  [ -f "$D/huge.safetensors" ]
}

@test "import: a companion whose name is taken stays where it is" {
  lora "$D/x.safetensors"; echo new > "$D/x.preview.png"; echo existing > "$M/loras/x.preview.png"
  run "$LIG" models import "$D/x.safetensors=loras"
  [ "$status" -eq 0 ]
  [ "$(cat "$M/loras/x.preview.png")" = existing ] && [ "$(cat "$D/x.preview.png")" = new ]
  [[ $output == *"left where it was (the name is taken in loras/): x.preview.png"* ]]
}

@test "import: with InvokeAI running, the sync registers the files straight away" {
  lora "$D/fresh-lora.safetensors"
  fake_invoke_api
  run "$LIG" models import "$D/fresh-lora.safetensors=loras"
  echo "$output"
  [ "$status" -eq 0 ]
  grep -q "\"source\": \"$M/loras/fresh-lora.safetensors\", \"inplace\": \"true\"" "$FAKE_API_STATE/installs.jsonl"
  [[ $output == *"Registered 1 new model(s) in place"* ]]
  run "$LIG" models last --json
  [ "$(j 'len(d["registered"])')" = "1" ]
}

@test "import and dismiss: bad arguments are usage errors" {
  run "$LIG" models import "$D/nothing.safetensors"
  [ "$status" -eq 64 ]
  run "$LIG" models import --move "$D/x=loras"
  [ "$status" -eq 64 ]
  run "$LIG" models dismiss
  [ "$status" -eq 64 ]
}
