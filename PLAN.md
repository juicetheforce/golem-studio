# local-ig — Plan

Status: **proposal, not yet built.** Nothing below has been implemented or run on the rig.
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
| Address | Unknown until install; DHCP | 10.10.51.136 (wired), 10.10.51.56 (Wi-Fi), subnet **10.10.50.0/23** |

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
tested, byte for byte. The ComfyUI source comes from the tag's GitHub tarball. The tarball's
sha256 is recorded in `versions.env`, and install fails if it doesn't match.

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
  config/local-ig.conf               port, listen address, GPU thresholds, paths
  config/extra_model_paths.yaml      points ComfyUI at the models folder
  user/                              ComfyUI user dir: settings, saved workflows, comfyui.db
  input/  temp/                      ComfyUI input/temp dirs, kept outside the release so they survive updates

~/local-ig-models/                   ← models; NEVER touched by install/update/uninstall
  checkpoints/ diffusion_models/ text_encoders/ vae/ loras/ upscale_models/ controlnet/ …

~/Pictures/local-ig/                 ← generated images (--output-directory); NEVER touched unless asked
```

ComfyUI is launched with `--extra-model-paths-config ~/local-ig/config/extra_model_paths.yaml`,
`--output-directory ~/Pictures/local-ig`, `--user-directory ~/local-ig/user`,
`--input-directory`, `--temp-directory` and `--disable-auto-launch`. All of these flags are
confirmed in v0.37.0's `comfy/cli_args.py`. The YAML marks `~/local-ig-models` with
`is_default: true`, so downloads land there and not inside the release.

Venvs are per release. uv's cache hardlinks files on the same filesystem, so a second venv costs
little disk space. This makes rollback a symlink flip that can't be hurt by dependency drift.

## 5. systemd user service

`~/.config/systemd/user/local-ig.service`:

```ini
[Unit]
Description=local-ig (ComfyUI)
# Deliberately NO [Install] section: `systemctl --user enable` has nothing to hook into,
# so the service can never start at boot or login.

[Service]
Type=exec
EnvironmentFile=%h/local-ig/config/local-ig.conf
ExecStart=%h/local-ig/current/.venv/bin/python %h/local-ig/current/ComfyUI/main.py \
  --listen ${LISTEN_ADDR} --port ${PORT} --disable-auto-launch \
  --extra-model-paths-config %h/local-ig/config/extra_model_paths.yaml \
  --output-directory %h/Pictures/local-ig --user-directory %h/local-ig/user \
  --input-directory %h/local-ig/input --temp-directory %h/local-ig/temp
KillMode=control-group      # SIGTERM then SIGKILL to EVERY process in the cgroup
TimeoutStopSec=20
SendSIGKILL=yes
Restart=no                  # a crash stays stopped; no surprise VRAM use mid-game
```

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
| `rollback` | Stop if running, swap `current`/`previous`, report. | |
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

## 7. Laptop access and firewall (needs sudo — to be applied by you, not by scripts)

ComfyUI has no authentication. **Important finding:** Fedora's default desktop zone,
`FedoraWorkstation`, accepts **all TCP/UDP ports 1025–65535 from anywhere**. Nobara is Fedora-based,
so if the rig uses that zone, 8188 is already open to every device on the LAN. That means an
"allow the subnet" rule on its own would not restrict anything. We need an allow rule *plus* a
drop rule, both scoped to port 8188 only.

We'll use rich rules in the rig's active zone. The alternative is a source-based zone, but that
would move *all* traffic from the subnet into a new zone and could break Steam Remote Play, KDE
Connect and similar. The proposed rules are below, where `<ZONE>` is the output of
`firewall-cmd --get-default-zone` on the rig:

```bash
sudo firewall-cmd --permanent --zone=<ZONE> \
  --add-rich-rule='rule priority="-100" family="ipv4" source address="10.10.50.0/23" port port="8188" protocol="tcp" accept'
sudo firewall-cmd --permanent --zone=<ZONE> \
  --add-rich-rule='rule priority="-99" port port="8188" protocol="tcp" drop'
sudo firewall-cmd --reload
```

Rich rules with negative priority are evaluated before the zone's port ranges. The first rule
admits the home subnet. The second drops 8188 from anywhere else, over IPv4 and IPv6. ComfyUI
listens on IPv4 only (`0.0.0.0`), not `::`. This is the **only** system-wide change in the project.

Delivery: `firewall.sh` in the release only **prints** these commands, filled in with the rig's
real zone, plus the matching `--remove-rich-rule` commands. You run them yourself.

**Safe default:** `LISTEN_ADDR=127.0.0.1` until you've applied the rule. After that, you set
`LISTEN_ADDR=0.0.0.0` in `local-ig.conf`, and SETUP.md walks through it. ComfyUI is never exposed
before the firewall is in place.

Laptop use: `http://<rig-ip>:8188`. A DHCP reservation for the rig on the router is recommended,
so the address stays fixed.

## 8. install.sh / update / uninstall.sh

