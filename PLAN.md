# local-ig — Plan

Status: **built and tested on the laptop (2026-09-27); v0.1.2 awaiting first run on the rig.**
Researched 2026-09-27; every version below was checked against upstream that day.

## 1. Goal

Run ComfyUI on the gaming rig as an on/off service. You turn it on only when you want it.
When it's off, it leaves no VRAM, RAM or processes behind. You control it from a desktop
launcher or a Stream Deck button on the rig, and use it from the laptop over the home LAN.

## 2. Machines

| | Rig | Laptop |
|---|---|---|
| OS | Nobara 44, Plasma 6.7.4 | Fedora 44 KDE |
| GPU | RTX 4090 24 GB, driver 615.x | – |
| Role | Runs ComfyUI; installs **only from GitHub release downloads** | Development, tests, cutting releases; uses ComfyUI in a browser |
| Dev tools | None; none will be installed | Only what's needed to develop and test this repo (see §11) |
| Address | **10.10.51.45** (DHCP reservation) | DHCP; only needs to reach the rig |

## 3. Pinned versions (verified 2026-09-27)

| Component | Pin | Source / reason |
|---|---|---|
| ComfyUI | **v0.37.0** (released 2026-09-21) | `gh release list -R Comfy-Org/ComfyUI`. The repo moved from `comfyanonymous/ComfyUI` to `Comfy-Org/ComfyUI`. |
| PyTorch | **torch 2.14.0 + cu130** (released 2026-09-02) | ComfyUI README, Linux NVIDIA section: `pip install torch torchvision torchaudio --extra-index-url https://download.pytorch.org/whl/cu130`. The README says to use the latest stable torch unless it's less than 2 weeks old. 2.14.0 is 25 days old. Nightly cu132 is also offered; we won't use it. |
| CUDA runtime | 13.0, bundled in the torch wheels | CUDA 13.0 needs Linux driver ≥ 580.65.06. Your 615.x is well above that. No system CUDA toolkit needed. The 4090 (Ada, sm_89) is supported by CUDA 13. |
| Python | **3.13**, uv-managed | The ComfyUI README calls 3.13 "very well supported". 3.14 works, but some custom nodes may break. |
| uv | Latest release at build time, pinned by version + sha256 | A single static binary downloaded to `~/local-ig/bin/uv`. Nothing is installed system-wide. |
| Frontend etc. | Whatever ComfyUI v0.37.0's `requirements.txt` pins (`comfyui-frontend-package==1.52.7`, …) | Frozen into our lock file. |

**Reproducibility:** on the laptop, `uv pip compile` resolves ComfyUI's `requirements.txt` plus
torch cu130 for `x86_64-manylinux_2_28` / Python 3.13 into `lock/requirements-<comfy-tag>.txt`,
with hashes. The rig installs with `uv pip sync --require-hashes`, so it gets exactly what was
tested, byte for byte. ComfyUI's source (the tag's GitHub tarball) and uv are downloaded from
their public GitHub releases at install time and checked against the sha256s in
`versions.env`. The rig never contacts this private repo. Later, `local-ig update` (§8) moves
to newer ComfyUI releases with a fresh resolution.

## 4. Layout on the rig

```
~/local-ig/                          ← install folder; everything here is disposable
  bin/local-ig                       control script (symlinked from ~/.local/bin/local-ig)
  bin/uv                             pinned uv binary
  python/                            uv-managed CPython 3.13 (UV_PYTHON_INSTALL_DIR)
  cache/                             uv cache (UV_CACHE_DIR), kept here so uninstall leaves nothing behind
  releases/<comfy-tag>/ComfyUI/      unpacked ComfyUI source
  releases/<comfy-tag>/.venv/        venv for that release
  current  -> releases/v0.37.0       what the service runs
  previous -> releases/<older>       rollback target (only one previous kept)
  config/local-ig.conf               port, GPU thresholds
  config/extra_model_paths.yaml      points ComfyUI at the models folder
  input/  temp/                      ComfyUI input/temp dirs, kept outside the release so they survive updates

~/local-ig-user/                     ← ComfyUI user dir: settings, saved workflows, comfyui.db;
                                       kept by uninstall unless --purge-user

~/local-ig-models/                   ← models; NEVER touched by install/update/uninstall
  checkpoints/ diffusion_models/ text_encoders/ vae/ loras/ upscale_models/ controlnet/ …

~/Pictures/local-ig/                 ← generated images (--output-directory); NEVER touched unless asked
```

