# SETUP — rebuilding from scratch

For future me, after a reformat of the rig or the laptop. Keep this in step with README.md.

> **Status: being built.** These steps are the intended procedure (see PLAN.md). They
> will be checked and corrected on the first real install.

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
3. **Check it:** `local-ig start --open`, generate something, then `local-ig stop` and confirm
   `nvidia-smi` shows no python process. Or run `local-ig verify`.
4. **Rig address:** the router has a DHCP reservation giving the rig **10.10.51.45**. If you
   replace the router or the rig's network card, recreate it. ComfyUI listens on the network as
   soon as it starts, and no firewall changes are needed or made.
5. **Models:** put them in `~/local-ig-models/<type>/`. If that folder survived the reformat, or
   you restored it from backup, there's nothing to do. The same goes for `~/local-ig-user/`
   (settings, saved workflows).
6. **Stream Deck (StreamController Flatpak):** add a "Run command" action with the command
   `flatpak-spawn --host ~/.local/bin/local-ig toggle`. For the state display, use
   `local-ig status` (exit 0 = on).

## Laptop (Fedora)

Nothing is needed just to *use* it: a browser pointed at `http://10.10.51.45:8188`.

To *develop* this repo (user-local tools only, no sudo):
```bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # uv → ~/.local/bin
uv tool install shellcheck-py
gh repo clone juicetheforce/local-ig && cd local-ig && git submodule update --init
```

## Removing it

Run `./uninstall.sh` from a release folder. It keeps models, images and ComfyUI settings/saved
workflows. Add `--purge-models`, `--purge-images` or `--purge-user` to delete those too.
