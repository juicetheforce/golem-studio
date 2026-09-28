# SETUP — rebuilding from scratch

For future me, after a reformat of the rig or the laptop. Keep this in step with README.md.

> **Status: v0.3.0 in progress (the Local IG app).** v0.2.0 (InvokeAI) was proven on the rig and
> from the laptop on 2026-09-28.

## Rig (Nobara)

Prerequisites: the NVIDIA driver is installed and `nvidia-smi` works. Driver 570 or newer is
required, and the rig has 595.99; Nobara's packaged driver lags upstream a little on purpose, for
stability. Nothing else is needed; don't install dev tools, and don't use Invoke's own launcher
app. The **Local IG** app is the launcher and runs everything else too. It brings its own Qt; for
its text it uses Google Sans Flex and Google Sans Code if they're installed (they are on the rig),
and Noto Sans otherwise.

1. **Download** the one file on the latest GitHub release, `local-ig-install-<version>.sh`,
   from the repo's Releases page. The repo is private, so be logged in to GitHub in the browser.
2. **Run it.** The release notes show the exact command next to the download:
   ```bash
   bash ~/Downloads/local-ig-install-0.3.0.sh
   ```
   That's all there is to it: nothing to extract.
   - It verifies its own contents by checksum first, and refuses if the file is damaged.
   - It downloads uv from its public GitHub release (checksum verified) and Python 3.12
     through uv.
   - It installs InvokeAI with its Python packages from Invoke's own lock file (hashes
     verified; several GB the first time), all into `~/local-ig`.
   - It installs the **Local IG** app into `~/local-ig/admin` (PySide6 with its own Qt, hashes
     verified, and the Phosphor icon font) and adds it to the app launcher.
   - It's safe to run again if it's interrupted, and it cleans up its temporary files.
   - A newer installer run the same way upgrades an existing install in place, keeping config
     and data. That includes a 0.1.x ComfyUI install: see README.md, "Upgrading from 0.1.x".
   - Later, the app's **Maintenance → Updates** moves to newer InvokeAI releases without a new
     installer. See README.md, "Install, update, uninstall".
3. **Check it:** open **Local IG** from the app launcher, press **Start**, then **Open Invoke**,
   and make a first image by following README.md's "Your first image". Then press **Stop**: the
   VRAM gauge drops back to what the desktop uses. **Maintenance → Verify** checks everything,
   including that the tray icon and the app's fonts are found.
4. **Rig address:** the router has a DHCP reservation giving the rig **10.10.51.45**. If you
   replace the router or the rig's network card, recreate it. InvokeAI listens on the network
   (port 8188) as soon as it starts, and no firewall changes are needed or made.
5. **Models:** Illustrious and NoobAI checkpoints and LoRAs from Civitai.
   - Put them in `~/local-ig-models/<folder>/`, choosing the folder by the page's **Type** field.
     README.md, "Models from Civitai", has the table, and `local-ig inspect <file>` tells you too.
   - The next start registers them with InvokeAI in place; nothing is copied.
   - V-pred checkpoints without the marker need Prediction Type set once in Invoke's Model
     Manager (README.md, "V-prediction").
   - In Invoke's Model Manager (**Scan Folder**, or **Add Model → URL or Local Path**), always
     give the full path, e.g. `/home/<user>/local-ig-models/checkpoints`, and tick
     **In-place install**. Invoke doesn't expand `~`.
   - If `~/local-ig-models` survived the reformat, or you restored it from backup, there's
     nothing to do.
   - The same goes for `~/local-ig-user/`: InvokeAI's settings and database, with the gallery,
     boards and model list. Restore it together with `~/Pictures/local-ig/` so the gallery matches
     the image files.
6. **Civitai downloads through Invoke (optional):** create an API key at civitai.com under
   **Account settings → API Keys**. Paste it into the commented `remote_api_tokens` lines in
   `~/local-ig-user/invokeai/invokeai.yaml`, then stop and start InvokeAI in the app.
