# shellcheck shell=bash
# Model files: what a file is (inspect), what's waiting in Downloads (models scan), and moving files
# into ~/golem-studio-models (models import, models dismiss). Sourced by bin/golem-studio after common.sh.
# shellcheck disable=SC2034  # I_* are read by the callers

# Offered for import. Only formats whose header can be read without running anything.
MODEL_OFFER_EXTS=(safetensors sft gguf)
# Pickle formats: loading one can run code, so they're never offered or moved, only listed.
MODEL_PICKLE_EXTS=(ckpt pt pth bin)
# Browsers' names for a download in progress.
PARTIAL_EXTS=(part crdownload download partial)
# Files with a model's base name that travel with it: Civitai preview images and metadata.
COMPANION_SUFFIXES=(.preview.png .preview.jpg .preview.jpeg .preview.webp .png .jpg .jpeg .webp
  .civitai.info .info .civitai.json .metadata.json .json .yaml .yml .txt)

GS_DOWNLOADS=${GOLEM_STUDIO_DOWNLOADS:-$HOME/Downloads}
SETTLE_SECS=${GOLEM_STUDIO_SETTLE_SECS:-30}          # a file this new may still be growing
HASH_CACHE=$GS_HOME/state/model-hashes          # "<path>\t<size>\t<mtime>\t<sha256>"
DISMISSED=$GS_HOME/state/models-dismissed       # "<name>\t<size>\t<mtime>": "Not these"
IMPORT_TMP=""                                    # a half-made copy, removed if import is interrupted

file_ext() { local n=${1##*/}; [[ $n == *.* ]] || return 0; n=${n##*.}; printf '%s' "${n,,}"; }
in_list() { local x=$1 y; shift; for y; do [[ $x == "$y" ]] && return 0; done; return 1; }
mb() { echo $(( ($1 + 524288) / 1048576 )); }
free_mb() { df -Pk "$1" 2>/dev/null | awk 'NR == 2 { print int($4 / 1024) }'; }
human_size() { awk -v b="$1" 'BEGIN { if (b >= 1073741824) printf "%.1f GB", b / 1073741824; else printf "%d MB", (b + 524288) / 1048576 }'; }

# --- inspect ---------------------------------------------------------------------

# Base model from a trainer's metadata ("sdxl_base_v1-0", "stable-diffusion-xl-v1-base/lora", …).
base_from_arch() {
  local a=${1,,}
  case $a in
    *flux*) echo FLUX ;;
    *sd3*|*stable-diffusion-v3*) echo SD3 ;;
    *xl*) echo SDXL ;;
    *sd_v1*|*sd1*|*stable-diffusion-v1*) echo "SD 1.x" ;;
    *sd_v2*|*sd2*|*stable-diffusion-v2*) echo "SD 2.x" ;;
  esac
}

