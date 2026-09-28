# local-ig

Local image generation on the gaming rig. ComfyUI runs as an on/off service: it runs when you
turn it on, and when you turn it off it leaves no VRAM, RAM or processes behind.

> **Status: v0.1.0 pre-release.** Tested on the laptop; not yet run on the rig. The design is
> in [PLAN.md](PLAN.md).

To rebuild from scratch after a reformat, see [SETUP.md](SETUP.md).

## Daily use (on the rig)

| Want to… | Do |
|---|---|
| Turn it on or off | Click **local-ig** in the app launcher, press the Stream Deck button, or run `local-ig toggle` |
| Turn it on and open the UI | The launcher does this automatically. From a terminal: `local-ig start --open` |
| Check whether it's running | `local-ig status` prints `on` or `off` (exit code 0 or 1) |
| Turn it off | `local-ig stop`. A notification confirms how much VRAM was freed. |

- **It won't start while a game is using the GPU.** You get a warning notification instead.
  To start anyway, run `local-ig start --force`.
- **It never starts on its own.** It stays off at boot and at login, and a crash leaves it off.

## Using it from the laptop

Turn it on at the rig, then open **http://10.10.51.45:8188** on the laptop. That address is the
rig's DHCP reservation on the router.

ComfyUI has no login, so anything on the home network can use it while it's on. It's off
whenever you're not using it.

## Where things live (rig)

| What | Where | Survives reinstall / uninstall? |
|---|---|---|
| Models | `~/local-ig-models/` (checkpoints, loras, vae, upscale_models, …) | Yes. Deleted only with `--purge-models` |
| Generated images | `~/Pictures/local-ig/` | Yes. Deleted only with `--purge-images` |
| ComfyUI, Python, venvs | `~/local-ig/` | No. Disposable, rebuilt by install |
| Settings and saved workflows | `~/local-ig-user/` | Yes. Deleted only with `--purge-user` |
| Config: port, GPU-busy limits, extra ComfyUI flags | `~/local-ig/config/local-ig.conf` | Survives update and re-install. Removed by uninstall |
| Service unit | `~/.config/systemd/user/local-ig.service` | Removed by uninstall |

## Updating and rolling back

1. Download the newer release from GitHub on the rig.
2. Extract it and run `./update.sh`.

The new version is built alongside the current one and tested before the switch, so a failed
update changes nothing. If something is wrong afterwards, run `local-ig rollback`.

## Troubleshooting

- Logs: `journalctl --user -u local-ig -e`
- Is anything still on the GPU? `nvidia-smi`. After `local-ig stop` it should show no python process.
- Full self-check: `local-ig verify`
- It says "GPU busy" but no game is running: check `nvidia-smi`. The limits are
  `GPU_MAX_VRAM_MB` and `GPU_MAX_UTIL` in `local-ig.conf`.
- Extra ComfyUI flags go in `EXTRA_ARGS="…"` in `local-ig.conf`. Then `local-ig stop` and
  `local-ig start`.

## Versions

ComfyUI v0.37.0, PyTorch 2.14.0 (CUDA 13.0 wheels), Python 3.13 managed by uv. The exact pins
are in `versions.env`.