The release artifact is `local-ig-<version>.tar.gz`, containing `install.sh`, `uninstall.sh`,
`update.sh`, `firewall.sh`, `bin/local-ig`, `systemd/local-ig.service`, `desktop/`, `lock/`
and `versions.env`. On the rig: download it from the GitHub release page in the browser,
extract it, and run `./install.sh`.

**install.sh** is idempotent and safe to re-run:
1. Preflight: `nvidia-smi` works, the driver is ≥ 580, there's enough free disk space, and it's
   not run as root.
2. Ensure the pinned uv is in `~/local-ig/bin` (sha256 checked). Ensure the Python 3.13 it manages.
3. If `releases/<tag>` is missing or incomplete, download the ComfyUI tarball, check its sha256,
   extract it, create the venv and `uv pip sync --require-hashes` the lock.
4. Write config files **only if absent**, so your edits survive. Create the models, output,
   user, input and temp folders.
5. Install the unit, launcher and `~/.local/bin` symlink. Run `systemctl --user daemon-reload`.
   **Never** `enable`.
6. Point `current` at the new release, via the same staged path as update.
7. Print the firewall step and next steps.

**update.sh** comes from a newer release download:
1. Build the new release dir alongside the running one (step 3 above).
2. Smoke test: run the new ComfyUI briefly on a spare port bound to 127.0.0.1 → `/system_stats`
   answers → `torch.cuda.is_available()` → stop.
3. Only if that passes: stop the service if running, move `previous` → the old `current`, and
   `current` → new. Restart the service if it was running.
4. If it fails: leave `current` untouched and report.
5. `update.sh --rollback` and `local-ig rollback` flip back to the previous release. One previous
   release is kept; older ones are pruned.

**uninstall.sh** stops the service and removes the unit, launcher, symlink and all of
`~/local-ig`, including `python/` and `cache/`. It keeps `~/local-ig-models` and
`~/Pictures/local-ig` unless given `--purge-models` or `--purge-images`, each with a typed
confirmation. It prints the firewall `--remove-rich-rule` commands for you to run with sudo.

## 9. Repo layout (planned)

```
bin/local-ig              control script
install.sh update.sh uninstall.sh firewall.sh
lib/common.sh             shared helpers (paths, logging, uv env)
systemd/local-ig.service
desktop/local-ig.desktop  desktop/local-ig.svg
config/local-ig.conf.default  config/extra_model_paths.yaml.in
versions.env              COMFY_TAG, COMFY_SHA256, TORCH_VERSION, CUDA_TAG, PYTHON_VERSION, UV_VERSION, UV_SHA256
lock/requirements-<tag>.txt
scripts/lock.sh           regenerate the lock (laptop)
scripts/release.sh        build tarball + gh release create (laptop)
tests/                    bats tests with stub nvidia-smi / systemctl / notify-send / curl
workflows/                (later phase) saved ComfyUI workflows
```

## 10. Build order

1. Docs (this commit): PLAN.md, CLAUDE.md, README.md, SETUP.md.
2. `versions.env` + `scripts/lock.sh` + lock file.
3. `lib/common.sh`, `bin/local-ig`, unit file, desktop file, with bats tests using stubs.
4. `install.sh`, `update.sh`, `uninstall.sh`, `firewall.sh`, tested against a fake `$HOME` on
   the laptop, with a dummy HTTP server standing in for ComfyUI.
5. Laptop-side systemd check: a throwaway user unit with a process tree (a parent plus forked
   children), run to prove `KillMode=control-group` leaves nothing behind. It's removed afterwards.
6. `scripts/release.sh`, then cut `v0.1.0`.
7. **On the rig (you):** install → `local-ig verify` → start/stop cycles with `nvidia-smi` →
   firewall → laptop access. Paste the output back, and fix anything it turns up.

## 11. Testing — what can and can't be proven on the laptop

| On the laptop | Only on the rig |
|---|---|
| shellcheck on every script; bats tests of each command's logic, exit codes and notifications via stubs; install/uninstall/update/rollback against a temp `$HOME`; the lock resolves for the cu130/py3.13 target; cgroup kill semantics with a dummy unit | Real CUDA init; real VRAM freed after stop (`nvidia-smi`); GPU-busy threshold against an actual game; firewall rule; laptop → rig access |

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

Suggested starting set: Z-Image or FLUX.2 klein 4B for dark and painterly images, Anima for
anime, FLUX.1 Fill for the sides, and UltraSharpV2 for the upscale. We'll re-verify all of this
when the phase starts.

## 13. Open questions for you

1. **Is 10.10.50.0/23 your home network?** It's what the laptop is on right now, via both wired and
   Wi-Fi, and it's the subnet the firewall rule would allow.
2. **Private repo vs rig downloads:** the rig has no `gh` and no token. Downloading private
   release assets through the browser, while logged in to GitHub, works. That's the plan unless
   you'd rather make the repo public.
3. **Uninstall and saved workflows:** you said to remove everything except models and images.
   ComfyUI's saved workflows and settings (`~/local-ig/user/`) would therefore be deleted.
   Keep that, or keep `user/` by default too?
4. **Folder names:** are `~/local-ig`, `~/local-ig-models` and `~/Pictures/local-ig` OK?
5. **GPU busy thresholds:** 8 GB VRAM / 50 % utilization. OK as starting values?
