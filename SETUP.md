# SETUP — rebuilding from scratch

For future me, after a reformat of the rig or the laptop. Keep this in step with README.md.

> **Status: v0.1.0 pre-release.** These steps are tested on the laptop and not yet on the rig.
> They will be corrected after the first real install.

## Rig (Nobara)

Prerequisites: the NVIDIA driver is installed and `nvidia-smi` works. Driver ≥ 580 is required,
and 615.x is current. Nothing else is needed; don't install dev tools.

1. **Download** the latest `local-ig-<version>.tar.gz` from the repo's GitHub Releases page.
   The repo is private, so be logged in to GitHub in the browser.
2. **Extract and install:**
   ```bash
   cd ~/Downloads && tar xf local-ig-*.tar.gz && cd local-ig-*/
   ./install.sh
   ```
   It is safe to run again if it's interrupted. It downloads uv, Python 3.13, ComfyUI and PyTorch
   into `~/local-ig`, which is several GB on the first run.
3. **Check it:** `local-ig start --open`, then make a first image by following README.md's "Your
   first image" (the SDXL template plus your checkpoint's Civitai settings). Then run
   `local-ig stop` and confirm `nvidia-smi` shows no python process, or run `local-ig verify`.
4. **Rig address:** the router has a DHCP reservation giving the rig **10.10.51.45**. If you
   replace the router or the rig's network card, recreate it. ComfyUI listens on the network as
   soon as it starts, and no firewall changes are needed or made.
5. **Models:** Illustrious and NoobAI checkpoints and LoRAs from Civitai. Put them in
   `~/local-ig-models/<folder>/`, choosing the folder by the page's **Type** field; README.md
   "Models from Civitai" has the table, and `local-ig inspect <file>` tells you too. Check NoobAI
   downloads for v-pred (README.md "V-prediction"). If `~/local-ig-models` survived the reformat,
   or you restored it from backup, there's nothing to do. The same goes for `~/local-ig-user/`
   (settings, saved workflows).
6. **Stream Deck (StreamController Flatpak):** add a "Run command" action with the command
   `flatpak-spawn --host /home/<you>/.local/bin/local-ig toggle`. Use the full path, because
   `~` may not be expanded there. For the state display, use `local-ig status` (exit 0 = on).

## Laptop (Fedora)

Nothing is needed just to *use* it: a browser pointed at `http://10.10.51.45:8188`.

To *develop* this repo (user-local tools only, no sudo):
```bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # uv → ~/.local/bin
uv tool install shellcheck-py
gh repo clone juicetheforce/local-ig && cd local-ig && git submodule update --init
```

Day-to-day development:
```bash
tests/bats/bin/bats tests/                 # unit tests (stubs; ~1 min)
scripts/e2e-cpu.sh "$(mktemp -d)"          # real systemd + real ComfyUI on CPU torch (~2 min, ~3 GB)
scripts/lock.sh                            # after changing a pin in versions.env
scripts/release.sh [--prerelease]          # bump LOCAL_IG_VERSION in versions.env first
```

Updating ComfyUI or PyTorch:
1. Check upstream: `gh release list -R Comfy-Org/ComfyUI`, and the PyTorch line in ComfyUI's
   README.
2. Update `versions.env`. `COMFY_SHA256` is the `sha256sum` of the tag's `archive/refs/tags`
   tarball.
3. Run `scripts/lock.sh`, then the tests, then bump `LOCAL_IG_VERSION` and release.
4. On the rig, run `./update.sh` from the new download.

## Removing it

Run `./uninstall.sh` from a release folder. It keeps models, images and ComfyUI settings/saved
workflows. Add `--purge-models`, `--purge-images` or `--purge-user` to delete those too.