7. **Standard negative prompt:** recreate your Style Preset (a **Prompt Template** in Invoke's UI) if `~/local-ig-user` wasn't restored
   (README.md, "Save your standard negative as a Style Preset").
8. **Reference images (optional):** in Invoke, open **Models → Starter Models** and install
   **Standard Reference (IP Adapter ViT-H)**.
9. **Stream Deck (Deckhand):** add an "Open app" key for **Local IG**, as for any other app.
   Nothing local-ig-specific goes into Deckhand. Pressing it while the app is open brings the
   open window forward instead of starting a second copy.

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
tests/bats/bin/bats tests/                 # the engine's tests (stubs + a fake Invoke API; ~3 min)
scripts/test-app.sh                        # the app's tests, offscreen against a fake local-ig; builds
                                           # a dev venv in .venv-admin from lock/admin.txt (git-ignored)
scripts/e2e-cpu.sh ~/.cache/local-ig-e2e   # real 0.1.2→0.3 migration, models sync, update, rollback, the
                                           # app (kill -9, jobs, upgrade), uninstall; InvokeAI on CPU
                                           # torch (~20 min, ~8 GB, real disk)
scripts/lock.sh                            # after changing INVOKE_VERSION or TORCH_EXTRA in versions.env
scripts/lock.sh --admin                    # after changing app/requirements.in (PySide6)
scripts/phosphor-map.py <npm package dir>  # after adding an icon to the app (app/qml/LocalIg/Ph.js)
scripts/release.sh [--prerelease]          # bump LOCAL_IG_VERSION in versions.env first
```

To look at the app on the laptop without a rig, run it against the fake local-ig and a scenario
(running, generating, waiting, off, busy, starting, stopping, failed, driver-old, up-to-date,
no-notes):
```bash
app/tests/fake_local_ig.py --write /tmp/lig-scenarios
cd app && FAKE_LIG_SCENARIO=/tmp/lig-scenarios/generating.json LOCAL_IG_CLI=$PWD/tests/fake_local_ig.py \
  LOCAL_IG_ADMIN_FONTS=$PWD/../.venv-admin/fonts LOCAL_IG_ADMIN_SETTINGS=/tmp/lig-scenarios/admin.ini \
  ../.venv-admin/bin/python -m local_ig_admin
```

The end-to-end test builds the old v0.1.2 installer from its git tag, so keep that tag. Use a
work dir on a real disk, not `/tmp`, which is RAM on Fedora.

Moving to a newer InvokeAI needs no release: on the rig, use the app's **Maintenance → Updates**.

Changing the *tested* versions the installer sets up:
1. Check upstream: `gh release list -R invoke-ai/InvokeAI`, and the release's `pins.json` for its
   Python version.
2. Update `versions.env`:
   - `INVOKE_VERSION` and `PYTHON_VERSION`.
   - `TORCH_BACKEND` and `MIN_DRIVER_MAJOR`, if Invoke's lock moves to a different CUDA build.
     Check that build's minimum driver against the rig's; Nobara lags.
   - `UV_SHA256` comes from the `.sha256` file on uv's release.
3. Run `scripts/lock.sh`. It exports Invoke's own `uv.lock` for that release and adds the wheel
   hash from PyPI.
4. Run the tests and `scripts/e2e-cpu.sh`, bump `LOCAL_IG_VERSION`, then run
   `scripts/release.sh`. It packs this repo's files into `local-ig-install-<version>.sh`
   (`scripts/build-installer.sh`) and publishes that one file, with the install, update and
   uninstall commands in the release notes.
5. On the rig, download the new installer and run it with the command from the release notes.
   It upgrades in place.

## Removing it

In the app: **Maintenance → Uninstall**. It closes the app and removes `~/local-ig`, the service
and the launcher. If the install is broken, run `bash ~/Downloads/local-ig-install-<version>.sh
--uninstall` instead (or `local-ig uninstall`, the same as `~/local-ig/uninstall.sh`).

It keeps models, images, InvokeAI's settings and database, and the old ComfyUI data in
`~/local-ig-user/comfyui-legacy/`, unless you choose otherwise:
- untick **Keep my models** (or `--purge-models`) to also delete `~/local-ig-models`;
- untick **Keep my images** (or `--purge-images`) to also delete `~/Pictures/local-ig`;
- untick **Keep Invoke's settings** (or `--purge-user`) to also delete `~/local-ig-user`,
  **including `comfyui-legacy/`**.

Each one asks you to type a confirmation phrase.