# inspect_file <file> — sets I_KIND (checkpoint, lora, embedding, vae, upscaler, controlnet,
# text_encoder, unknown), I_BASE, I_LABEL ("LoRA · SDXL"), I_TEXT (inspect's longer wording),
# I_FOLDER (the suggestion, or empty), I_VPRED, I_ZTSNR, I_TRAINED and I_READABLE. Reads only the
# header, so it's instant even on a 7 GB file, and never loads a pickle file.
inspect_file() {
  local f=$1 n hdr ext
  I_KIND=unknown I_BASE="" I_FOLDER="" I_VPRED=false I_ZTSNR=false I_TRAINED="" I_READABLE=false
  I_TEXT=unknown
  ext=$(file_ext "$f")
  if [[ $ext == gguf ]]; then inspect_gguf "$f"; label_kind; return 0; fi
  if in_list "$ext" "${MODEL_PICKLE_EXTS[@]}"; then label_kind; return 0; fi
  n=$(od -An -t u8 -N8 "$f" 2>/dev/null | tr -d ' ')
  if [[ $n =~ ^[0-9]+$ ]] && (( n >= 2 && n <= 100000000 )); then
    hdr=$(dd if="$f" iflag=skip_bytes,count_bytes skip=8 count="$n" bs=1M status=none 2>/dev/null || true)
  fi
  if [[ ${hdr:-} != '{'* ]]; then label_kind; return 0; fi
  I_READABLE=true
  has() { [[ $hdr == *"$1"* ]]; }

  I_TRAINED=$(grep -oE '"(modelspec\.architecture|ss_base_model_version)": *"[^"]*"' <<<"$hdr" | head -1 | cut -d'"' -f4 || true)
  local meta_base; meta_base=$(base_from_arch "$I_TRAINED")

  if has 'lora_unet_' || has '.lora_down.' || has '.lora_A.' || has 'lora_te' || has '.hada_w1_a' || has '.lokr_w1'; then
    I_KIND=lora I_FOLDER=loras I_TEXT="LoRA"
    if [[ -n $meta_base ]]; then I_BASE=$meta_base
    elif has 'double_blocks' || has 'single_transformer_blocks'; then I_BASE=FLUX
    else I_BASE=$(base_from_attn2 "$hdr"); fi
    if [[ -z $I_BASE ]]; then
      # The UNet's shape: SDXL's transformer blocks come 2 and 10 deep, SD 1.x/2.x's only 1, and only
      # SD 1.x/2.x have attention in the first down block.
      if has 'lora_te1_' || has 'lora_te2_' || has 'lora_unet_input_blocks_' || has 'lora_unet_output_blocks_' \
        || [[ $hdr =~ transformer_blocks[._]1[._] ]]; then I_BASE=SDXL
      elif has 'lora_te_' || [[ $hdr =~ down_blocks[._]0[._]attentions ]]; then I_BASE="SD 1.x"; fi
    fi
  elif has '"emb_params"' || has '"string_to_param"' || { has '"clip_l"' && has '"clip_g"'; }; then
    I_KIND=embedding I_FOLDER=embeddings I_TEXT="embedding (textual inversion)"
    if has '"clip_g"'; then I_BASE=SDXL; else I_BASE="SD 1.x"; fi
  elif has '"control_model.' || has '"controlnet_' || has 'input_hint_block'; then
    I_KIND=controlnet I_FOLDER=controlnet I_TEXT="ControlNet" I_BASE=$meta_base
  elif has 'double_blocks.'; then
    I_KIND=checkpoint I_FOLDER=checkpoints I_BASE=FLUX I_TEXT="FLUX checkpoint (not SDXL)"
  elif has 'joint_blocks.'; then
    I_KIND=checkpoint I_FOLDER=checkpoints I_BASE=SD3 I_TEXT="SD3 checkpoint (not SDXL)"
  elif has '"model.diffusion_model.' && has '"conditioner.embedders.1.'; then
    I_KIND=checkpoint I_FOLDER=checkpoints I_BASE=SDXL
    I_TEXT="SDXL checkpoint (Illustrious, NoobAI, Pony and SDXL are all this)"
  elif has '"model.diffusion_model.' && has '"cond_stage_model.'; then
    I_KIND=checkpoint I_FOLDER=checkpoints I_BASE="SD 1.x" I_TEXT="SD 1.x checkpoint (not SDXL)"
  elif has '"model.diffusion_model.'; then
    I_KIND=checkpoint I_FOLDER=checkpoints I_BASE=$meta_base I_TEXT="checkpoint (unrecognised architecture)"
  elif has '"decoder.conv_in.' || has '"first_stage_model.decoder.'; then
    I_KIND=vae I_FOLDER=vae I_TEXT="VAE"
  elif has '"conv_first.' || has '"model.0.' || has '"body.'; then
    I_KIND=upscaler I_FOLDER=upscale_models I_TEXT="upscaler (ESRGAN family)"
  elif has '"encoder.block.0.' || has '"text_model.encoder.'; then
    I_KIND=text_encoder I_FOLDER=text_encoders I_TEXT="text encoder (CLIP or T5)"
  fi
  if [[ $I_KIND != lora ]] && has '"v_pred"'; then I_VPRED=true; fi
  if [[ $I_KIND != lora ]] && has '"ztsnr"'; then I_ZTSNR=true; fi
  label_kind
}