ComfyUI is launched with `--extra-model-paths-config ~/local-ig/config/extra_model_paths.yaml`,
`--output-directory ~/Pictures/local-ig`, `--user-directory ~/local-ig-user`,
`--input-directory`, `--temp-directory` and `--disable-auto-launch`. All of these flags are
confirmed in v0.37.0's `comfy/cli_args.py`. The YAML marks `~/local-ig-models` with
`is_default: true`, so downloads land there and not inside the release.

Venvs are per release. uv's cache hardlinks files on the same filesystem, so a second venv costs
little disk space. This makes rollback a symlink flip that can't be hurt by dependency drift.

## 5. systemd user service

`~/.config/systemd/user/local-ig.service` (source: `systemd/local-ig.service`; install.sh fills
in the absolute paths):

```ini
[Unit]
Description=local-ig (ComfyUI)
# Deliberately NO [Install] section: `systemctl --user enable` has nothing to hook into,
# so the service can never start at boot or login.

[Service]
Type=exec
Environment=PORT=8188 EXTRA_ARGS=
EnvironmentFile=-~/local-ig/config/local-ig.conf
ExecStart=~/local-ig/current/.venv/bin/python ~/local-ig/current/ComfyUI/main.py \
  --listen 0.0.0.0 --port ${PORT} --disable-auto-launch \
  --extra-model-paths-config ~/local-ig/config/extra_model_paths.yaml \
  --output-directory ~/Pictures/local-ig --user-directory ~/local-ig-user \
  --input-directory ~/local-ig/input --temp-directory ~/local-ig/temp $EXTRA_ARGS
KillMode=control-group      # SIGTERM then SIGKILL to EVERY process in the cgroup
TimeoutStopSec=20
SendSIGKILL=yes
Restart=no                  # a crash stays stopped; no surprise VRAM use mid-game
```

`EXTRA_ARGS` in `local-ig.conf` passes extra ComfyUI flags. The laptop end-to-end test uses it
for `--cpu`.

Why this should work where the distrobox attempt didn't: ComfyUI runs as a plain child of the
user manager, so everything it spawns lands in the unit's cgroup. When the unit stops, systemd
kills the whole cgroup, and there is no container runtime left holding the GPU.

**Stop verification**, done by `local-ig stop` every time:
1. Before stopping, record the cgroup's PIDs and the VRAM in use.
2. Run `systemctl --user stop local-ig`.
3. Check that the cgroup is empty (`systemctl --user show -p ControlGroup` → `cgroup.procs`) and
   that none of the recorded PIDs appear in `nvidia-smi --query-compute-apps=pid`.
4. Read VRAM again. The notification says how much was freed. A leftover process gives a
   critical notification and a non-zero exit.

## 6. Control script: `local-ig`

Bash, one file, used by the launcher, a Stream Deck and a terminal alike. Commands are
serialized with `flock`, so a double-press can't race.

