# Model import: plan (0.4.0)

Status: **planned 2026-09-28; the owner answered §5; built on the laptop 2026-09-28 (§6);
released in 0.4.0 as a pre-release for the rig checks in §6**, after 0.3.0 passed its rig
checklist. The design is turn 2 of the
export, 2a and 2b in [design/admin/MOCKUPS.md](../design/admin/MOCKUPS.md). As with every screen,
the mockups guide layout and feel, their values are placeholders, and the app shows real ones
(CLAUDE.md). The owner's guide to it is [MODELS.md](MODELS.md#adding-models-with-the-app).

## 1. What it does

Getting a downloaded model into Invoke becomes one dialog instead of "work out the type, move the
file to the right folder, sync":
1. When the app opens, it looks in `~/Downloads` for model files. If it finds any, it offers to
   import them. The **Add models** button on the Models page, choosing files, and dropping files on
   the page all open the same dialog.
2. The dialog (2b) lists each file with:
   - what `inspect` makes of it: the kind, the base model, the v-pred marker;
   - the folder it suggests, which the owner can change before confirming;
   - its size;
   - whether it's already there, by name or by contents.
3. **Import** moves the files by default, or copies them if **Copy** is chosen. Progress shows for
   large files, and a copy is verified before anything is removed.
4. If InvokeAI is running, a model sync runs straight away, so the models appear in Invoke without
   a restart. If it's off, the next start registers them, as now.

As everywhere, the app stays a front end: the work is a new engine command, `golem-studio models
import`, and its sibling `golem-studio models scan`, with bats tests. The app runs them as jobs and
queries.

## 2. Engine

### `golem-studio inspect --json <file>`, extended

Today `inspect` recognises LoRAs, SDXL and SD 1.x checkpoints and VAEs from the safetensors header.
It gains:
- **embeddings** (textual inversion): `emb_params`, `string_to_param`, or SDXL's `clip_l`/`clip_g`
  pairs;
- **upscalers** (ESRGAN-family keys such as `conv_first.`, `model.0.`, `body.`);
- **FLUX and other diffusion transformers** (`double_blocks.`, …), shown as "checkpoint (FLUX)"
  and the like;
- `--json`: `{kind, base, folder, vpred, ztsnr, trained, readable}`. `folder` is the suggestion;
  `readable: false` for files it can't read.

**Only safetensors headers are read.** `.ckpt`, `.pt`, `.pth` and `.bin` are pickle files, and
reading one safely means not unpickling it. By the owner's answer (§5), they're never offered or
moved, only listed as skipped with the reason. `.gguf` gets its kind from its metadata keys if
they're plain; otherwise it's unknown.

### `golem-studio models scan [--json] [<dir or file>…]`

Lists the model files in `~/Downloads` (the top level only), or in the paths given.
- **Model files:** `.safetensors`, `.ckpt`, `.pt`, `.pth`, `.bin`, `.gguf`.
- **Never offered, never touched:**
  - partial downloads: `*.part`, `*.crdownload`, `*.download`, `*.partial`;
  - a file whose `<name>.part` sits next to it (Firefox keeps an empty placeholder while
    downloading);
  - a file modified in the last 30 seconds (it may still be growing); it's offered at the next
    scan.
- **Duplicates:**
  - **By name:** a file with the same name already in the suggested folder, or anywhere under
    `~/golem-studio-models`.
  - **By contents:** the same size as a file already under `~/golem-studio-models` (including
    `invoke/`), confirmed by sha256. Only same-size files are hashed. Hashes are cached in
    `~/golem-studio/state/model-hashes` by path, size and mtime, so the owner's library isn't re-hashed
    at every scan.
  - A duplicate is reported ("already in loras/ as detail.safetensors") and not imported.
- **Output per file:** path, name, size, mtime, the `inspect --json` result, the duplicate if any,
  and `same_drive` (whether the move would be a rename). It also reports the free space on the
  destination's drive.

### `golem-studio models import [--copy] [--events] <file>=<folder>…`

- **Refuses, per file:**
  - a partial download (the same rules as scan);
  - a folder that isn't one of `GS_MODEL_DIRS`;
  - Invoke's own `invoke/` folder, which Invoke deletes from;
  - a duplicate, by name or contents, checked again at import time.

  It never overwrites. The rest of the files still go.
- **Move (the default):**
  - **Same drive** (`stat -c %d` of both folders): a plain `mv`, which is a rename, so it's
    instant and nothing can be half-written.
  - **Another drive:**
    1. Copy to `<folder>/.<name>.importing`, a hidden temp name so a model sync never sees a
       half-copied file.
    2. Verify the copy with sha256 against the original.
    3. Rename it into place.
    4. Only then remove the original.

    If verifying fails, the copy is deleted, the original stays, and the file is reported as
    failed.
