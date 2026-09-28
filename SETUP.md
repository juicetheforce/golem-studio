# SETUP — rebuilding from scratch

For future me, after a reformat of the rig or the laptop. Keep this in step with README.md.

> **Status: v0.1.1 pre-release.** These steps are tested on the laptop and not yet on the rig.
> They will be corrected after the first real install.

## Rig (Nobara)

Prerequisites: the NVIDIA driver is installed and `nvidia-smi` works. Driver ≥ 580 is required,
and 615.x is current. Nothing else is needed; don't install dev tools.

1. **Download** the one file on the latest GitHub release, `local-ig-install-<version>.sh`,
   from the repo's Releases page. The repo is private, so be logged in to GitHub in the browser.
2. **Run it.** The release notes show the exact command next to the download:
   ```bash
   bash ~/Downloads/local-ig-install-0.1.1.sh
   ```
   That's all there is to it: nothing to extract, and nothing else to download.
   - It verifies its own contents by checksum first, and refuses if the file is damaged.
   - It's safe to run again if it's interrupted, and it cleans up its temporary files.
   - ComfyUI, uv and Python 3.13 are packed inside it. It downloads only the Python packages
     (PyTorch and ComfyUI's dependencies, several GB on the first run) from PyPI and
     download.pytorch.org, into `~/local-ig`.
   - The same command with a newer installer updates an existing install.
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
   tarball. For a new Python, update `PYTHON_*` from
   `uv python list cpython-<version>-linux-x86_64-gnu --only-downloads --show-urls` and
   python-build-standalone's `SHA256SUMS`.
3. Run `scripts/lock.sh`, then the tests and `scripts/e2e-cpu.sh`, then bump `LOCAL_IG_VERSION`
   and run `scripts/release.sh`. It packs ComfyUI, uv and Python into
   `local-ig-install-<version>.sh` (`scripts/vendor.sh` + `scripts/build-installer.sh`) and
   publishes that one file. The release notes include the `bash ~/Downloads/…` command.
4. On the rig, download the new installer and run it with the command from the release notes.

## Removing it

Run `~/local-ig/uninstall.sh`. It keeps models, images and ComfyUI settings/saved
workflows. Add `--purge-models`, `--purge-images` or `--purge-user` to delete those too.