| Command | Behaviour | Exit |
|---|---|---|
| `start [--open] [--force]` | GPU check (below) → `systemctl --user start` → poll `http://127.0.0.1:$PORT/system_stats` until it answers (timeout 180 s). If the unit dies meanwhile, fail at once with the journal tail. Then a notification, plus `xdg-open` if `--open`. | 0 ok / 1 failed / 2 refused (GPU busy) |
| `stop` | Stop + verification (§5) → notification "Stopped — freed X GB VRAM". | 0 ok / 1 leftovers found |
| `toggle [--open]` | `start` if off, `stop` if on. | as above |
| `status` | Prints exactly `on` or `off`. `on` = unit active. | **0 = on, 1 = off** |
| `update [--check] [--yes]` | Newest ComfyUI release with freshly resolved packages: preview → confirm → build beside → smoke test → switch (§8). | 0 ok or nothing to do / 1 failed or refused |
| `rollback` | Stop if running, swap `current`/`previous`, report. | |
| `uninstall [--purge-…]` | Runs `~/local-ig/uninstall.sh` (§8). | |
| `inspect <file>` | Reads a `.safetensors` header (coreutils only): checkpoint/LoRA/VAE, SDXL or not, target folder, and whether it carries ComfyUI's `v_pred`/`ztsnr` markers. | 0 / 1 not safetensors |
| `verify` | Rig self-check: unit not enabled, paths, torch sees the GPU, VRAM after stop. Output to paste back into a Claude session. | |

**GPU busy check:** `nvidia-smi --query-gpu=memory.used,memory.total,utilization.gpu`, sampled 3
times over ~1.5 s. Games are graphics clients, so they don't show in `--query-compute-apps`, but
they do count in `memory.used`. By default it refuses, with a warning notification, if **VRAM
used > 8 GB or GPU utilization > 50 %**. A Plasma desktop idles around 1–2 GB. Both thresholds
can be changed in `local-ig.conf`, and `--force` overrides the check.

Notifications use `notify-send` (libnotify, present on Plasma). **Desktop launcher:**
`~/.local/share/applications/local-ig.desktop` runs `local-ig toggle --open`, with a bundled icon.
**Stream Deck:** the README will cover StreamController (Flatpak). A Flatpak must call
`flatpak-spawn --host ~/.local/bin/local-ig toggle`. For the state display, run `local-ig status`
and use its exit code.

## 7. Laptop access

ComfyUI listens on the network from the first start (`--listen 0.0.0.0`, IPv4). There's no
localhost-only stage. The laptop connects to **http://10.10.51.45:8188**, the rig's DHCP
reservation.

**No firewall changes.** The project adds, changes and proposes no firewall rules, and it makes
no system-wide changes of any kind. The rig's existing network access is relied on as-is.
`local-ig verify` reports whether ComfyUI answers on the rig's LAN address, for diagnosis only.

## 8. Installer, install.sh, `local-ig update`, uninstall

**Release format:** each GitHub release publishes exactly one asset, the self-extracting installer
**`local-ig-install-<version>.sh`**. It's small, because it contains only this repo's files. Its
release notes carry the install, update and uninstall commands (`scripts/release.sh`). How it
works:
- It's a short bash header (`installer/stub.sh`) followed by a gzipped tar of `install.sh`,
  `uninstall.sh`, `bin/`, `lib/`, `systemd/`, `desktop/`, `config/`, `lock/`, `versions.env` and
  the docs.
- The header holds the payload's SHA-256. The installer extracts the payload to a `mktemp` dir,
  verifies it (refusing on any mismatch), unpacks it, and runs `install.sh`, or `uninstall.sh`
  with `--uninstall`. It removes the temp dir on exit, including on failure. `--check` verifies
  only.
- The private repo is never contacted. Downloads at install time:
  - ComfyUI's source and uv, from their public GitHub releases, checked against the sha256s in
    `versions.env`. GitHub publishes no checksum for tag archives, so `COMFY_SHA256` is the one
    recorded when the pin was tested; uv's is from its published `.sha256`.
  - Python via `uv python install`, which checks uv's built-in checksums.
  - Wheels from PyPI and download.pytorch.org, with hashes from the lock.
- PyTorch/Triton compile caches go to `~/local-ig/cache/`, not `/tmp` or `~/.triton`.

