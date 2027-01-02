# golem-studio — Plan

> Up to 0.5.0 this project had another name. The new one is used throughout, also where this plan
> describes older releases. There's no upgrade path from before 0.6.0.
>
> **The host** is the computer that runs Golem Studio.

Status: **v0.2.0 (InvokeAI) released and proven on the host and from another computer (2026-09-28).
Admin app (§16) released as 0.3.0 and passed on the host (2026-09-28). Model import
(docs/IMPORT-PLAN.md), the docs restructure and the app icon released as 0.4.0 and passed on the
host (2026-09-28). 0.6.0 moved to InvokeAI 7 and the new name and passed on the host (2026-12-29).
0.7.0 added the studio page (§17); 0.8.0 replaces it with the one-picture screen (§18) and passed on the host; 0.8.2 to 0.8.7 add to it; 0.9.0 adds the update button (§8); 0.9.1 makes the docs and labels general; 0.10.0 adds Matching views (§18); 0.11.0 adds the Body step (§19); 0.12.0 puts tasks inside projects, 0.13.0 puts the work in stages, and 0.14.0 gives those the names studios use and lets the turnaround follow the person's own pictures, 0.14.1 makes the side views face the right way, 0.14.2 draws the plain body without a suit (§18), 0.14.3 cuts the views for the base mesh out whole, and 0.15.0 adds muscles and a pose (§19).
Short progress note: [docs/PROGRESS.md](docs/PROGRESS.md).
Researched 2026-09-27; the versions in §3 were checked again on 2026-12-29.

## 1. Goal

Run **InvokeAI** on the host as an on/off service. You turn it on only when you want it.
When it's off, it leaves no VRAM, RAM or processes behind. You control it from a desktop
app on the host, and use it in a browser on the host or on another computer on the same network. InvokeAI replaced ComfyUI in v0.2.0, because the maintainer doesn't want to work
in a node graph.

## 2. Machines

| | Host | Development machine |
|---|---|---|
| OS | Linux with systemd; tested with KDE Plasma 6 | Any recent Linux |
| GPU | NVIDIA, 24 GB, driver 580 or newer; tested on an RTX 4090. Some distributions ship new drivers late | – |
| Role | Runs InvokeAI; installs **only from GitHub release downloads** | Development, tests, cutting releases; uses InvokeAI in a browser |
| Dev tools | None; none will be installed | Only what's needed to develop and test this repo (see §11) |

## 3. Pinned versions (verified 2026-12-29)

| Component | Pin | Source / reason |
|---|---|---|
| InvokeAI | **7.0.2** | `gh release list -R invoke-ai/InvokeAI`. It has the models the next release needs. 6.14.x can't be installed any more: PyPI removed the mediapipe 0.10.14 it pins. |
| Python | **3.12.16**, uv-managed | Invoke requires 3.12 (`pins.json`), so not newer. 3.12.16 is its newest patch. |
| The app | PySide6 6.12.1 on Python 3.15.3, Phosphor 2.1.2 | The newest of each. |
| PyTorch | **torch 2.13.0+cu130**, torchvision 0.28.0+cu130 | From the release's frozen `uv.lock`, the set Invoke's own launcher installs. |
| Driver | ≥ 580 (`MIN_DRIVER_MAJOR`) | CUDA 13.0 wheels. Tested with 620.85.02. |
| uv | 0.14.0, sha256 pinned | Downloaded from its GitHub release at install time. |

**The lock:** `scripts/lock.sh` (development) and `golem-studio update` (host) share `lib/invoke-lock.sh`.
It works like this:
1. Fetch the release's `pyproject.toml`, `uv.lock` and `pins.json` from
   raw.githubusercontent.com.
2. Run `uv export --frozen --no-dev --extra cuda --no-emit-project`, which gives the hashed
   packages.
3. Append `invokeai==<version>` with the wheel's sha256, taken from PyPI's simple index.

The host installs with `uv pip sync --require-hashes` (`sync_lock` in `lib/release.sh`): PyPI first,
and PyTorch's index for **the lock's own CUDA tag** (`torch_backend_for`), here `cu130`, only for what
PyPI lacks. That's how Invoke's lock was made. uv's `--torch-backend` isn't used: it also takes triton
from PyTorch's index, a different file than the lock's, which is why 0.5.0 failed to install.
`scripts/check-lock.sh` proves the whole set installs before a release.

## 4. Layout on the host

```
~/golem-studio/                          ← install folder; everything here is disposable
  bin/golem-studio  bin/uv               control script (symlinked from ~/.local/bin/golem-studio), pinned uv
  lib/                               common.sh, release.sh, invoke-lock.sh, models_sync.py
  python/                            uv-managed CPython 3.12 (UV_PYTHON_INSTALL_DIR)
  cache/                             uv cache, downloads, torchinductor/triton caches
  releases/invokeai-<ver>-<lockhash>/.venv   one venv per release; .release, requirements.lock
  current  -> releases/…             what the service runs
  previous -> releases/…             rollback target (only one previous kept)
  installers/                        this version's installer and the previous one's, for rollback
  backups/invokeai.db.<release>      database snapshot taken before each switch
  config/golem-studio.conf               port, GPU thresholds, AUTO_SYNC_MODELS

~/golem-studio-user/                     ← kept by uninstall unless --purge-user
  invokeai/                          InvokeAI root: invokeai.yaml, databases/invokeai.db, style
                                     presets, workflow thumbnails, fonts, nodes

~/golem-studio-models/                   ← your model files; never touched by install/update/uninstall
  checkpoints/ loras/ vae/ embeddings/ controlnet/ upscale_models/ …   registered in place
  invoke/                            Invoke's own models folder (INVOKEAI_MODELS_DIR): starter
                                     models and URL downloads. Invoke deletes files only in here.

~/Pictures/golem-studio/                 ← INVOKEAI_OUTPUTS_DIR; never touched unless asked
  images/<uuid>.png  images/thumbnails/   Invoke's images (UUID names; gallery lives in the DB)
  tensors/ conditioning/             Invoke's ephemeral caches (it cleans them itself)
```

## 5. systemd user service

`~/.config/systemd/user/golem-studio.service` (source: `systemd/golem-studio.service`; install.sh fills
in the absolute paths):

