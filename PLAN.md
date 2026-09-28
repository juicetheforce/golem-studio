# local-ig — Plan

Status: **v0.2.0 (InvokeAI) released and proven on the rig and from the laptop (2026-09-28).
Now building: the admin app (§16), to the approved plan in [docs/ADMIN-PLAN.md](docs/ADMIN-PLAN.md).** Short progress note: [docs/PROGRESS.md](docs/PROGRESS.md).
Researched 2026-09-27; every version below was checked against upstream that day.

## 1. Goal

Run **InvokeAI** on the gaming rig as an on/off service. You turn it on only when you want it.
When it's off, it leaves no VRAM, RAM or processes behind. You control it from a desktop
launcher or a Stream Deck button on the rig, and use it in a browser on the rig or on the laptop
over the home LAN. InvokeAI replaced ComfyUI in v0.2.0, because the owner doesn't want to work
in a node graph.

## 2. Machines

| | Rig | Laptop |
|---|---|---|
| OS | Nobara 44, Plasma 6.7.4 | Fedora 44 KDE |
| GPU | RTX 4090 24 GB, driver 595.99 (Nobara's packaged driver; it lags upstream on purpose, for stability) | – |
| Role | Runs InvokeAI; installs **only from GitHub release downloads** | Development, tests, cutting releases; uses InvokeAI in a browser |
| Dev tools | None; none will be installed | Only what's needed to develop and test this repo (see §11) |
| Address | **10.10.51.45** (DHCP reservation) | DHCP; only needs to reach the rig |

## 3. Pinned versions (verified 2026-09-28)

| Component | Pin | Source / reason |
|---|---|---|
| InvokeAI | **6.14.2** (released 2026-09-27) | `gh release list -R invoke-ai/InvokeAI`. A bug-fix release, including a path-traversal security fix. |
| Python | **3.12.14**, uv-managed | Invoke requires 3.11–3.12 and its `pins.json` says 3.12. 3.12.14 is the newest patch uv offers. |
| PyTorch | **torch 2.7.1+cu128**, torchvision 0.22.1+cu128 | Invoke's Linux install docs say to use `--torch-backend=cu128` for NVIDIA. Invoke's own launcher installs `invokeai[cuda]` from the release's frozen `uv.lock`, and that's this set. The docs' plain `invokeai` + cu128 route would resolve torch 2.11, which Invoke doesn't ship. |
| Driver | ≥ 570 (`MIN_DRIVER_MAJOR`) | CUDA 12.8 wheels. The rig's 595.99 is fine. |
| uv | 0.12.19, sha256 pinned | Downloaded from its GitHub release at install time. |

**The lock:** `scripts/lock.sh` (laptop) and `local-ig update` (rig) share `lib/invoke-lock.sh`.
It works like this:
1. Fetch the release's `pyproject.toml`, `uv.lock` and `pins.json` from
   raw.githubusercontent.com.
2. Run `uv export --frozen --no-dev --extra cuda --no-emit-project`, which gives 149 hashed
   packages.
3. Append `invokeai==<version>` with the wheel's sha256, taken from PyPI's simple index.

The rig installs with `uv pip sync --require-hashes --torch-backend cu128`. That sync was tested
on the laptop on 2026-09-28: every hash verified, and it gave torch 2.7.1+cu128 (CUDA 12.8) with
invokeai 6.14.2, a 7.8 GB venv.

## 4. Layout on the rig

```
~/local-ig/                          ← install folder; everything here is disposable
  bin/local-ig  bin/uv               control script (symlinked from ~/.local/bin/local-ig), pinned uv
  lib/                               common.sh, release.sh, invoke-lock.sh, models_sync.py
  python/                            uv-managed CPython 3.12 (UV_PYTHON_INSTALL_DIR)
  cache/                             uv cache, downloads, torchinductor/triton caches
  releases/invokeai-<ver>-<lockhash>/.venv   one venv per release; .release, requirements.lock
  current  -> releases/…             what the service runs
  previous -> releases/…             rollback target (only one previous kept)
  backups/invokeai.db.<release>      database snapshot taken before each switch
  config/local-ig.conf               port, GPU thresholds, AUTO_SYNC_MODELS

~/local-ig-user/                     ← kept by uninstall unless --purge-user
  invokeai/                          InvokeAI root: invokeai.yaml, databases/invokeai.db, style
                                     presets, workflow thumbnails, fonts, nodes
  comfyui-legacy/                    ComfyUI's settings, workflows and database from 0.1.x

~/local-ig-models/                   ← your model files; never touched by install/update/uninstall
  checkpoints/ loras/ vae/ embeddings/ controlnet/ upscale_models/ …   registered in place
  invoke/                            Invoke's own models folder (INVOKEAI_MODELS_DIR): starter
                                     models and URL downloads. Invoke deletes files only in here.

~/Pictures/local-ig/                 ← INVOKEAI_OUTPUTS_DIR; never touched unless asked
  images/<uuid>.png  images/thumbnails/   Invoke's images (UUID names; gallery lives in the DB)
  tensors/ conditioning/             Invoke's ephemeral caches (it cleans them itself)
  ComfyUI_*.png                      images from the ComfyUI days
```

## 5. systemd user service

`~/.config/systemd/user/local-ig.service` (source: `systemd/local-ig.service`; install.sh fills
in the absolute paths):

```ini
[Service]
Type=exec
Environment=PORT=8188
EnvironmentFile=-~/local-ig/config/local-ig.conf
Environment=TORCHINDUCTOR_CACHE_DIR=… TRITON_CACHE_DIR=…
Environment=INVOKEAI_HOST=0.0.0.0 INVOKEAI_OUTPUTS_DIR=~/Pictures/local-ig INVOKEAI_MODELS_DIR=~/local-ig-models/invoke
Environment=INVOKEAI_LOG_FORMAT=plain
ExecStart=/usr/bin/env INVOKEAI_PORT=${PORT} ~/local-ig/current/.venv/bin/invokeai-web --root ~/local-ig-user/invokeai
KillMode=control-group      # SIGTERM then SIGKILL to EVERY process in the cgroup
TimeoutStopSec=20
SendSIGKILL=yes
Restart=no                  # a crash stays stopped; no surprise VRAM use mid-game
# Deliberately NO [Install] section: it can never be enabled.
```

- The `INVOKEAI_*` environment variables override `invokeai.yaml`. That way LAN access, the
  image folder and Invoke's models folder can't be changed by accident from Invoke's settings.
- `invokeai.yaml` is written once and then left to the owner. It sets:
  - `hashing_algorithm: blake3_multi`, for fast hashing on NVMe;
  - `patchmatch: false`: PatchMatch needs system OpenCV to build, so outpainting uses the LaMa
    infill;
  - commented-out `remote_api_tokens` lines for a Civitai key.

**Stop verification** works the same as with ComfyUI:
1. Record the cgroup's PIDs and the VRAM in use.
2. `systemctl --user stop`.
3. Check that none of those PIDs are still alive or listed by `nvidia-smi --query-compute-apps`.
4. Report the VRAM freed in a notification.

## 6. Control script: `local-ig`

| Command | Behaviour | Exit |
|---|---|---|
| `start [--open] [--force]` | GPU check → `systemctl --user start` → poll `/api/v1/app/version` until it answers (180 s) → notification, `xdg-open` if `--open` → background `models sync --notify` if `AUTO_SYNC_MODELS=1` | 0 / 1 failed / 2 GPU busy |
| `stop` | Stop + verification (§5) → "InvokeAI is off. Freed X GB VRAM". | 0 / 1 leftovers |
| `toggle [--open]` | `start` if off, `stop` if on. | as above |
| `status` | Prints exactly `on` or `off`. | **0 = on, 1 = off** |
| `models sync [--json] [--notify]` | Registers files in `~/local-ig-models` (not `invoke/`) that Invoke doesn't know, in place, via Invoke's API. Files with the `v_pred` marker get `prediction_type: v_prediction`. Reports registered, known, duplicates, failures and missing files; never removes anything. Runs `lib/models_sync.py` with the release's Python. | 0 / 1 failures / needs Invoke running |
| `update [--check] [--yes]` | Newest InvokeAI from **its own lock** (§8): preview with a driver check, confirm, build beside, smoke test, switch. | 0 / 1 |
| `rollback` | Stop if running, swap `current`/`previous`, restore that release's database backup. | |
| `uninstall [--purge-…]` | Runs `~/local-ig/uninstall.sh`. | |
| `inspect <file>` | Reads a `.safetensors` header: type, SDXL or not, target folder, `v_pred`/`ztsnr` markers, and what Invoke will do with it. | 0 / 1 |
| `verify` | Self-check to paste back: unit, paths, driver, torch/CUDA, InvokeAI version, LAN, models registered. | |

The GPU-busy check, the lock (`flock`), the notifications, the desktop launcher (`toggle --open`)
and the Stream Deck setup are unchanged from 0.1.x.

**For the admin app** (docs/ADMIN-PLAN.md §5, built 2026-09-28): `status --json`, `queue`,
`stop --when-idle | --cancel-queue | --abort-wait` (graceful stops that respect Invoke's queue),
`--events` (JSON-line progress), `job run/list` (detached commands in transient user units),
`update --check --json [--quick]` (with Invoke's release notes), `releases --json`, `verify --json`,
`models last --json`, `logs --json`, `open`, and `uninstall --plan --json` / `--confirm`. Update
refuses a CUDA build whose driver requirement local-ig doesn't know.

## 7. Laptop access

InvokeAI listens on `0.0.0.0:8188` from the first start; the port stayed the same as with
ComfyUI. The laptop uses **http://10.10.51.45:8188**. There are **no firewall changes**, and
nothing system-wide. Invoke's optional login (`multiuser`) stays off.

## 8. Installer, install.sh, `local-ig update`, uninstall

**Release format:**
- Each GitHub release publishes one asset, the small self-extracting installer
  **`local-ig-install-<version>.sh`**. It's a bash header (`installer/stub.sh`) plus a gzipped tar
  of this repo's files.
- The installer checks the payload's SHA-256, unpacks it to a `mktemp` dir, and runs
  `install.sh`, or `uninstall.sh` with `--uninstall`. It removes the temp dir on exit.
  `--check` verifies only.
- The release notes carry the install, update and uninstall commands.
- The private repo is never contacted from the rig.

**install.sh** is idempotent, safe to re-run, and upgrades in place:
1. Preflight: the required commands exist, the NVIDIA driver is ≥ 570, and it's not run as root.
2. On an existing install, stop the service if it's running; start it again at the end.
3. Install local-ig's own files. `local-ig.conf` and `invokeai.yaml` are written **only if
   absent**. Create the model folders, `invoke/` and the images folder.
4. Ensure uv (downloaded, sha256 checked) and the Python it manages.
5. Decide on the InvokeAI release:
   - Build it if there's none yet, the current one is ComfyUI, or the installer's tested version
     is newer.
   - Keep the current one if it came from `local-ig update` and is the same or newer; an
     installer never downgrades.
   - Building means: `uv venv` with Python 3.12, `uv pip sync --require-hashes` from the lock, a
     smoke test, then the switch.
6. **Migrating from 0.1.x (ComfyUI)**, only after InvokeAI is current:
   - Delete the ComfyUI releases and the dangling `previous` link. There's no cross-engine
     rollback.
   - Delete `backups/comfyui.db.*`, `extra_model_paths.yaml`, `input/`, `temp/`, and Python 3.13
     (`uv python uninstall`).
   - Move everything in `~/local-ig-user/` except `invokeai/` into `comfyui-legacy/`. Name
     clashes get a timestamp suffix.
   - Models, images and `local-ig.conf` are kept. `EXTRA_ARGS` is now ignored.
7. Install the unit (never enabled), the launcher and the `~/.local/bin` symlink.

**`local-ig update`** moves to InvokeAI's newest release without a new installer:
1. It refuses on a ComfyUI install; the 0.2 installer migrates those. Otherwise it asks the
   GitHub API for `invoke-ai/InvokeAI`'s latest release, and stops if that isn't newer.
2. `lib/invoke-lock.sh` builds the new lock from **that release's own `uv.lock`**, the set Invoke
   tested and its launcher installs, plus the wheel hash from PyPI. It also reads the release's
   Python version from `pins.json`.
3. **Driver check:** the lock's CUDA build tag determines the driver it needs (cu12x → ≥ 525 through
   CUDA minor-version compatibility, cu13x → ≥ 580). That's compared with `nvidia-smi`. If the
   driver is too old, the update is refused even with `--yes`, because Nobara lags upstream.
4. **Preview:**
   - InvokeAI old → new, with release date and link;
   - the Python version;
   - the driver line;
   - the package diff for Linux x86_64 (the current release's lock vs the new one), with key
     packages first.

   Then ask [y/N]. `--check` stops after the preview, `--yes` skips the question, and without a
   terminal it refuses unless given `--yes`.
5. Build next to the running version, smoke-test it, and only if that passes: stop if running,
   switch, and start again.

**Building and switching** (`lib/release.sh`, shared):
- **Release dir:** `releases/invokeai-<ver>-<lockhash>`. Its `.release` file records `ENGINE`,
  `VERSION`, `SOURCE` (installer or update), `PYTHON` and `BUILT`. A copy of the lock is kept as
  `requirements.lock`.
- **Smoke test:** a transient unit runs `invokeai-web` on 127.0.0.1:18188 with a throwaway root,
  outputs and models dir, and `INVOKEAI_USE_MEMORY_DB=true`.
  - It must answer `/api/v1/app/version` within 180 s.
  - `torch.cuda.is_available()` must be true on the rig.
- **Switch:**
  1. Back up `invokeai.db` (+ `-wal`/`-shm`) for the outgoing release. The service is stopped
     at this point, and a newer Invoke migrates the database on its first start.
  2. Point `previous` at the old release and `current` at the new one, then prune the rest.
- **Rollback** swaps the links back and restores that release's database backup.

**uninstall.sh** is also available as `local-ig uninstall` and
`bash local-ig-install-<v>.sh --uninstall`.
- It removes `~/local-ig`, the unit, the launcher and the symlink.
- It keeps `~/local-ig-models`, `~/Pictures/local-ig` and `~/local-ig-user`, including
  `comfyui-legacy/`.
- `--purge-models`, `--purge-images` and `--purge-user` each need a typed confirmation. The
  `--purge-user` prompt explains that it removes Invoke's settings and database (gallery, boards,
  model list), the workflows, and the ComfyUI leftovers.

## 9. Repo layout

```
bin/local-ig              control script (start/stop/toggle/status, models sync, update, rollback,
                          uninstall, inspect, verify)
install.sh uninstall.sh
installer/stub.sh         self-extracting installer header
lib/common.sh             paths, logging, config, uv env, GPU helpers, release links, DB backup, rollback
lib/release.sh            download, build, smoke test, driver check (install.sh and update)
lib/invoke-lock.sh        Invoke's uv.lock → hashed requirements + invokeai wheel hash (laptop and rig)
lib/models_sync.py        in-place model registration through Invoke's API (stdlib only)
lib/update_preview.py     update --check --json: GitHub's release JSON and notes → the preview (stdlib only)
systemd/local-ig.service
desktop/local-ig.desktop.in  desktop/local-ig.svg
config/local-ig.conf.default  config/invokeai.yaml.in
versions.env              INVOKE_VERSION, TORCH_EXTRA/BACKEND, MIN_DRIVER_MAJOR, PYTHON_VERSION, UV_*
lock/invokeai-<version>.txt
scripts/lock.sh           regenerate the lock (laptop)
scripts/build-installer.sh  pack a release tree into local-ig-install-<version>.sh
scripts/release.sh        lint + test + build installer + gh release create with the commands (laptop)
scripts/e2e-cpu.sh        laptop end-to-end test (§11)
tests/                    bats tests; stubs for nvidia-smi/systemctl/notify-send/curl/uv; a fake Invoke API
```

## 10. Build order and progress

1. ✅ **v0.1.x (ComfyUI)**:
   - service, control script, installer, update/rollback and uninstall;
   - the self-extracting installer;
   - laptop end-to-end tests, and a kill test for SIGTERM-ignoring children, `setsid` daemons
     and `nohup` children.
2. ✅ **v0.2.0 (InvokeAI)**, built 2026-09-28:
   - the Invoke lock and a cu128 sync check;
   - the unit, `invokeai.yaml`;
   - `models sync` with v-pred handling;
   - `update` from Invoke's own lock, with the driver check;
   - database backup/restore;
   - the ComfyUI migration;
   - docs.
   - Tests: 88 bats tests and the end-to-end test (§11).
3. ✅ **Proven on the rig, 2026-09-28**: v0.2.0 passes on the rig and from the laptop.
   - The driver was 595.99.02; `nvidia-smi` showed the RTX 4090 at CUDA 13.2.
   - VRAM before `local-ig start`: **1,773 MiB**. That's the desktop, Steam and Battle.net.
   - With a model loaded: **9,752 MiB**. Invoke's Python process
     (`…invokeai-6.14.2-0ae8298d/.venv/bin/python`) used 7,676 MiB.
   - After `local-ig stop`: **1,766 MiB**, and Invoke's process was gone from `nvidia-smi`. All
     the VRAM Invoke used was released.
   - `start --open` opened the UI, and the laptop reached it at http://10.10.51.45:8188.
   - Doc fixes it turned up:
     - Invoke's Scan Folder and Local Path don't expand `~`; use the full path.
     - The Negative Prompt is hidden behind a button beside the positive prompt; save a standard
       negative as a Style Preset.

     README and SETUP are updated with both.
4. ⏭ **Next: the admin app (§16).** Write the detailed plan first and get it reviewed; build only
   after that.

## 11. Testing: what can and can't be proven on the laptop

| On the laptop | Only on the rig |
|---|---|
| shellcheck on everything | Real CUDA with torch cu128 on driver 595.99 |
| 88 bats tests: control script, installer, upgrade and migration, update with the driver check, rollback with DB restore, uninstall, models sync against a fake Invoke API | VRAM freed after stop (`nvidia-smi`) |
| The cu128 lock syncs with every hash verified | GPU-busy threshold against a real game |
| `scripts/e2e-cpu.sh`, with CPU torch and real systemd (below) | Your real checkpoints: identification, v-pred, generation quality |
| | Reference images and outpainting |
| | Laptop → rig access |

`scripts/e2e-cpu.sh` runs these steps in order:
1. Install **v0.1.2 (ComfyUI)** from its git tag and use it once.
2. The **0.2 installer migrates it while it's running**.
3. InvokeAI answers on the LAN.
4. A real 8.8 MB SDXL LoRA is registered **in place** by the background sync.
5. `stop` leaves no processes.
6. `update` 6.14.1 → 6.14.2 from Invoke's lock.
7. The older installer doesn't downgrade.
8. `rollback` restores the database.
9. `--uninstall` keeps the data.

Laptop dev tools, all user-local: **uv** in `~/.local/bin`, **shellcheck** via uv, **bats-core**
as a submodule.

## 12. Later phase (not now): ultrawide wallpaper workflow

> **Written for ComfyUI; to be reworked for InvokeAI** when the phase starts. The steps below
> become a Canvas procedure: generate at 1344×768, widen the bbox with LaMa infill (as in the
> README's "Extending an image sideways"), then use the Upscaling tab. The starter models include
> 2x-AnimeSharpV4 and RealESRGAN. Candidate models and licences below still need re-checking,
> and your existing Illustrious/NoobAI checkpoints come first.

The original ComfyUI pipeline was a saved workflow in `workflows/`:
1. Generate at 16:9, around 1920×1080 up to 2560×1440 depending on the model.
2. Outpaint each side separately to 32:9 with *Pad Image for Outpainting* + a fill model.
3. Upscale 4× with a model, downscale to exactly **5120×1440**, and optionally do a low-denoise
   tiled refine pass.

All of this uses native ComfyUI nodes where possible.

Candidate models, with licences checked on the model cards 2026-09-27. Every licence listed allows
personal use:

| Use | Model | Licence (practical meaning) | Fit on 4090 |
|---|---|---|---|
| Dark / painterly, fast | [FLUX.2 [klein] 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | Apache 2.0: anything goes | ~13 GB ✅ |
| Dark / painterly, best quality | [FLUX.2 [dev]](https://huggingface.co/black-forest-labs/FLUX.2-dev) | FLUX Non-Commercial (gated): weights non-commercial, outputs usable commercially | fp8/4-bit + offload only; slow |
| Painterly / anime all-rounder | [Z-Image](https://huggingface.co/Tongyi-MAI/Z-Image) (6B) | Apache 2.0 | ~12 GB ✅ (ComfyUI support likely; confirm) |
| Painterly / artistic | [Chroma1-HD](https://huggingface.co/lodestones/Chroma1-HD) (8.9B) | Apache 2.0 | ~18 GB ✅ |
| Dark / general | [Qwen-Image-2512](https://huggingface.co/Qwen/Qwen-Image-2512) (20B) | Apache 2.0 | fp8 ~20 GB; wants 64 GB system RAM |
| Anime (top pick) | [Anima](https://huggingface.co/circlestone-labs/Anima) (2B) | CircleStone Non-Commercial + NVIDIA Open Model: images may be sold, model access may not | ~4 GB ✅ |
| Anime (SDXL ecosystem) | [NoobAI-XL V-Pred 1.0](https://huggingface.co/Laxhar/noobai-XL-Vpred-1.0) | Fair AI Public License 1.0-SD: share-alike for derivatives; prohibited-use list | ~7 GB ✅ |
| Anime (SDXL, most LoRAs) | [Illustrious-XL v2.0](https://huggingface.co/OnomaAIResearch/Illustrious-XL-v2.0) | Card says CreativeML OpenRAIL-M; **older versions used Fair AI; re-check** | ~7 GB ✅ |
| Outpainting | [FLUX.1 Fill [dev]](https://huggingface.co/black-forest-labs/FLUX.1-Fill-dev) | FLUX.1 [dev] Non-Commercial: outputs OK | fp8 ✅; official ComfyUI template |
| Upscale (art/anime) | [4x-UltraSharpV2](https://huggingface.co/Kim2091/UltraSharpV2) | CC BY-NC-SA 4.0 | small ✅ |
| Upscale (permissive) | [RealESRGAN x4plus anime 6B](https://github.com/xinntao/Real-ESRGAN) | BSD-3-Clause | small ✅ |

**Your models:** your existing checkpoints are Illustrious and NoobAI from Civitai, some of them v-pred.
The wallpaper workflow starts from them: 1344×768 base → outpaint the sides → upscale. It includes
an optional `ModelSamplingDiscrete` node for v-pred checkpoints that lack the marker. The models
below are candidates to add later.

Suggested starting set: Z-Image or FLUX.2 klein 4B for dark and painterly images, Anima for
anime, FLUX.1 Fill for the sides, and UltraSharpV2 for the upscale. We'll re-verify all of this
when the phase starts.

## 13. Decisions

2026-09-27:
- **No firewall rules**, now or later. The service listens on the LAN from the start.
- The rig is at **10.10.51.45** (DHCP reservation).
- Browser downloads of private-repo releases are fine.
- Uninstall keeps models, images **and** user settings and workflows by default. Each can be
  purged with an explicit option.
- Folder names and GPU thresholds (8 GB VRAM / 50 % utilization) are approved.
- Laptop tools are approved: uv in `~/.local/bin`, shellcheck via uv, bats as a submodule.

2026-09-28:
- **InvokeAI replaces ComfyUI** as engine and interface. Neither ComfyUI's node graph nor SwarmUI
  suited the owner. Invoke's own launcher app isn't used.
- **`local-ig update` uses each Invoke release's own `uv.lock`**, not a fresh resolution.
- **Port stays 8188.**
- **ComfyUI leftovers move to `~/local-ig-user/comfyui-legacy/`**, and the README says
  `--purge-user` removes them.
- The rig's NVIDIA driver is **595.99**. Nobara lags upstream, so updates check the driver
  before offering a new CUDA build.
- The **admin app** is the next phase, after v0.2.0 passes on the rig (§16).
- **Admin app plan approved** (docs/ADMIN-PLAN.md §11): the app is the one interface; the toggle
  launcher and `local-ig toggle` are removed and the Stream Deck launches the app; the tray exists
  only while the app is open; stopping while generating offers to wait for the queue or cancel the
  whole queue; update checks at app start for the badge only; Google Sans Flex/Code fonts; the
  design's custom title bar, following Deckhand and Fleuron.

## 14. Roadmap

| Phase | What | Status |
|---|---|---|
| v0.1.x | ComfyUI engine: service, control script, installer, update/rollback, uninstall | Superseded by v0.2.0; never run on the rig |
| **v0.2.0** | **InvokeAI replaces ComfyUI**: engine, model sync, Invoke-lock updates, migration (§3–§11) | **Done.** Released 2026-09-28; proven on the rig (§10) |
| **Admin app** | Desktop app for managing local-ig without a terminal (§16) | **Next.** Detailed plan first; v0.2.0 has passed on the rig |
| Later | Ultrawide wallpapers (§12), reworked as a Canvas procedure | Not started |

## 15. How the InvokeAI switch was decided (2026-09-28)

These facts, checked in InvokeAI 6.14.2's docs and source, shaped the design in §3–§8:
- **PyTorch.**
  - The Linux docs say `--torch-backend=cu128`.
  - The launcher installs `invokeai[cuda]` from the release's frozen `uv.lock`, giving torch
    2.7.1+cu128. That's what we use.
  - `pins.json` gives Python 3.12.
- **Paths.**
  - Every path setting can be set with `INVOKEAI_*` environment variables.
  - `outputs_dir` stores `images/<uuid>.png` plus ephemeral `tensors/` and `conditioning/`.
  - The gallery is database-backed.
- **Models.**
  - `POST /api/v2/models/install?source=<path>&inplace=true` registers a file without copying
    it. The body can override `prediction_type`.
  - Downloaded models always go into `models_dir`.
  - Deleting a model deletes its files **only if they're inside `models_dir`**, hence
    `models_dir = ~/local-ig-models/invoke/`.
  - `scan_models_on_startup` is meant for testing only, so it isn't used; `local-ig models sync`
    does the registering instead.
- **V-pred.**
  - 6.14.2 probes every SDXL checkpoint as epsilon and ignores the `v_pred` key. The Prediction
    Type is editable per model.
  - Zero-terminal-SNR isn't applied; Invoke's code suggests CFG rescale 0.7.
- **Civitai.**
  - No Civitai integration.
  - URL installs use the `Content-Disposition` file name and send `remote_api_tokens` as a
    Bearer token, so a Civitai *download* link plus an API key works. This is checked in the
    code, not tested live.
- **Other settings.**
  - PatchMatch needs system OpenCV on Linux, so it's off; LaMa is the default infill.
  - SDXL prompts use the penultimate CLIP layer (CLIP skip 2).

## 16. Admin app (next phase; outline only)

> **Superseded by the approved plan, [docs/ADMIN-PLAN.md](docs/ADMIN-PLAN.md) (2026-09-28).** Design:
> [design/admin/MOCKUPS.md](design/admin/MOCKUPS.md). The outline below is the original request; where
> they differ, ADMIN-PLAN.md wins (for example, the tray menu no longer toggles and `toggle` is removed).

Requested 2026-09-28. **Don't build this until v0.2.0 has passed on the rig.** The detailed plan
is written then, reviewed, and only then built.

**Purpose.** A desktop app for managing *local-ig itself*, so nothing needs a terminal. It
doesn't touch Invoke's settings, which stay in Invoke's own UI.

**Tech.**
- Python with **PySide6**, installed by uv into `~/local-ig`.
- It gets its own venv (`~/local-ig/admin/.venv`) and its own hashed lock, separate from the
  engine's releases. It brings its own Qt, so a Nobara Qt update can't break it, and engine
  updates and rollbacks don't affect it.
- It gets a launcher entry and a **system tray icon** showing on or off, with Start, Stop and
  Open Invoke in the tray menu.
- Nothing system-wide: the launcher file goes in `~/.local/share/applications`, and the tray
  icon uses Plasma's StatusNotifierItem through Qt.

**One engine.** The app runs `local-ig` commands and never re-implements their logic. The
`local-ig` command line gains what the app needs:
- `--json` output for `status`, `verify`, `update --check` (including the driver check),
  `models sync` (it already has `--json`) and `uninstall --plan`, the last showing what would be
  removed and what kept.
- JSON-lines progress events for long operations: update builds and model sync.
- Non-interactive confirmations:
  - `update --yes` already exists.
  - Uninstall purges get an explicit confirmation argument, for example
    `--purge-images --confirm "delete images"`. The typed confirmation happens in the app's own
    dialog and is passed through.
- New read-only commands, so the app doesn't call system tools directly:
  - `local-ig gpu --json` for VRAM and GPU load
  - `local-ig logs [--follow]` for the service journal
- These are ordinary CLI features with their own bats tests. The terminal and the Stream Deck
  keep working exactly as now.

**Service view.**
- Start, stop, and on/off status.
- Live VRAM and GPU load, polled every few seconds.
- An **Open Invoke** button.
- A log view, following the journal.

**Maintenance view.**
- **Updates:** check, then show the preview before offering Apply, with build and test
  progress while it applies. The preview shows:
  - the version change and release date;
  - the Python version;
  - the **driver check**. If the NVIDIA driver is too old for the new PyTorch build, Apply is
    disabled and the dialog says why.
  - the package changes.
- **Rollback.**
- **Verify**, rendered as a readable checklist rather than raw text.
- **Models sync**, with a summary of what was registered, what's already known and what's
  missing.
- **Uninstall:**
  - The defaults keep models, images and settings, as agreed.
  - A clear confirmation dialog.
  - Each purge option needs its own typed confirmation.

**Installer.**
- The same self-extracting installer installs and upgrades the app, along with everything else.
- An upgrade replaces the app in place.
- Uninstall removes it, including its venv, launcher entry and tray.

**Questions for the detailed plan.**
- **Starting the tray at login.** CLAUDE.md says nothing starts at boot or login. The tray would
  therefore run only while the app is open, unless you decide the tray is an exception. The
  service itself would still never autostart.
- **Uninstalling from inside the app.** The app removes itself, so it has to hand the uninstall
  to a detached process and quit.
- **Notifications.** Keep `notify-send`, or have the app show its own while it's running.
- **Testing.** The JSON contracts get bats tests. Whether to add pytest-qt tests for the UI, or
  rely on a manual checklist on the rig.