**install.sh** is idempotent, safe to re-run, and upgrades in place:
1. Preflight: `nvidia-smi` works, the driver is ≥ 580, and it's not run as root.
2. On an existing install: stop ComfyUI first if it's running, and start it again at the end. No
   uninstall is ever needed, including for later versions such as a UI.
3. Install local-ig's own files. Config files are written **only if absent**; models, images,
   workflows and settings are never touched.
4. Ensure the pinned uv (downloaded, sha256 checked) and the Python 3.13 it manages.
5. Decide on the ComfyUI release:
   - If the installer's tested ComfyUI is newer than the current one, or there's none yet: check
     disk space, download it (sha256 checked), build the venv with `uv pip sync
     --require-hashes` from the lock, smoke-test it, and switch.
   - If the current ComfyUI came from `local-ig update` and is the same or newer, keep it: an
     installer never downgrades.
6. Install the unit, launcher and `~/.local/bin` symlink. Run `systemctl --user daemon-reload`.
   **Never** `enable`.

**`local-ig update`** moves to ComfyUI's newest release without a new installer:
1. Ask the GitHub API for `Comfy-Org/ComfyUI`'s latest release. Stop if it's not newer than the
   current one.
2. Download its source archive. GitHub publishes no checksum for it, so the sha256 is shown, not
   verified.
3. Resolve its `requirements.txt` **fresh** (not from the lock) with `uv pip compile
   --generate-hashes --torch-backend <cu130>`, for the running Python.
   `--exclude-newer-package` keeps torch, torchvision and torchaudio to releases at least 14
   days old, as ComfyUI's README advises. The resulting lock is stored in the release dir.
4. **Preview:** ComfyUI old → new (release date, link, sha256) and a package diff, installed vs
   resolved, with key packages first. Then ask [y/N].
   - `--check` stops after the preview.
   - `--yes` skips the question.
   - Without a terminal, it refuses unless given `--yes`.
5. Build next to the running version and smoke-test it. Only if that passes: stop if running,
   switch, and start again.

**Building and switching** (`lib/release.sh`, shared by install.sh and update):
1. Build the new release dir next to the running one: `releases/<tag>-<lock hash>`, with
   `.release` recording its tag, source (installer or update) and build time.
2. Smoke test: run the new ComfyUI briefly on a spare port bound to 127.0.0.1, with throwaway
   dirs and an in-memory database. `/system_stats` must answer and `torch.cuda.is_available()`
   must be true. Then stop it.
3. Only if that passes: stop the service if running, back up `comfyui.db`, move `previous` → the
   old `current` and `current` → new, and restart the service if it was running.
4. If it fails: delete the new dir, leave `current` untouched, and report.
5. `local-ig rollback` flips back to the previous release and restores its database backup. One
   previous release is kept; older ones are pruned.

**uninstall.sh** can also be run as `local-ig uninstall` or `bash local-ig-install-<v>.sh
--uninstall`.
- It stops the service and removes the unit, launcher, symlink and all of `~/local-ig`,
  including `python/` and `cache/`.
- By default it **keeps** `~/local-ig-models`, `~/Pictures/local-ig` and `~/local-ig-user`
  (settings, saved workflows).
- Removing any of those is an explicit option: `--purge-models`, `--purge-images` or
  `--purge-user`. Each asks for a typed confirmation.

## 9. Repo layout

```
bin/local-ig              control script (incl. update, rollback, uninstall, inspect, verify)
install.sh uninstall.sh
installer/stub.sh         self-extracting installer header
lib/common.sh             shared helpers (paths, logging, uv env, release links, rollback)
lib/release.sh            download, build, smoke test (install.sh and local-ig update)
systemd/local-ig.service
desktop/local-ig.desktop  desktop/local-ig.svg
config/local-ig.conf.default  config/extra_model_paths.yaml.in
versions.env              tested pins: COMFY_TAG/URL/SHA256, TORCH_*, PYTHON_VERSION, UV_VERSION/URL/SHA256
lock/requirements-<tag>.txt
scripts/lock.sh           regenerate the lock (laptop)
scripts/build-installer.sh  pack a release tree into local-ig-install-<version>.sh
scripts/release.sh        lint + test + build installer + gh release create with the commands (laptop)
scripts/e2e-cpu.sh        laptop end-to-end test: real installer, update, rollback, systemd, ComfyUI on CPU torch
tests/                    bats tests with stub nvidia-smi / systemctl / notify-send / curl / uv
workflows/                (later phase) saved ComfyUI workflows
```