# GGUF: the architecture is the first metadata key ("general.architecture") in files written by
# the gguf library. Anything else stays unknown and the owner picks the folder.
inspect_gguf() {
  local f=$1 klen key off type slen arch
  [[ $(dd if="$f" bs=4 count=1 status=none 2>/dev/null) == GGUF ]] || return 0
  I_READABLE=true
  klen=$(od -An -t u8 -j 24 -N 8 "$f" 2>/dev/null | tr -d ' ')
  [[ $klen =~ ^[0-9]+$ ]] && (( klen > 0 && klen < 256 )) || return 0
  key=$(dd if="$f" iflag=skip_bytes,count_bytes skip=32 count="$klen" status=none 2>/dev/null)
  [[ $key == general.architecture ]] || return 0
  off=$(( 32 + klen ))
  type=$(od -An -t u4 -j "$off" -N 4 "$f" 2>/dev/null | tr -d ' ')
  [[ $type == 8 ]] || return 0
  slen=$(od -An -t u8 -j $(( off + 4 )) -N 8 "$f" 2>/dev/null | tr -d ' ')
  [[ $slen =~ ^[0-9]+$ ]] && (( slen > 0 && slen < 64 )) || return 0
  arch=$(dd if="$f" iflag=skip_bytes,count_bytes skip=$(( off + 12 )) count="$slen" status=none 2>/dev/null)
  I_TRAINED=$arch
  case ${arch,,} in
    flux|sd3|sdxl|sd1)
      I_KIND=checkpoint I_FOLDER=checkpoints I_BASE=$(base_from_arch "$arch")
      [[ ${arch,,} == sd1 ]] && I_BASE="SD 1.x"
      I_TEXT="$I_BASE checkpoint (GGUF)" ;;
    t5*|clip*|umt5*)
      I_KIND=text_encoder I_FOLDER=text_encoders I_TEXT="text encoder (GGUF)" ;;
  esac
}

# Base model from a LoRA's cross-attention width: the text encoder's output that attn2's to_k
# projects, 2048 for SDXL, 768 for SD 1.x, 1024 for SD 2.x. Key names alone can't tell: SDXL LoRAs
# in diffusers naming use down_blocks just like SD 1.x ones.
base_from_attn2() {  # <header JSON>
  local w
  w=$(grep -oE '"[^"]*attn2[._]to_k[._]lora_(down|A)\.weight": *\{[^}]*"shape": *\[ *[0-9]+ *, *[0-9]+ *\]' <<<"$1" \
    | head -1 | grep -oE '[0-9]+ *\]$' | tr -dc '0-9' || true)
  case $w in
    2048) echo SDXL ;; 768) echo "SD 1.x" ;; 1024) echo "SD 2.x" ;;
  esac
}

label_kind() {
  local k
  case $I_KIND in
    checkpoint) k=Checkpoint ;; lora) k=LoRA ;; embedding) k=Embedding ;; vae) k=VAE ;;
    upscaler) k=Upscaler ;; controlnet) k=ControlNet ;; text_encoder) k="Text encoder" ;; *) k=Unknown ;;
  esac
  I_LABEL=$k${I_BASE:+ · $I_BASE}
}

inspect_json() {
  printf '{"kind":%s,"base":%s,"label":%s,"folder":%s,"vpred":%s,"ztsnr":%s,"trained":%s,"readable":%s}' \
    "$(json_str "$I_KIND")" "$(json_str "$I_BASE")" "$(json_str "$I_LABEL")" "$(json_str "$I_FOLDER")" \
    "$I_VPRED" "$I_ZTSNR" "$(json_str "$I_TRAINED")" "$I_READABLE"
}