```ini
[Service]
Type=exec
Environment=PORT=8188
EnvironmentFile=-~/golem-studio/config/golem-studio.conf
Environment=TORCHINDUCTOR_CACHE_DIR=… TRITON_CACHE_DIR=…
Environment=INVOKEAI_HOST=0.0.0.0 INVOKEAI_OUTPUTS_DIR=~/Pictures/golem-studio INVOKEAI_MODELS_DIR=~/golem-studio-models/invoke
Environment=INVOKEAI_LOG_FORMAT=plain
Environment=INVOKEAI_MULTIUSER=false
ExecStart=/usr/bin/env INVOKEAI_PORT=${PORT} ~/golem-studio/current/.venv/bin/python ~/golem-studio/lib/studio_server.py --root ~/golem-studio-user/invokeai
KillMode=control-group      # SIGTERM then SIGKILL to EVERY process in the cgroup
TimeoutStopSec=20
SendSIGKILL=yes
Restart=no                  # a crash stays stopped; no surprise VRAM use mid-game
# Deliberately NO [Install] section: it can never be enabled.
```

- The `INVOKEAI_*` environment variables override `invokeai.yaml`. That way LAN access, the
  image folder and Invoke's models folder can't be changed by accident from Invoke's settings.
- `invokeai.yaml` is written once and then left to the maintainer. It sets:
  - `hashing_algorithm: blake3_multi`, for fast hashing on NVMe;
  - `patchmatch: false`: PatchMatch needs system OpenCV to build, so outpainting uses the LaMa
    infill;
  - commented-out `remote_api_tokens` lines for a Civitai key.

**Stop verification** works the same as with ComfyUI:
1. Record the cgroup's PIDs and the VRAM in use.
2. `systemctl --user stop`.
3. Check that none of those PIDs are still alive or listed by `nvidia-smi --query-compute-apps`.
4. Report the VRAM freed in a notification.

## 6. Control script: `golem-studio`