## 10. Build order and progress

1. ✅ Docs: PLAN.md, CLAUDE.md, README.md, SETUP.md.
2. ✅ `versions.env` + `scripts/lock.sh` + lock file.
3. ✅ `lib/common.sh`, `bin/local-ig`, unit file, desktop file, with bats tests using stubs.
4. ✅ `install.sh`, `uninstall.sh`, the self-extracting installer and `local-ig update`, with bats
   tests against a fake `$HOME` (68 tests in total).
5. ✅ Laptop systemd checks:
   - `scripts/e2e-cpu.sh`, with CPU torch:
     - The real installer, pinned to ComfyUI's second-newest release, installs it. A re-run is a
       no-op.
     - Real start/status/stop.
     - `local-ig update --check` then `--yes` moves to the newest release against real GitHub.
     - Re-running the older installer keeps the newer ComfyUI, and rollback works.
     - `--uninstall` keeps the data.
   - A kill test: a transient unit with a SIGTERM-ignoring child, a `setsid` daemon and a `nohup`
     child. `stop` killed all of them, using SIGKILL after the timeout.
6. ✅ `scripts/release.sh`. Releases so far:
   - v0.1.1 bundled ComfyUI, uv and Python.
   - **v0.1.2** is small (repo files only). It adds `local-ig update`, in-place upgrades and
     `local-ig uninstall`, and is a pre-release.
   - The obsolete v0.1.0 (tarball) and v0.1.1 (bundled installer) releases were deleted;
     their git tags remain.
7. ⏳ **On the rig (you):** install → `local-ig verify` → start/stop cycles with `nvidia-smi` →
   laptop access. Paste the output back, and fix anything it turns up.

## 11. Testing — what can and can't be proven on the laptop

| On the laptop | Only on the rig |
|---|---|
| shellcheck on every script; bats tests of each command's logic, exit codes and notifications via stubs; install/uninstall/update/rollback against a temp `$HOME`; the lock resolves for the cu130/py3.13 target; cgroup kill semantics with a dummy unit | Real CUDA init; real VRAM freed after stop (`nvidia-smi`); GPU-busy threshold against an actual game; laptop → rig access |

Known: torchaudio stopped releasing at 2.11, so the lock pairs torch 2.14.0 with torchaudio
2.11.0. Its native libraries use torch's stable ABI (`abi3`). `import torchaudio` works with torch
2.14 in the laptop test, and install's smoke test repeats that import on the rig. Only ComfyUI's
audio nodes use torchaudio.

Laptop dev tools, all user-local and removable: **uv** in `~/.local/bin`, **shellcheck** via
`uv tool install shellcheck-py`, and **bats-core** as a git submodule under `tests/`. Nothing
from dnf, no sudo.

## 12. Later phase (not now): ultrawide wallpaper workflow

The pipeline is a saved workflow in `workflows/`:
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

## 13. Decisions (2026-09-27)

- **No firewall rules**, now or later. ComfyUI listens on the LAN from the start.
- The rig is at **10.10.51.45** (DHCP reservation).
- Browser downloads of private-repo releases are fine.
- Uninstall keeps models, images **and** ComfyUI settings/workflows by default. Each can be
  purged with an explicit option.
- Folder names and GPU thresholds (8 GB VRAM / 50 % utilization) are approved.
- Laptop tools are approved: uv in `~/.local/bin`, shellcheck via uv, bats as a submodule.