- **`--copy`:** the same copy and verify, and the original stays.
- **Progress (`--events`):**
  - `progress` events every second while copying or hashing: file, done and total MB, and the
    phase (copying, verifying);
  - a `step` per file;
  - a line per result.

  `cp` shows no progress, so the command watches the growing temp file's size. A move within the
  drive is instant and gets no bar.
- **Space:** before copying, it checks free space on the destination drive and refuses the files
  that wouldn't fit.
- **Then:** if InvokeAI is running and answering, `models sync` runs in the same job, and its result
  is part of the job's output and of `models last`. If InvokeAI is off, it says the next start
  registers them.
- **Exit status:** 0 if everything went in, 1 if any file failed, with the reasons in the events.
- **Never deleted:** anything already in `~/golem-studio-models`. The only file ever removed is the
  imported original, after a verified copy (or by the rename itself).

## 3. The app

- **On open:**
  - Run `models scan --json` in the background after the first status.
  - If it finds importable files that aren't duplicates, show a quiet card on the Overview under
    the gauges: "2 model files in Downloads · Import…".
  - The card opens the dialog. The app sends no notification and pops nothing up, so opening the
    app to generate isn't interrupted.
- **Models page (2a):**
  - **Add models** next to **Sync now**.
  - Counts by kind from the last sync (registered, by folder), in place of the mockup's
    placeholder numbers.
  - A drop zone. Files dropped anywhere on the page open the dialog, through a Qt Quick
    `DropArea` with file URLs, which Dolphin provides on Wayland.
- **Choose more:** `QtQuick.Dialogs` `FileDialog`, starting in `~/Downloads`. It's in
  PySide6-Essentials; checked 2026-09-28.
- **The dialog (2b):**
  - **One row per file:**
    - the kind icon (a question mark when unknown);
    - the name, and "→ loras/" under it;
    - a folder menu: Checkpoints, LoRAs, VAEs, Embeddings, Upscalers, then "Other folder…" for
      the rest of `GS_MODEL_DIRS`; an unknown file starts on "Choose a folder…" and blocks
      Import until chosen;
    - a **v-pred** tag when the marker is there;
    - the size.
  - **Duplicates** show as a row that can't be ticked: "Already in checkpoints/ as …".
  - **Move · Copy** as a segmented control, in place of the mockup's "delete the originals"
    checkbox. The line under it gives real numbers: "8.9 GB · moves within the drive" or "8.9 GB
    to copy · 38 GB free".
  - **Import N models** starts the job, and the dialog turns into the progress state: a bar per
    large file with MB done, then "Registering with Invoke…" while the sync runs, then the
    result.
  - Closing the window doesn't stop it; it's a job like the others.
- **Afterwards,** the Models page shows the sync's result, as now.

## 4. Tests

- **bats:**
  - `inspect --json` for each kind, with minimal safetensors headers (`mkst`);
  - `scan`: partial downloads ignored (`.part`, `.crdownload`, a placeholder with a `.part` beside
    it), files that are too new skipped, duplicates by name and by contents, the hash cache;
  - `import`: a rename within a drive; a copy, verify and remove across drives (the test forces
    "another drive" through an override); `--copy` keeps the original; a failed verify keeps the
    original and removes the temp copy; refusals (folder, `invoke/`, duplicate, no space); the
    sync runs only when InvokeAI is on; the events.
- **App tests:** the dialog against the fake CLI with scan scenarios (a clean import, an unknown
  type, a duplicate, a copy across drives); the Overview card; screens loading warning-free.
- **e2e:** a real LoRA dropped into a Downloads folder on another filesystem (`/tmp` is tmpfs on
  the laptop): scan finds it, import copies, verifies and removes the original, and the sync
  registers it in the running InvokeAI.
- **Rig:** a real Civitai download in `~/Downloads`, with the app open while it's still
  downloading (not offered), then offered once it's finished; import; the model is in Invoke's
  picker straight away.

## 5. Questions for the owner (answered 2026-09-28)

Answers:
1. **Not these: yes**, so dismissed files aren't offered again.
2. **Pickle formats: don't offer them.** They can execute code when loaded, and the owner uses only
   `.safetensors`. List them as skipped with the reason, and never move them.
3. **Preview images: yes.** A model's preview image and any metadata file with the same base name
   move with it; the owner notes that Invoke reads those when a model is imported.

The questions as asked:

1. **Offering on open:** the card appears at every app start while importable files remain in
   Downloads. Should it also have **Not these**, remembering the dismissed files by name, size and
   date so they aren't offered again? (Recommended: yes.)
2. **Pickle formats** (`.ckpt`, `.pt`, `.pth`, `.bin`): offer them with the folder left to the
   owner, as planned, or leave them out? Invoke loads them, but golem-studio can't inspect them
   safely. (Recommended: offer them, unknown kind.)