| Command | Behaviour | Exit |
|---|---|---|
| `start [--open] [--force]` | GPU check → `systemctl --user start` → poll `/api/v1/app/version` until it answers (180 s) → notification, the studio page if `--open` → background `models sync --notify` if `AUTO_SYNC_MODELS=1` | 0 / 1 failed / 2 GPU busy |
| `stop` | Stop + verification (§5) → "InvokeAI is off. Freed X GB VRAM". | 0 / 1 leftovers |
| `status [--json]` | Prints exactly `on` or `off`; `--json` is everything the app's Overview shows. | **0 = on, 1 = off** |
| `app [--hidden]` | Opens the Golem Studio app (§16); the launcher runs this. | |
| `models sync [--json] [--notify]` | Registers files in `~/golem-studio-models` (not `invoke/`) that Invoke doesn't know, in place, via Invoke's API. Files with the `v_pred` marker get `prediction_type: v_prediction`. Reports registered, known, duplicates, failures and missing files; never removes anything. Runs `lib/models_sync.py` with the release's Python. | 0 / 1 failures / needs Invoke running |
| `update [--check] [--yes]` | Newest InvokeAI from **its own lock** (§8): preview with a driver check, confirm, build beside, smoke test, switch. | 0 / 1 |
| `rollback` | Stop if running, swap `current`/`previous`, restore that release's database backup. | |
| `uninstall [--purge-…]` | Runs `~/golem-studio/uninstall.sh`. | |
| `inspect [--json] <file>` | Reads a `.safetensors` header (or a `.gguf`'s architecture): type, base model, target folder, `v_pred`/`ztsnr` markers, and what Invoke will do with it. Never opens pickle files. | 0 / 1 |
| `models scan [--json] [<paths>]` | What's waiting in `~/Downloads`: each model file's `inspect`, suggested folder, duplicates (by name, or by contents: same size, then sha256, cached in `state/model-hashes`), and what isn't offered and why (pickles, downloads in progress, files under 30 s old, dismissed ones). | 0 |
| `models import [--copy] <file>=<folder>…` | Moves files into `~/golem-studio-models/<folder>` with their preview images and metadata: a rename on the same drive; otherwise copy to a hidden temp name, sha256 check, rename, then remove the original. Refuses per file (not a model folder, `invoke/`, duplicates, pickles, partial, no space); never overwrites. Then `models sync` if Invoke is on. | 0 / 1 any refused |
| `models dismiss <file>…` | "Not these": `models scan` stops offering those Downloads files (by name, size and mtime). | 0 |
| `verify` | Self-check to paste back: unit, paths, driver, torch/CUDA, InvokeAI version, LAN, models registered. | |

The GPU-busy check, the lock (`flock`) and the notifications are unchanged from 0.1.x. `toggle`
and its launcher are gone in 0.3: the app is the interface.

**For the admin app** (docs/ADMIN-PLAN.md §5, built 2026-09-28): `status --json`, `queue`,
`stop --when-idle | --cancel-queue | --abort-wait` (graceful stops that respect Invoke's queue),
`--events` (JSON-line progress), `job run/list` (detached commands in transient user units),
`update --check --json [--quick]` (with Invoke's release notes), `releases --json`, `verify --json`,
`models last --json`, `logs --json`, `open`, and `uninstall --plan --json` / `--confirm`. Update
refuses a CUDA build whose driver requirement golem-studio doesn't know.

## 7. Access from other computers

InvokeAI listens on `0.0.0.0:8188` from the first start; the port stayed the same as with
ComfyUI. Other computers use **`http://<address>:8188/studio/`**; the app shows the address. There are **no firewall changes**, and
nothing system-wide. Invoke's login (`multiuser`) stays off, as the maintainer decided
again on 2026-12-29. InvokeAI 7 turns it on by default, which also locks out golem-studio's own calls, so
the unit sets `INVOKEAI_MULTIUSER=false`.

## 8. Installer, install.sh, `golem-studio update`, uninstall

**Release format:**
- Each GitHub release publishes one asset, the small self-extracting installer
  **`golem-studio-install-<version>.sh`**. It's a bash header (`installer/stub.sh`) plus a gzipped tar
  of this repo's files.
- The installer checks the payload's SHA-256, unpacks it to a `mktemp` dir, and runs
  `install.sh`, or `uninstall.sh` with `--uninstall`. It removes the temp dir on exit.
  `--check` verifies only.
- The release notes carry the install, update and uninstall commands.
- The host fetches nothing else from the repo, which is public since 2026-12-29.

**install.sh** is idempotent, safe to re-run, and upgrades in place:
1. Preflight: the required commands exist, the NVIDIA driver is ≥ 580, and it's not run as root.
2. Prepare, while everything keeps running: steps 4 and 5, the app's packages in a folder beside the current one, and the icon
   font. A failure here leaves the install as it was. Then stop the service, close the app, do steps 3 and 6, and
   start both again.
3. Install golem-studio's own files. `golem-studio.conf` and `invokeai.yaml` are written **only if
   absent**. Create the model folders, `invoke/` and the images folder.
4. Ensure uv (downloaded, sha256 checked) and the Python it manages.
5. Decide on the InvokeAI release:
   - Build it if there's none yet, or the installer's tested version is newer.
   - Keep the current one if it came from `golem-studio update --invoke` and is the same or newer; an
     installer never downgrades.
   - Building means: `uv venv` with Python 3.12, `uv pip sync --require-hashes` from the lock, a
     smoke test with the installer's own page and server.
6. Install the unit (never enabled), the launcher and the `~/.local/bin` symlink.
7. Keep this installer in `installers/`, with the one of the version it replaced; `state/before-update` names that version and its
   InvokeAI.

**`golem-studio update`** (0.9.0) moves to the newest Golem Studio release:
1. It asks the GitHub API for this repo's latest release, and stops if that isn't newer.
2. It downloads the installer (about 260 KB) and compares it with the checksum GitHub lists. No checksum, a different one, or a
   file that says it's another version: refused.
3. **Preview**, read from the installer itself: the sections of CHANGES.md newer than what's installed, InvokeAI old → new, the
   package changes, and the driver check. An InvokeAI newer than the tested set is reported apart.
4. It runs the installer, as in the list above, and passes on its five steps for the app. The app closes and reopens;
   the update is a job of its own, so that doesn't interrupt it, and the reopened app shows how it went.

**`golem-studio update --invoke`** moves InvokeAI alone to its newest release, tested with Golem Studio or not:
1. It asks the GitHub API for `invoke-ai/InvokeAI`'s latest release, and stops if that isn't newer.
2. `lib/invoke-lock.sh` builds the new lock from **that release's own `uv.lock`**, the set Invoke
   tested and its launcher installs, plus the wheel hash from PyPI. It also reads the release's
   Python version from `pins.json`.
3. **Driver check:** the lock's CUDA build tag determines the driver it needs (cu12x → ≥ 525 through
   CUDA minor-version compatibility, cu13x → ≥ 580). That's compared with `nvidia-smi`. If the
   driver is too old, the update is refused even with `--yes`, because distributions can ship drivers later than upstream.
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
- **Smoke test:** a transient unit runs InvokeAI with our page (`lib/studio_server.py`) on 127.0.0.1:18188 with a throwaway root,
  outputs and models dir, and `INVOKEAI_USE_MEMORY_DB=true`.
  - It must answer `/api/v1/app/version` within 180 s, and `/studio/`.
  - `torch.cuda.is_available()` must be true on the host.
- **If a build fails**, the message says whether the packages couldn't be installed or the test
  failed, and the unfinished release folder is removed. Nothing is switched.
- **Switch:**
  1. Back up `invokeai.db` (+ `-wal`/`-shm`) for the outgoing release. The service is stopped
     at this point, and a newer Invoke migrates the database on its first start.
  2. Point `previous` at the old release and `current` at the new one, then prune the rest.
- **Rollback** undoes the last change. If that was a Golem Studio update, it runs the kept installer of the version before, and
  if InvokeAI changed with it, swaps the links back and restores that release's database backup. If it was
  InvokeAI alone, only that. Without a change of InvokeAI the database is left alone.

**uninstall.sh** is also available as `golem-studio uninstall` and
`bash golem-studio-install-<v>.sh --uninstall`.
- It removes `~/golem-studio`, the unit, the launcher and the symlink.
- It keeps `~/golem-studio-models`, `~/Pictures/golem-studio` and `~/golem-studio-user`.
- `--purge-models`, `--purge-images` and `--purge-user` each need a typed confirmation. The
  `--purge-user` prompt explains that it removes Invoke's settings and database (gallery, boards,
  model list) and the workflows.

## 9. Repo layout

```
bin/golem-studio              the engine (start/stop/status, queue, models sync, update, rollback, jobs,
                          logs, open, app, uninstall, inspect, verify; --json and --events)
install.sh uninstall.sh
installer/stub.sh         self-extracting installer header
lib/common.sh             paths, logging, config, uv env, GPU helpers, release links, DB backup, rollback
lib/release.sh            download, build, smoke test, driver check (install.sh and update)
lib/invoke-lock.sh        Invoke's uv.lock → hashed requirements + invokeai wheel hash (development and host)
lib/models.sh             inspect, models scan / import / dismiss (docs/IMPORT-PLAN.md)
lib/models_sync.py        in-place model registration through Invoke's API (stdlib only)
lib/update_preview.py     update --check --json: GitHub's release JSON and notes → the preview (stdlib only)
systemd/golem-studio.service  systemd/golem-studio-boot.service (only for start-at-boot, §20)
lib/settings.sh  lib/model_sets.py  lib/follow_job.py   config, the page's models by command, a job shown over SSH (§20)
desktop/golem-studio.desktop.in  desktop/golem-studio.svg   the app's launcher and icon
app/golem_studio_admin/       the Golem Studio app (PySide6): runs only golem-studio; jobs, tray, single instance
app/qml/                  its screens (Main.qml, ImportDialog.qml, pages/) and Nocturne components (GolemStudio/)
app/tests/                unittest tests offscreen + fake_golem_studio.py (scenarios for every screen)
app/requirements.in       → lock/admin.txt (scripts/lock.sh --admin)
config/golem-studio.conf.default  config/invokeai.yaml.in
versions.env              INVOKE_VERSION, TORCH_EXTRA/BACKEND, MIN_DRIVER_MAJOR, PYTHON_VERSION, UV_*,
                          ADMIN_PYTHON_VERSION, PHOSPHOR_*
lock/invokeai-<version>.txt
scripts/lock.sh           regenerate the lock (development)
scripts/build-installer.sh  pack a release tree into golem-studio-install-<version>.sh
scripts/release.sh        lint + test + build installer + gh release create with the commands (development)
scripts/e2e-cpu.sh        end-to-end test (§11)
scripts/test-app.sh       the app's tests (development)
scripts/phosphor-map.py   icon names → Phosphor codepoints (app/qml/GolemStudio/Ph.js)
web/                      the studio page: model-list.js (models and sets), recipes.js (InvokeAI graphs), studio.js, studio.css (§17)
lib/studio_server.py      InvokeAI plus that page at /studio/
design/admin/             the Claude Design export's artboards, tokens and the derived states s1–s19
docs/                     the maintainer's guides (STUDIO, FIRST-IMAGE, MODELS, TROUBLESHOOTING, COMMANDS, NO-DESKTOP; shipped to
                          ~/golem-studio/docs) and the plans (ADMIN-PLAN, IMPORT-PLAN, PROGRESS)
tests/                    bats tests; stubs for nvidia-smi/systemctl/notify-send/curl/uv; a fake Invoke API
```

## 10. Build order and progress

1. ✅ **v0.1.x (ComfyUI)**:
   - service, control script, installer, update/rollback and uninstall;
   - the self-extracting installer;
   - end-to-end tests, and a kill test for SIGTERM-ignoring children, `setsid` daemons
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
3. ✅ **Proven on the host, 2026-09-28**: v0.2.0 passes on the host and from another computer.
   - The driver was 595.99.02; `nvidia-smi` showed the RTX 4090 at CUDA 13.2.
   - VRAM before `golem-studio start`: **1,773 MiB**. That's the desktop and a few programs.
   - With a model loaded: **9,752 MiB**. Invoke's Python process
     (`…invokeai-6.14.2-0ae8298d/.venv/bin/python`) used 7,676 MiB.
   - After `golem-studio stop`: **1,766 MiB**, and Invoke's process was gone from `nvidia-smi`. All
     the VRAM Invoke used was released.
   - `start --open` opened the UI, and another computer reached it.
   - Doc fixes it turned up:
     - Invoke's Scan Folder and Local Path don't expand `~`; use the full path.
     - The Negative Prompt is hidden behind a button beside the positive prompt; save a standard
       negative as a Style Preset.

     README and SETUP are updated with both.
4. ✅ **Admin app plan** (docs/ADMIN-PLAN.md), reviewed and approved 2026-09-28, with the design
   extracted to design/admin/.
5. ✅ **Admin app built 2026-09-28** (0.3.0, not yet released):
   - the engine commands the app needs (--json, --events, jobs, graceful queue-aware stops);
   - the app: every screen, the tray, single instance, the close and quit rules;
   - the installer installs, upgrades and removes it; `toggle` and its launcher are gone.
   - Tests: 134 bats tests, 15 app tests offscreen, the end-to-end test with the app (§11).
6. ✅ **0.3.0 passed on the host, 2026-09-28**, with the checklist in ADMIN-PLAN.md §9: nothing
   broken. Verify: service static, torch 2.7.1+cu128 on the RTX 4090 with driver 595.99.02, the
   app with Google Sans Flex/Code and Phosphor, the tray host present, the LAN address answering.
   Made a full release the same day.
7. ✅ **Model import built 2026-09-28** (docs/IMPORT-PLAN.md, with the maintainer's
   answers): `inspect --json`, `models scan`, `models import`, `models dismiss`; the Add models
   dialog, the Overview's Downloads line, the Models page (2a). Docs restructured: a short
   README and guides in docs/. Tests: 168 bats tests, 25 app tests, the end-to-end import step.
   Released as 0.4.0 (pre-release); its host checks are in IMPORT-PLAN.md §6.
8. ✅ **App icon** (0.4.0): the design's sparkle on Nocturne's dark tile with an accent outline
   (variant A of three the maintainer was shown), `desktop/golem-studio.svg`, for the launcher and the
   window; the tray draws the same path. Checked at 16–128 px with Qt's SVG renderer.
9. ✅ **0.4.0 passed on the host, 2026-09-28** (IMPORT-PLAN.md §6) and is a full release. Invoke
   shows a moved preview only for LoRAs named `<name>.png/.jpg/.jpeg/.webp` (checked in its code);
   docs/MODELS.md says so.
10. **InvokeAI 7** (0.5.0, 2026-12-29): the pins, the PyTorch build taken from the lock, accounts kept
    off, clearer build failures, and files Invoke can't identify reported as failed. It didn't
    install on the host (triton's hash, §3).
11. ✅ **Golem Studio** (0.6.0), passed on the host 2026-12-29: that fix, the new name
    everywhere, the ComfyUI and old-name upgrade code removed, the newest versions, and the
    package and vulnerability checks at release time.

## 11. Testing: what can and can't be proven on the development machine

| On the development machine | Only on the host |
|---|---|
| shellcheck on everything | Real CUDA with torch cu130 on the host's driver |
| 168 bats tests: control script, installer, upgrade, the update button and back, update with the driver check, rollback with DB restore, uninstall, models sync, model inspect/scan/import, the queue and graceful stops, jobs, the app's install/upgrade/removal | VRAM freed after stop (`nvidia-smi`) |
| 22 app tests (`scripts/test-app.sh`): close/quit rules, graceful stops, jobs, single instance, Add models, the tray drawing the icon's sparkle, every screen loading warning-free | The tray, notifications and the window on a real Plasma desktop; dropping files from Dolphin |
| `scripts/check-lock.sh`: the host's CUDA packages and the app's really install, every hash verified; `scripts/audit.py`: known vulnerabilities | GPU-busy threshold against a real game |
| `scripts/e2e-cpu.sh`, with CPU torch and real systemd (below) | Your real checkpoints: identification, v-pred, generation quality |
| | Reference images and outpainting |
| | Access from another computer |

`scripts/e2e-cpu.sh` runs these steps in order:
1. A fresh install, pinned to the second-newest InvokeAI.
2. The same installer again **while it's running**: stopped, upgraded, started again.
3. InvokeAI answers on the LAN.
4. A real 8.8 MB SDXL LoRA is registered **in place** by the background sync. A copy of it in
   a Downloads folder on another filesystem is imported as a job: copied, verified, the original
   and its preview moved, and registered straight away.
5. `stop` leaves no processes.
6. `update` from the second-newest InvokeAI to the newest, from Invoke's lock.
7. The older installer doesn't downgrade.
8. `rollback` restores the database.
9. The app: its self-check with the real PySide6; `kill -9` on the app leaves InvokeAI running;
   a stop the app started finishes after the app is killed; an upgrade closes and reopens it.
10. `--uninstall` closes the app and keeps the data.

Dev tools, all user-local: **uv** in `~/.local/bin`, **shellcheck** via uv, **bats-core**
as a submodule.

## 12. Later phase (not now): ultrawide wallpaper workflow

> **Written for ComfyUI; to be reworked for InvokeAI** when the phase starts. The steps below
> become a Canvas procedure: generate at 1344×768, widen the bbox with LaMa infill (as in the
> docs/FIRST-IMAGE.md's "Extending an image sideways"), then use the Upscaling tab. The starter models include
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
- Browser downloads of private-repo releases are fine.
- Uninstall keeps models, images **and** user settings and workflows by default. Each can be
  purged with an explicit option.
- Folder names and GPU thresholds (8 GB VRAM / 50 % utilization) are approved.
- Development tools: uv in `~/.local/bin`, shellcheck via uv, bats as a submodule.

2026-09-28:
- **InvokeAI replaces ComfyUI** as engine and interface. Neither ComfyUI's node graph nor SwarmUI
  suited the maintainer. Invoke's own launcher app isn't used.
- **`golem-studio update` uses each Invoke release's own `uv.lock`**, not a fresh resolution.
- **Port stays 8188.**
- **ComfyUI leftovers move to `~/golem-studio-user/comfyui-legacy/`**, and the README says
  `--purge-user` removes them.
- The host's NVIDIA driver is **595.99**. Distributions can lag upstream, so updates check the driver
  before offering a new CUDA build.
- The **admin app** is the next phase, after v0.2.0 passes on the host (§16).
- **Admin app plan approved** (docs/ADMIN-PLAN.md §11): the app is the one interface; the toggle
  launcher and `golem-studio toggle` are removed; the tray exists
  only while the app is open; stopping while generating offers to wait for the queue or cancel the
  whole queue; update checks at app start for the badge only; Google Sans Flex/Code fonts; the
  design's custom title bar, following custom-framed Electron apps.

## 14. Roadmap

| Phase | What | Status |
|---|---|---|
| v0.1.x | ComfyUI engine: service, control script, installer, update/rollback, uninstall | Superseded by v0.2.0; never run on the host |
| **v0.2.0** | **InvokeAI replaces ComfyUI**: engine, model sync, Invoke-lock updates, migration (§3–§11) | **Done.** Released 2026-09-28; proven on the host (§10) |
| **Admin app (0.3.0)** | The Golem Studio app: the one interface for golem-studio (§16) | **Done.** Released 2026-09-28; passed on the host |
| **Model import (0.4.0)** | Add models from Downloads in the app (docs/IMPORT-PLAN.md), the docs restructure, the app icon | **Done.** Released 2026-09-28; passed on the host |
| **InvokeAI 7 and the new name (0.6.0)** | The engine works again on InvokeAI 7 and the project becomes Golem Studio; first release of the Golem Studio plan (0.5.0 didn't install) | **Done.** Released 2026-12-29; passed on the host |
| **The studio page (0.7.0)** | Three buttons: New concept, Show her back, Make her walk (§17) | **Done.** Released 2026-12-29; worked on the host, and its pictures decided 0.8.0 |
| **The one-picture screen (0.8.0)** | Change a part, another angle, clips, 4K, six styles, undo and a bin (§18) | **Done.** Released 2026-12-29; passed on the host |
| **More say in the results (0.8.2)** | How many (1 to 16), Variety, Make it 4K and Download where they are easy to find, New picture first, no left column, Keep (§18) | **Done.** Released 2026-12-29; passed on the host |
| **Picture stacks (0.8.3)** | Kept pictures and a stack per set in the strip, and the family of the picture on screen; 0.8.4: stacks spread out in their row, the family sits under the editor, and an edit history (§18) | **Done.** 0.8.4 passed on the host 2026-12-30 |
| **Pick a piece (0.8.5)** | A loose box or a click paints a thing along its own edges, for changing a part (§18) | Built 2026-12-30; took too much on the host, so 0.8.6 picks better |
| **Home and projects (0.8.7)** | A home page, and separate projects with their own pictures (§18) | **Done.** Released 2026-12-30; passed on the host |
| **The update button (0.9.0)** | One button for Golem Studio, InvokeAI and what is under them, and back to the whole version before (§8) | **Done.** Released 2026-12-30; passed on the host. The first real press is the update to 0.9.1 |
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
    `models_dir = ~/golem-studio-models/invoke/`.
  - `scan_models_on_startup` is meant for testing only, so it isn't used; `golem-studio models sync`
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

## 16. Admin app: Golem Studio (0.3.0)

The full plan, decisions and status are in [docs/ADMIN-PLAN.md](docs/ADMIN-PLAN.md); the design is
in [design/admin/MOCKUPS.md](design/admin/MOCKUPS.md). In short:

- **The one interface.** Start and stop, Open Invoke, logs, updates (with the driver check and
  Invoke's release notes), verify, model sync, rollback and uninstall. The `golem-studio` commands are
  the engine it drives; `toggle` and its launcher are gone.
- **PySide6 with Qt Quick**, in its own venv (`~/golem-studio/admin`, hashed lock `lock/admin.txt`),
  bringing its own Qt. Nocturne from the design; Google Sans Flex/Code with Noto fallbacks;
  Phosphor icons downloaded at install time with checksums.
- **It only runs `golem-studio` commands.** Queries run as short read-only processes; every change runs
  as a detached `golem-studio job run` in a transient user unit, so the app quitting or crashing can't
  interrupt it, and a restarted app re-attaches.
- **Closing and quitting.** X hides to the tray (a notice once). Quit is in the tray menu and the
  app menu; with InvokeAI running it asks: stop Invoke and quit, quit and leave it running, or
  cancel. The app never stops the service as a side effect.
- **Graceful stops.** If Invoke is generating, a stop asks: wait for the queue, or cancel the
  queue (the item in progress and the queued ones, since Invoke would run queued items at its
  next start). Updates, rollbacks and uninstalls wait for the queue too.
- **Nothing starts at login.** The tray exists only while the app is open. It's single-instance:
  launching it again brings the window forward.
- **Install, upgrade, uninstall** with everything else through the same installer; an upgrade
  closes a running app and reopens it as it was.

## 17. The studio page (0.7.0; its buttons were replaced in 0.8.0, §18)

Agreed with the maintainer on 2026-12-29. Three buttons over InvokeAI: New concept (Krea 2 Turbo, 8-bit),
Show her back (FLUX.3 Klein, 8-bit) and Make her walk (Wan 2.2 14B with its 4-step add-on). How to use
it is in [docs/STUDIO.md](docs/STUDIO.md).

- **One process.** `lib/studio_server.py` starts InvokeAI and adds the files in `web/` at `/studio/`.
  There is no second server, port or thing to stop. InvokeAI's own UI stays at `/`.
- **The page calls InvokeAI's API** from the browser: uploads, boards, the queue, previews, model
  downloads. We have no server code of our own behind it and keep no data: results are InvokeAI's
  images and videos on one board per button, and each carries the settings that made it. The controls
  are remembered in the browser.
- **`web/recipes.js`** holds everything about the models: sources, sizes and the graph each button
  runs. Models, sources and settings are InvokeAI 7.0.2's own starter models and defaults. Matching
  parts are fixed there, because a wrong or missing VAE is what broke the maintainer's earlier Wan clips.
- **Updates:** the page relies on InvokeAI's API and nodes, so the smoke test before every switch
  also checks that `/studio/` answers. It can't check the graphs: run `tests/check-graphs.mjs` against
  a new InvokeAI version before releasing with it.
- **Not in this version, on purpose:** the Build room, 3D, more sliders, dragging points, marking an
  area, training a style.
- **Tested without a graphics card:** a real InvokeAI 7.0.2 accepts every graph, and the page works in
  a real browser against it. That the models load, fit in 24 GB and draw what's wanted is for the host.

## 18. The one-picture screen (0.8.0)

Agreed with the maintainer on 2026-12-29, after a side-by-side test of ten models on the host. One picture in the
middle, the controls of one action on the right, every result below. How to
use it is in [docs/STUDIO.md](docs/STUDIO.md). §17's first four points still hold: one process, InvokeAI's
API, everything about models in `web/recipes.js`, the same checks before a new InvokeAI.

- **Which model does what**, by the maintainer's picks: FLUX.3 with its request helper for changes, angles and
  quick drafts; Qwen Image Edit for faces; MOSS-Image for new pictures; Wan for clips; 4xNomos2 for 4K;
  Krea only as an option.
- **A change** cuts out three times the painted area, redraws it at about a megapixel, scales it back and
  pastes it through a soft edge of the paint. Everything outside the paint keeps its pixels, at the picture's own size.
- **State.** Pictures and clips are InvokeAI's own, on the boards "Golem Studio" and "Golem Studio bin"; a
  star marks a kept one. Texts, colours and running batches are one JSON value in InvokeAI's
  client state (`golem-studio`), so every computer shows the same.
- **Files:** `web/studio.js` (the page), `view.js` (drawing, zoom, painting), `models.js` (the Models window),
  `base.js`, `recipes.js`, `variety.js` (what differs between tries), `stacks.js` (grouping and the edit history), `boards.js` (pictures and projects), `home.js` (the home page), `matching.js` and `fixes.js` (Turnaround and Body reference), `body/` (§19), `three/` (three.js, from `scripts/three.sh`), `logo.js`, and the Outfit typeface with its licence. No build step, no outside requests.
- **0.8.1** took the left column out, with its "current" picture and named parts: naming areas took longer than
  it saved. The picture you click is the one every action works on. Clicking to zoom to a part
  was planned next and dropped: the wheel does that.
- **0.8.5, Pick a piece:** SAM 2.1 large (Apache-2.0, 0.9 GB) turns a box or a point into a mask, which becomes one
  more mark beside the brush strokes. InvokeAI downloads the model the first time a step needs it, so the page asks first.
  Since 0.8.6 the step is our own, `golem_studio_pick` in `lib/studio_pick.py`: InvokeAI's `segment_anything` joins the
  model's three guesses into one, which is always the biggest, and can't take "not this" clicks.
  `lib/studio_server.py` registers it when InvokeAI starts; if a new InvokeAI breaks it, only picking stops working. Finding things by name ("hair") would need Grounding DINO too;
  only if boxes turn out not to be enough.
- **0.8.6, reference pictures:** the top choice under Style in New picture. **Copy closely** and **Same character** are
  FLUX.3 with the picture as its reference; only the words and the shape differ. **Style only** is Krea.
- **0.8.7, Home and projects:** a project is one InvokeAI board, so its pictures and name are safe with the engine
  whatever happens to the page's own state. The first one is the board "Golem Studio", which keeps that name so older versions still
  find it; the others are "Golem Studio: <name>". All share one bin. The open project is in the page's address. There are no
  accounts, on purpose. "From JuiceTheForce" on Home is the maintainer's wording.
- **0.12.0, tasks inside projects** (the maintainer's wish: Home filled up with projects that were all one game). Two levels and no
  more: a project, and its tasks. A task is what a project was, one InvokeAI board, called "Golem Studio: <project> ▸ <task>", or without
  the ▸ when both have the same name, which is how a project starts and what every older project is. The first board keeps its name;
  its task and project names are in the page's state. So nothing has to be converted, and after a Rollback every task is still there. InvokeAI 7 has
  projects of its own, but each carries its editor's own versioned document, so the page leaves those alone. Undo has two lists: one for the
  open task, one for names and moves on Home. What changes the engine goes in turn, so an Undo can't overtake what it takes back. Making or deleting a
  task clears the list on Home, on every computer, because putting old names back could then join two projects. A change to several tasks is done for all of them or none. `tests/check-projects.mjs` covers it.
- **0.12.0, for any character:** the page grew up around one character, and its requests and labels still described her. They now go with
  anyone, and `withoutOld` in `recipes.js` takes the old ones out of what was saved, where nobody changed them. What's typed (`ask`) is kept for each
  task, like its open picture.
- **0.12.0, finding the way:** the maintainer's choice is numbers on the three steps to a 3D character, and a **Guide** button with the steps in short and a link
  to `docs/GUIDE.md`. No path, no Next button: those clutter the screen.
- **0.13.0, stages** (the maintainer's design, after two mockups). Four stages in place of the row of tools: Pictures (Make or add, Edit), Matching
  views, Body and Animations, each with its steps under it. `STAGES` in `studio.js` has them; `matching.js` and `body/page.js` report their own progress.
  - **How far a task is** is read from what's in it: a kept picture, picked views, a body. Only two things are stored with the task, because nothing else shows them:
    that editing is done (`edited`) and that the body views come from somewhere else (`ownViews`). So older tasks open at the right stage by themselves.
  - **A stage opens when the one it builds on is done.** There's no "mark as done" without anything in it, on purpose: a body stage without a
    body leads nowhere. Who has body views already presses **I already have body views**.
  - **Every step has its own way back**, above the controls: the step before it, which isn't always where you came from. The **Back** at the top is that one.
  - **Explanations** of what a box is for and why go behind its "?", never on the screen.
- **0.14.0, the maintainer's findings from 0.13.0:**
  - **The names studios use:** Concept art, Turnaround, Body reference, Base mesh & rig, Animation. Matching views became two stages. Both still run in `matching.js`;
    `stage` in `VIEW_STEPS` says which one a step is in.
  - **The turnaround follows the person's own pictures.** The row below shows only the kept ones, and a click uses one for the open view (`refs`, and `boxes` for
    what's in them). No separate step for references: the screen stays as it was. The person's own back picture goes first and the approved front second, each with
    its part in the words; on the host that gave a right back view 4 times out of 4.
  - **One picture at a time**, and nothing starts by itself. A turnaround needs to be accurate, not varied. **Try again** and **Redraw** (with "Most important: …") make another;
    `due` holds which one opens by itself when it's done, and `used` which ones were approved.
  - **Edit hides the painted part from the model and its helper** (`blank`): a grey area goes into the reference picture in its place, and the cut-out is tighter. The model
    copies what it can see there, so before this every try was the old part again. On the host: 9 new ones out of 9. **Touch it up** still shows the old part.
- **0.14.1, side views that face the right way.** The words named the two sides but not the way each figure faces, so both could come out facing the same way.
  `PROFILE` in `recipes.js` says it now, everywhere a side is asked for. On the host: 12 figures out of 12 right. Each side as a picture of its own was
  tried too, and is worse: heights 3 to 5% apart, and turned a little to the front. **Turn one around** mirrors a figure in its place.
- **0.14.2, a plain body that is the character's own.** The words for the blank mannequin asked for a grey body suit and a hair bun, and nothing said whether it's a
  woman or a man, so a man in armour came out as a woman in a suit. Now the grey is the body itself, `whose` goes into the words and on to the base mesh, and the
  hair stays as it is. On the host: right 6 times out of 6 (3 grey, 3 in skin colour). Grey is a little better to shape from.
  **Change it**, **Remove it** and **Erase the painted area** now hide the old part from the model (`blank`), which copied it back every time. Something taken out
  isn't named in the words either (`NOTHING` in `recipes.js`). On the host: a hair bun gone 6 times out of 6, a hand changed 4 out of 4, arm bands gone 2 out of 2,
  though the skin there came out uneven. A magenta area did no better than the grey one. Known: on a plain background the new area is 1 to 7 levels (of 255) darker.
  Redraw one view empties the place in its own way and stays as it was.
- **Side views, still open:** in these pictures the near arm reaches forward, where a true A-pose from the side would have it hang almost straight down.
- **Wording (the maintainer's rule):** simple labels that say what the thing does; explanations go behind a "?".
- **Waits, on purpose:** naming parts by itself, "Follow the steps", a painted finish for faces, anything 3D.
- **Tested without a graphics card:** `tests/check-graphs.mjs` (a real InvokeAI 7.0.2 accepts every graph)
  and `tests/check-page.mjs` (every action in a real browser, with the big models swapped for a flat colour).
  `tests/check-views.mjs` does the same for Turnaround and Body reference, with simple figures.

## 19. Base mesh & rig (0.11.0, called Body until 0.13.0)

From the body reference to a 3D body with a skeleton. Everything runs in the browser, in plain JavaScript; InvokeAI only
keeps the pictures and the page's state.

- **One base body** (MakeHuman's, CC0, packed by `scripts/body-data.py` into `web/body/body.bin.gz`): always the same points, skeleton
  and skin weights. Every slider is an offset for each point and each joint, so a move, and later hair and clothes, fits every body made from it.
  Inside, every body is 1.75 m tall; its real height is a number used by the grid and the GLB.
- **A body** is a small piece of state: whose base, sliders, points along the outline, grabs, locks and details. `shape.js` builds the skin from it.
- **The fit** (`fit.js`, in a worker): finds the sliders and the pose of each view for which the body's outlines cover the drawn ones
  (Gauss-Newton from five starting builds), then pulls the points for what's left. It gives four tries that really differ: with the points,
  without them, and with more and with less muscle held fixed. About 12 to 17 seconds.
- **The check** (`views.js`): how much of each view doesn't fit the one body that fits them all best. On drawn sheets,
  good views come to 7.2 in 100 at most and a view of another body to 8 or more, so the limit is 7.6 (17 good sheets, 7 with a view of somebody else); hands and feet don't count. Until 0.14.2 it also
  compared the left with the right side and the front with the back, which called good sheets wrong: the same body only held its arms another way.
- **The cut-out** (`views.js`, since 0.14.3): models draw a background that gets darker toward the edges. One colour for all of it left so wide a margin that heads,
  shoulders and lit skin went with it, and the bodies came out far too slim. Now it's a smooth slope of colour, with a narrow margin. On the host: 0.05% of the front
  missing where it was 40%. Grey bodies still lose about 1% where the light on them has the background's colour. Also since then: a hand past the edge of the
  picture is left out of the fit, and of the five starts the one that covers the drawings best wins, where it was the one with the closest outline.
  What's drawn further out beside the neck counts for a tenth, except at the throat, because it can be hair.
- **Muscles** (`muscles.js`, since 0.15.0): an outline doesn't show the muscles inside it, so a muscular character comes out the right width but smooth, and the person
  brings them out. Every muscle is a few strands between real starting and ending points (checked against
  [Loyola University's muscle tables](https://www.stritch.luc.edu/lumen/meded/grossanatomy/homepage/muscletables/upperextremitymuscletable.pdf)), laid once on the plain
  body of each kind and tied to its skin points, so they go along with every other change. Each has an amount from -1 to 2 (a groove from 0), and `definition` from 0 to 2
  adds a bit of all of them and makes the valleys between them sharper. Reading the amounts from the light in the pictures is a piece of work of its own.
- **The pose** (`pose.js`, since 0.15.0): part of a body's state, in degrees for each joint and side. Everything is built in the base body's own stance, and the pose only turns
  bones afterwards, so shaping and posing don't get in each other's way. New bodies stand in an A-pose; the fit finds the pose of the drawn figures, and the GLB has
  the pose as its rest.
- **The mesh** (since 0.15.0): long edges are split until none is over 8 to 11 mm, with curved midpoints, finer around the navel and the nipples; about 115,000 points, 230,000 triangles.
- **Measured:** outlines within 1 to 3 mm at 1.75 m for five made-up sheets (a strong man, a comic hero, two heavy men, a
  woman), and 2 to 7 mm for a sheet drawn by the picture models. Seen from angles that weren't drawn, widths are 10 to 13 mm off on scanned bodies: four outlines can't tell everything, which is why the person shapes it.
- **The moves** (Mesh2Motion, CC0, packed by `scripts/body-moves.mjs`) are played on the body by turning every bone as in the clip, from this
  body's own rest. These clips never lift the collarbones, so a raised arm lifts its own, by up to 34 degrees (`raise`).
- **Helper bones** (`helpers.js`, since 0.16.0): 86 on top of the 53. Each hangs on one of the 53 and takes skin only from that one, so a program that moves just the 53 shows
  the body exactly as if there were none (0.12 mm off at most). That's why a joint has two: one on the bone above, one on the bone below, both turned halfway. Others spread
  a turn along a limb, and the rest sit at a muscle or beside a joint and only shift. What they do is worked out from the angles of the joints (`SHAPES`, `USUAL`) and the
  rig's settings, which are in the body's state as `rig` (none: the usual ones). Bodies from before have no `rig`, and the helpers belong to the base mesh, so they get them by themselves.
  A point of the skin follows up to eight bones, where three.js has four: `stage.js` adds the other four to its shader.
- **The rig step** (`tests.js`): seven test poses, each bending some joints as far as they go. The page shows the moves and the tests on the same skin the GLB gets, standing in its
  pose at rest, so both bend alike.
- **The GLB** (`glb.js`) has the seven moves with the helpers already moving, because no program moves them by itself. They have 30 pictures a second, which is how Godot reads them
  again when it imports: with the clips' own 24 its skin was up to 5 cm off in a run, now 2 mm at most (Godot 4.8). Names that end in `-loop` go round and round there. About 9.5 MB.
- **Known:** deep in the groin the skin is still a little rough in the most extreme poses. Where the hands hide the belly in the side view, the fit can make the belly too big.
- **Next:** the helpers moving live in Godot, with the game ready stage. Bones for the face, hair, cloth and hanging armour come with those steps.
  Also: typed requests that move these same controls, and bringing in a finished model.
- **Tests:** `tests/check-body.mjs` draws the views of a body with known sliders and goes through the whole step in a real browser; `tests/check-rig-page.mjs` does the same for Rig.
  `tests/check-rig.mjs` needs no browser: it bends six bodies, slim to heavy, in every test pose and move, measures how thick the joints stay and how much skin is harmed, and reads the GLB back.

## 20. Without a desktop (0.17.0)

Agreed with the maintainer on 2027-01-02. Installing, running and managing Golem Studio by command, on a computer with no
desktop. Pictures and bodies are still made on the page, in another computer's browser. The app stays the normal way.

- **`--no-app`** sets `GOLEM_STUDIO_APP=no` for install.sh, which leaves out `admin/` and the launcher and writes
  `state/no-app`. Later installers read that file, so updates and rollbacks need no option. `--app` removes it.
- **`golem-studio config`** (`lib/settings.sh`) edits `golem-studio.conf` in place. The port can't change while InvokeAI is on, because every
  command would look for it on the new one.
- **`stay-on`** is `loginctl enable-linger` for the user's own account, which systemd's default policy allows without root.
  `state/stay-on` records that Golem Studio turned it on; lingering that was there before is never turned off.
- **`start-at-boot`** copies `golem-studio-boot.service` into place and enables it. It runs `golem-studio start`, so the check for a busy
  graphics card applies. `golem-studio.service` still has no `[Install]` section. Both settings are off until the user asks.
- **Models:** `web/model-list.js` is the one list, read by the page and by `lib/model_sets.py`. InvokeAI downloads for both. The Hugging Face token is
  typed hidden or read from standard input, never an argument.
- **Over SSH** with `stay-on`, `update` and `rollback` run as a job (`outlive_ssh`), and `lib/follow_job.py` shows its events as text.
- **System libraries:** the OpenCV in InvokeAI's lock needs `libGL.so.1` and `libgthread-2.0.so.0`. Servers often lack them, so the installer checks
  before it downloads anything.
- **Left out:** making pictures by command, a sign-in for the page, containers, other graphics cards.

## 21. What to create, and weapons and props (0.18.0)

Agreed with the maintainer on 2027-01-02, after a clickable mockup. Every task has a kind, and the kind decides its stages.

- **The question** (`web/create.js`): only kinds that work have a card. It asks for a name and nothing else; every other question is in the step that uses the answer. The kind is
  kept with the task (`kind`; none: a character). `stages()` in `studio.js` gives the stages of the open task.
- **Turnaround** for an object uses the same code as a character's (`matching.js`) with other steps (`PROP_STEPS` in `recipes.js`): alone, side, ends. Its words say that there's
  no person in the picture. Nothing about a character is sent along.
- **High poly** (`web/prop/`) is the browser's work alone:
  - `read.js` reads a GLB (positions, colors, textures) into one triangle list, and `write.js` makes one again, with a named mesh for each part.
  - `blockout.js` makes the rough model: the side view's outline, with the thickness and the cross-section read from the front and top.
  - `shape.js` holds the parts and the changes. The file is never changed. What's kept in the task is small: how it stands, its size, the steps that made the parts (`ops`), the sliders of
    each part and the pulls by hand. The model on screen and in the download is built from those, so everything can be undone.
  - `stage.js` is the 3D view, and `page.js` the five steps.
- **The files** go through `POST /studio/3d` (`lib/studio_server.py`) into `3d` in the pictures folder, because a browser's own storage isn't shared between computers. The name has part of
  the checksum, so the same file is kept once and none is written over. Nothing deletes them.
- **Limits:** 200 MB, 3 million triangles and 24 parts. No Draco or Meshopt, no moving models: animations and skeletons in the file are left out.
- **Known:** without a side view to compare with, a model can come in upside down, because the wider end is put on top. Cuts follow whole triangles, so on a coarse model the edge of a cut is jagged.
- **Left out for now:** making the 3D model here, typed requests, low poly and baking, textures, where it's held.
- **Tests:** `tests/check-prop.mjs` goes through everything in a real browser, with a stand-in for the drawing, and can take a real GLB.