cmd_inspect() {
  local json=0 f
  [[ ${1:-} == --json ]] && { json=1; shift; }
  (( $# == 1 )) || { usage >&2; exit 64; }
  f=$1
  [[ -f $f ]] || die "no such file: $f"
  inspect_file "$f"
  if (( json )); then inspect_json; echo; return 0; fi
  if [[ $I_READABLE == false ]]; then
    in_list "$(file_ext "$f")" "${MODEL_PICKLE_EXTS[@]}" && die "$f is a pickle file (.$(file_ext "$f")); it can run code when it's loaded, so golem-studio doesn't open it"
    die "$f is not a .safetensors file"
  fi
  echo "file:      $(basename "$f") ($(du -h "$f" | cut -f1))"
  echo "type:      $I_TEXT"
  [[ -n $I_TRAINED ]] && echo "trained:   $I_TRAINED"
  [[ -n $I_FOLDER ]] && echo "folder:    $GS_MODELS/$I_FOLDER/"
  if [[ $I_KIND == lora || $I_KIND == unknown ]]; then
    :
  elif [[ $I_VPRED == true ]]; then
    echo "v-pred:    YES, marked in the file$([[ $I_ZTSNR == true ]] && echo ' (with zero terminal SNR)'). golem-studio models sync"
    echo "           registers it with Prediction Type v_prediction (docs/MODELS.md: V-prediction)."
  elif [[ $I_KIND == checkpoint ]]; then
    echo "v-pred:    no marker. InvokeAI will treat it as a normal (epsilon) model. If the Civitai page"
    echo "           says v-pred / v-prediction, set Prediction Type in Invoke's Model Manager (docs/MODELS.md: V-prediction)."
  fi
  return 0
}

# --- what's waiting in Downloads ---------------------------------------------------

# sha256 of a file, cached by path, size and mtime so the owner's library isn't re-hashed each scan.
file_hash() {
  local f size mtime h=""
  f=$(readlink -f -- "$1"); size=$(stat -c %s -- "$f"); mtime=$(stat -c %Y -- "$f")
  if [[ -f $HASH_CACHE ]]; then
    h=$(P=$f awk -F'\t' -v s="$size" -v m="$mtime" \
      '$1 == ENVIRON["P"] && $2 == s && $3 == m { h = $4 } END { print h }' "$HASH_CACHE")
  fi
  if [[ -z $h ]]; then
    h=$(sha256sum -- "$f" | cut -c1-64)
    mkdir -p "$(dirname "$HASH_CACHE")"
    printf '%s\t%s\t%s\t%s\n' "$f" "$size" "$mtime" "$h" >> "$HASH_CACHE"
  fi
  printf '%s\n' "$h"
}

# Drop cache entries for files that no longer exist, or no longer match.
hash_cache_prune() {
  [[ -f $HASH_CACHE ]] || return 0
  local p s m h
  while IFS=$'\t' read -r p s m h; do
    [[ -f $p && $(stat -c '%s %Y' -- "$p" 2>/dev/null) == "$s $m" ]] && printf '%s\t%s\t%s\t%s\n' "$p" "$s" "$m" "$h"
  done < "$HASH_CACHE" > "$HASH_CACHE.part" || true
  mv -f "$HASH_CACHE.part" "$HASH_CACHE"
}

find_glob_escape() { printf '%s' "$1" | sed 's/[][*?\\]/\\&/g'; }

# An existing copy of <file> under ~/golem-studio-models: prints "<name|contents> <path under it>".
# By name: the same file name in <folder> or anywhere under it. By contents: a file of the same
# size (only those are hashed) with the same sha256, including Invoke's own invoke/ folder.
find_duplicate() {  # <file> [<folder>]
  local f=$1 folder=${2:-} name other size h same
  name=$(basename "$f")
  if [[ -n $folder && -e $GS_MODELS/$folder/$name ]]; then echo "name $folder/$name"; return 0; fi
  other=$(find "$GS_MODELS" -type f -name "$(find_glob_escape "$name")" -print -quit 2>/dev/null || true)
  if [[ -n $other ]]; then echo "name ${other#"$GS_MODELS"/}"; return 0; fi
  size=$(stat -c %s -- "$f")
  same=$(find "$GS_MODELS" -type f -size "${size}c" ! -name '.*' 2>/dev/null || true)
  [[ -n $same ]] || return 0
  h=$(file_hash "$f")
  while IFS= read -r other; do
    [[ $(file_hash "$other") == "$h" ]] && { echo "contents ${other#"$GS_MODELS"/}"; return 0; }
  done <<<"$same"
  return 0
}

# Whether a move is a rename: both on the same filesystem. GOLEM_STUDIO_IMPORT_OTHER_DRIVE=1 (tests)
# makes every move a copy.
same_drive() {  # <file> <dir>
  [[ ${GOLEM_STUDIO_IMPORT_OTHER_DRIVE:-0} == 1 ]] && return 1
  [[ $(stat -c %d -- "$1") == "$(stat -c %d -- "$2")" ]]
}

companions() {  # <model file> — files beside it that travel with it, one per line
  local dir base s
  dir=$(dirname "$1"); base=$(basename "$1"); base=${base%.*}
  for s in "${COMPANION_SUFFIXES[@]}"; do [[ -f $dir/$base$s ]] && printf '%s\n' "$dir/$base$s"; done
  return 0
}

is_dismissed() {  # <file>
  [[ -f $DISMISSED ]] || return 1
  grep -Fxq -- "$(printf '%s\t%s\t%s' "$(basename "$1")" "$(stat -c %s -- "$1")" "$(stat -c %Y -- "$1")")" "$DISMISSED"
}

# Why <file> isn't offered, or nothing if it is. Returns 1 for files that aren't models at all.
not_offered() {  # <file> [explicit]
  local f=$1 ext inner p age
  ext=$(file_ext "$f")
  if in_list "$ext" "${PARTIAL_EXTS[@]}"; then
    inner=$(file_ext "${f%.*}")
    in_list "$inner" "${MODEL_OFFER_EXTS[@]}" "${MODEL_PICKLE_EXTS[@]}" || return 1
    echo "still downloading"; return 0
  fi
  if in_list "$ext" "${MODEL_PICKLE_EXTS[@]}"; then
    echo "a .$ext file can run code when it's loaded; only .safetensors and .gguf are imported"; return 0
  fi
  if ! in_list "$ext" "${MODEL_OFFER_EXTS[@]}"; then
    [[ ${2:-} == explicit ]] || return 1
    echo "not a model file (.safetensors or .gguf)"; return 0
  fi
  for p in "${PARTIAL_EXTS[@]}"; do
    [[ -e $f.$p ]] && { echo "still downloading"; return 0; }
  done
  [[ -s $f ]] || { echo "empty file"; return 0; }
  age=$(( $(date +%s) - $(stat -c %Y -- "$f") ))
  (( age >= SETTLE_SECS )) || { echo "still being written; offered at the next look"; return 0; }
  return 0
}

scan_entry() {  # <file> — sets SCAN_JSON (one offered file) and SCAN_LINE (the text listing)
  local f=$1 size mtime dup="" how rel dest cjson=() c
  size=$(stat -c %s -- "$f"); mtime=$(stat -c %Y -- "$f")
  inspect_file "$f"
  dup=$(find_duplicate "$f" "$I_FOLDER")
  dest=$GS_MODELS/${I_FOLDER:-}
  [[ -d $dest ]] || dest=$GS_MODELS
  local dup_json=null
  if [[ -n $dup ]]; then
    how=${dup%% *}; rel=${dup#* }
    dup_json=$(printf '{"how":%s,"path":%s}' "$(json_str "$how")" "$(json_str "$rel")")
  fi
  while IFS= read -r c; do
    [[ -n $c ]] && cjson+=("$(printf '{"name":%s,"size":%s}' "$(json_str "$(basename "$c")")" "$(stat -c %s -- "$c")")")
  done < <(companions "$f")
  local IFS=,
  SCAN_JSON=$(printf '{"path":%s,"name":%s,"size":%s,"mtime":%s,"inspect":%s,"duplicate":%s,"same_drive":%s,"companions":[%s]}' \
    "$(json_str "$f")" "$(json_str "$(basename "$f")")" "$size" "$mtime" "$(inspect_json)" "$dup_json" \
    "$(same_drive "$f" "$dest" && echo true || echo false)" "${cjson[*]}")
  if [[ -n $dup ]]; then
    SCAN_LINE="  = $(basename "$f")  already in ${rel%/*}/ as ${rel##*/}"
  else
    SCAN_LINE="  + $(basename "$f")  $I_LABEL$([[ $I_VPRED == true ]] && echo ' · v-pred')  → ${I_FOLDER:-(choose a folder)}/  $(human_size "$size")"
  fi
}

cmd_models_scan() {
  local json=0 paths=() explicit="" arg files=() f
  for arg; do
    case $arg in
      --json) json=1 ;;
      -*) usage >&2; exit 64 ;;
      *) paths+=("$arg") ;;
    esac
  done
  if (( ${#paths[@]} )); then
    explicit=explicit
    for arg in "${paths[@]}"; do
      if [[ -d $arg ]]; then
        while IFS= read -r -d '' f; do files+=("$f"); done < <(find "$arg" -maxdepth 1 -type f ! -name '.*' -print0 | sort -z)
      elif [[ -f $arg ]]; then files+=("$(readlink -f -- "$arg")")
      else warn "no such file: $arg"; fi
    done
  elif [[ -d $GS_DOWNLOADS ]]; then
    while IFS= read -r -d '' f; do files+=("$f"); done < <(find "$GS_DOWNLOADS" -maxdepth 1 -type f ! -name '.*' -print0 | sort -z)
  fi
  hash_cache_prune

  local offered=() skipped=() lines=() skip_lines=() reason
  for f in "${files[@]+"${files[@]}"}"; do
    reason=$(not_offered "$f" "$explicit") || continue
    if [[ -z $reason && -z $explicit ]] && is_dismissed "$f"; then reason="you chose Not these for it"; fi
    if [[ -n $reason ]]; then
      skipped+=("$(printf '{"path":%s,"name":%s,"reason":%s}' "$(json_str "$f")" "$(json_str "$(basename "$f")")" "$(json_str "$reason")")")
      skip_lines+=("  - $(basename "$f"): $reason")
      continue
    fi
    scan_entry "$f"
    offered+=("$SCAN_JSON")
    lines+=("$SCAN_LINE")
  done

  if (( json )); then
    local dir=null folders=() d
    [[ -z $explicit ]] && dir=$(json_str "$GS_DOWNLOADS")
    for d in "${GS_MODEL_DIRS[@]}"; do folders+=("$(json_str "$d")"); done
    local IFS=,
    printf '{"dir":%s,"models_dir":%s,"free_mb":%s,"folders":[%s],"files":[%s],"skipped":[%s]}\n' \
      "$dir" "$(json_str "$GS_MODELS")" "$(json_num "$(free_mb "$GS_MODELS")")" "${folders[*]}" \
      "${offered[*]+"${offered[*]}"}" "${skipped[*]+"${skipped[*]}"}"
    return 0
  fi
  local where=${GS_DOWNLOADS/#$HOME/\~}
  [[ -n $explicit ]] && where="the given paths"
  if (( ! ${#lines[@]} && ! ${#skip_lines[@]} )); then
    log "No model files in $where."
    return 0
  fi
  if (( ${#lines[@]} )); then
    log "Model files in $where:"
    printf '%s\n' "${lines[@]}"
  fi
  if (( ${#skip_lines[@]} )); then log "Not offered:"; printf '%s\n' "${skip_lines[@]}"; fi
  log "Import with: golem-studio models import [--copy] <file>=<folder> …  ($(free_mb "$GS_MODELS") MB free)"
}

cmd_models_dismiss() {
  (( $# )) || { usage >&2; exit 64; }
  local f
  mkdir -p "$(dirname "$DISMISSED")"
  for f; do
    [[ -f $f ]] || die "no such file: $f"
    is_dismissed "$f" && continue
    printf '%s\t%s\t%s\n' "$(basename "$f")" "$(stat -c %s -- "$f")" "$(stat -c %Y -- "$f")" >> "$DISMISSED"
  done
  log "Not offered again: $#"
}

# --- import ------------------------------------------------------------------------

# Why <file> can't be imported into <folder>, or nothing.
import_refusal() {  # <file> <folder>
  local f=$1 folder=$2 reason dup
  [[ -f $f ]] || { echo "not found"; return 0; }
  reason=$(not_offered "$f" explicit) || true
  [[ -n $reason ]] && { echo "$reason"; return 0; }
  [[ $folder == invoke ]] && { echo "invoke/ is Invoke's own folder, which it deletes files from; choose another"; return 0; }
  in_list "$folder" "${GS_MODEL_DIRS[@]}" || { echo "$folder isn't one of the model folders"; return 0; }
  dup=$(find_duplicate "$f" "$folder")
  if [[ -n $dup ]]; then local rel=${dup#* }; echo "already in ${rel%/*}/ as ${rel##*/}"; return 0; fi
  return 0
}

# The position of a process's read through <file>, from /proc; 0 if not found.
read_pos() {  # <pid> <file>
  local l
  for l in /proc/"$1"/fd/*; do
    if [[ $(readlink "$l" 2>/dev/null) == "$2" ]]; then
      sed -n 's/^pos:[[:space:]]*//p' "/proc/$1/fdinfo/${l##*/}" 2>/dev/null && return 0
    fi
  done
  echo 0
}

copied_bytes() { stat -c %s -- "$1" 2>/dev/null || echo 0; }

# A progress event about once a second while <pid> runs.
watch_progress() {  # <pid> <name> <phase> <total bytes> <command printing the bytes done…>
  local pid=$1 name=$2 phase=$3 total=$4 i=0
  shift 4
  while (( i == 0 )) || kill -0 "$pid" 2>/dev/null; do
    if (( i % 5 == 0 )); then
      ev progress file "$name" phase "$phase" done_mb "$(mb "$("$@")")" total_mb "$(mb "$total")"
    fi
    sleep 0.2; (( i += 1 ))
  done
}

# Copy <src> to <dest> through a hidden temp name (a model sync skips hidden files), check the
# copy's sha256 against the original, and only then rename it into place. On failure the temp copy
# is removed, <src> is untouched, and FAIL_REASON says why.
copy_verified() {  # <src> <dest> <name for progress>
  local src=$1 dest=$2 name=$3 tmp total pid a b pa pb out
  tmp=$(dirname "$dest")/.$(basename "$dest").importing
  total=$(stat -c %s -- "$src")
  IMPORT_TMP=$tmp
  cp -- "$src" "$tmp" & pid=$!
  CHILDREN=$pid
  watch_progress "$pid" "$name" copying "$total" copied_bytes "$tmp"
  if ! wait "$pid"; then FAIL_REASON="the copy failed"; import_cleanup; return 1; fi

  out=$GS_RUN/golem-studio-import.$$
  sha256sum -- "$src" > "$out.a" & pa=$!
  sha256sum -- "$tmp" > "$out.b" & pb=$!
  CHILDREN="$pa $pb"
  watch_progress "$pb" "$name" verifying "$total" read_pos "$pb" "$tmp"
  wait "$pa" || true; wait "$pb" || true
  CHILDREN=""
  a=$(cut -c1-64 "$out.a" 2>/dev/null || true); b=$(cut -c1-64 "$out.b" 2>/dev/null || true)
  rm -f "$out.a" "$out.b"
  if [[ -z $a || $a != "$b" ]]; then FAIL_REASON="the copy didn't match the original"; import_cleanup; return 1; fi
  if [[ -e $dest ]] || ! mv -T -- "$tmp" "$dest"; then FAIL_REASON="couldn't put the copy in place"; import_cleanup; return 1; fi
  IMPORT_TMP=""
}

import_cleanup() {
  # shellcheck disable=SC2086  # a list of pids
  [[ -n ${CHILDREN:-} ]] && kill $CHILDREN 2>/dev/null
  [[ -n $IMPORT_TMP ]] && rm -f -- "$IMPORT_TMP"
  CHILDREN="" IMPORT_TMP=""
  return 0
}

# Move <src> into <dir> (a rename on the same drive), or copy it (--copy, or another drive: copy,
# verify, then remove the original). Sets FAIL_REASON on failure.
place_file() {  # <src> <dir> <copy 0|1> <name for progress>
  local src=$1 dir=$2 copy=$3 dest
  dest=$dir/$(basename "$src")
  if (( ! copy )) && same_drive "$src" "$dir"; then
    [[ ! -e $dest ]] && mv -n -T -- "$src" "$dest" 2>/dev/null || true
    [[ ! -e $src && -f $dest ]] || { FAIL_REASON="couldn't move it"; return 1; }
  else
    copy_verified "$src" "$dest" "$4" || return 1
    (( copy )) || rm -f -- "$src"
  fi
}

import_result() {  # <file name> <folder> <status> [<reason>]
  ev result file "$1" folder "$2" status "$3" reason "${4:-}"
}

cmd_models_import() {
  local copy=0 pairs=() arg
  for arg; do
    case $arg in
      --copy) copy=1 ;;
      -*) usage >&2; exit 64 ;;
      *=*) pairs+=("$arg") ;;
      *) usage >&2; exit 64 ;;
    esac
  done
  (( ${#pairs[@]} )) || { usage >&2; exit 64; }
  CHILDREN=""
  at_exit import_cleanup
  trap 'exit 143' TERM INT

  local total=${#pairs[@]} i=0 ok=0 failed=0 f folder name reason dir size free c extras kept
  for arg in "${pairs[@]}"; do
    (( i += 1 ))
    f=${arg%=*}; folder=${arg##*=}; name=$(basename "$f")   # folder names never contain "="
    ev_step file "$i" $(( total + 1 )) "$name"
    reason=$(import_refusal "$f" "$folder")
    dir=$GS_MODELS/$folder
    if [[ -z $reason ]]; then
      mkdir -p "$dir"
      extras=$(companions "$f")
      if (( copy )) || ! same_drive "$f" "$dir"; then
        size=$(stat -c %s -- "$f")
        while IFS= read -r c; do [[ -n $c ]] && (( size += $(stat -c %s -- "$c") )); done <<<"$extras"
        free=$(free_mb "$dir")
        (( $(mb "$size") < ${free:-0} )) || reason="not enough space: needs $(human_size "$size"), ${free:-0} MB free"
      fi
    fi
    if [[ -z $reason ]] && ! place_file "$f" "$dir" "$copy" "$name"; then
      reason="$FAIL_REASON; the original is untouched"
    fi
    if [[ -n $reason ]]; then
      (( failed += 1 ))
      import_result "$name" "$folder" failed "$reason"
      warn "$name: $reason"
      continue
    fi
    (( ok += 1 ))
    # Its preview image and metadata go with it. One whose name is taken there stays where it is.
    kept=()
    while IFS= read -r c; do
      [[ -n $c ]] || continue
      if [[ -e $dir/$(basename "$c") ]] || ! place_file "$c" "$dir" "$copy" "$(basename "$c")"; then
        kept+=("$(basename "$c")")
      fi
    done <<<"$extras"
    import_result "$name" "$folder" imported
    log "$name → $folder/ ($( (( copy )) && echo copied || echo moved))"
    if (( ${#kept[@]} )); then log "  left where it was (the name is taken in $folder/): ${kept[*]}"; fi
  done

  ev_step sync $(( total + 1 )) $(( total + 1 )) "Registering with InvokeAI"
  if (( ok )); then
    if unit_active && http_ok "$PORT"; then
      run_models_sync || log "Some files couldn't be registered; Maintenance → Models shows why."
    else
      log "InvokeAI is off; the next start registers them."
    fi
  fi
  log "Imported $ok of $total."
  (( failed == 0 ))
}