3. **After a move:** nothing else is left in Downloads. Should a model's Civitai preview image
   downloaded beside it (`<name>.preview.png`, `.jpg`) move with it? Invoke doesn't use it.
   (Recommended: no; leave everything but the model alone.)

## 6. Build status and deviations (2026-09-28)

Built on the laptop, in the order of this plan: the engine (§2) with bats tests, the app (§3) with
app tests, and the end-to-end step (§4). Released in 0.4.0 (a pre-release), with the docs
restructure and the app's icon.

Where the build differs from the plan above, or fills in what it left open:
- **Engine:** `lib/models.sh`, sourced by `bin/golem-studio`: `inspect [--json]`, `models scan`,
  `models import`, and a fourth command, `models dismiss`, for Not these. Dismissals are kept in
  `~/golem-studio/state/models-dismissed` by name, size and mtime, so a new download with the same
  name is offered again. They apply only to the Downloads scan: files the owner picks or drops are
  always listed.
- **inspect** also recognises ControlNets, text encoders (CLIP, T5), SD3 checkpoints and LyCORIS
  LoRAs. A LoRA's base comes from its trainer metadata (`ss_base_model_version`,
  `modelspec.architecture`); failing that, from the cross-attention width in the header (to_k's
  input: 2048 SDXL, 768 SD 1.x, 1024 SD 2.x); failing that, from the UNet's shape (SDXL's
  transformer blocks are 2 and 10 deep, SD 1.x's 1). Key names alone mislead: the end-to-end test's
  real SDXL slider LoRA uses diffusers names (`down_blocks`) and has no cross-attention weights,
  and was first reported as SD 1.x. GGUF: the first metadata key when it's
  `general.architecture` (flux, sd3, sdxl, sd1, t5…); anything else is unknown.
- **scan** reports what it doesn't offer, with the reason, in `skipped`: pickles, downloads in
  progress, files under 30 s old, dismissed files, empty files, and (for picked files) anything
  that isn't a model. Offered: `.safetensors`, `.sft` and `.gguf`.
- **Companions** (answer 3): `<base>` plus `.preview.png/.jpg/.jpeg/.webp`, `.png/.jpg/.jpeg/.webp`,
  `.civitai.info`, `.info`, `.civitai.json`, `.metadata.json`, `.json`, `.yaml`, `.yml` and `.txt`,
  listed per file by `scan`, moved or copied the same way as the model. One whose name is taken in
  the target folder stays where it is and is reported. Moving them passed on the rig. **What
  Invoke uses**, from InvokeAI 6.14.2's code (`lora_metadata_extractor.py`, called from
  `_register`, which in-place registration goes through): for LoRAs only, `<stem>.png/.jpg/.jpeg/
  .webp` as the thumbnail and `<stem>.json` for the description and trigger phrases, read once at
  registration. Not `<stem>.preview.png`, and nothing for checkpoints. The owner's premise in §5
  holds for LoRAs with those names.
- **Progress while verifying** reads how far `sha256sum` has got from `/proc/<pid>/fdinfo`, so
  the check has a real bar too.
- **import doesn't take golem-studio's start/stop lock:** it doesn't touch the service, and a long
  copy mustn't block Stop. The app still runs one job at a time.
- **Exit status** counts files only. If the sync afterwards can't register something, the import
  still exits 0 and the Models page shows why, as after any sync.
- **Sync summary:** `models sync` also saves `by_type`, what Invoke has of each type, for 2a's
  cards (models in Invoke, checkpoints, LoRAs, VAE / other).
- **The dialog:** a tick per file (duplicates can't be ticked); **Add N models** is the button;
  **Not these** is only on the Overview's line, which dismisses what it offers; the file picker
  and drops add to the list when the dialog is already open.
- **Found on the way:** `StepRow`'s icon stayed at its last angle when its spinner stopped (also
  on the update screen); fixed.

**Rig checks** for 0.4.0 (run the installer's upgrade over 0.3.0 first). **All passed on
2026-09-28**: downloads offered only once finished, drops and Choose more, the preview moved with
its model (whether Invoke shows it was answered from its code, above), Not these, the icon in the
launcher (after a restart), the Stream Deck, the switcher and the tray (grey off, accent on), and
a clean verify.
- a real Civitai download in `~/Downloads`, with the app open while it's still downloading (not
  offered), then offered once it's finished; import; the model is in Invoke's picker straight
  away;
- dropping a file from Dolphin onto the Models page, and **Choose more** (the file dialog on
  Plasma);
- a model with a Civitai preview image: the image moves with it; note whether Invoke's Model
  Manager shows it;
- **Not these**, then reopening the app: the files aren't offered again;
- also in 0.4.0, **the icon**: the launcher and the Stream Deck's key, the task switcher
  (Alt+Tab) and the taskbar show the new icon, and the tray shows the grey sparkle when Invoke is
  off and the accent one when it's on (a panel icon cache may need a log-out to refresh);
- `golem-studio verify`, pasted back.
