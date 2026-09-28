# SETUP — rebuilding from scratch

For future me, after a reformat of the rig or the laptop. Keep this in step with README.md.

> **Status: planned, not yet built.** These steps are the intended procedure (see PLAN.md). They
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
4. **Firewall (needs sudo):** run `./firewall.sh`. It *prints* the exact commands for this rig's
   firewall zone and doesn't run them. Read them, then run them yourself. They allow port 8188
   only from 10.10.50.0/23 and drop it from everywhere else.
5. **Open it to the LAN:** in `~/local-ig/config/local-ig.conf`, set `LISTEN_ADDR=0.0.0.0`. Do
   this only after step 4.
6. **Record the rig's IP** here: `ip -4 addr` → `__________`. Consider a DHCP reservation on
   the router.
7. **Models:** put them in `~/local-ig-models/<type>/`. If that folder survived the reformat, or
   you restored it from backup, there's nothing to do.
8. **Stream Deck (StreamController Flatpak):** add a "Run command" action with the command
   `flatpak-spawn --host ~/.local/bin/local-ig toggle`. For the state display, use
   `local-ig status` (exit 0 = on).

## Laptop (Fedora)

Nothing is needed just to *use* it: a browser pointed at `http://<rig-ip>:8188`.

To *develop* this repo (user-local tools only, no sudo):
```bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # uv → ~/.local/bin
uv tool install shellcheck-py
gh repo clone juicetheforce/local-ig && cd local-ig && git submodule update --init
```

## Removing it

Run `./uninstall.sh` from a release folder. It keeps models and images, and prints the firewall
removal commands for you to run with sudo. Add `--purge-models` or `--purge-images` to delete
those too.
