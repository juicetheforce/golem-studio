# SETUP — install, upgrade, uninstall, rebuilding

For future me, after a reformat of the rig or the laptop, and for installing, upgrading and
removing local-ig. Keep this in step with README.md and the guides in docs/. Using it is in the
[README](README.md); models in [docs/MODELS.md](docs/MODELS.md).

> **Status: v0.5.0 (InvokeAI 7), not yet checked on the rig.** v0.4.0 passed on the rig on
> 2026-09-28.

## Rig (Nobara)

Prerequisites: the NVIDIA driver is installed and `nvidia-smi` works. Driver 580 or newer is
required, and the rig has 620.85.02; Nobara's packaged driver lags upstream a little on purpose, for
stability. Nothing else is needed; don't install dev tools, and don't use Invoke's own launcher
app. The **Local IG** app is the launcher and runs everything else too. It brings its own Qt; for
its text it uses Google Sans Flex and Google Sans Code if they're installed (they are on the rig),
and Noto Sans otherwise.

1. **Download** the one file on the latest GitHub release, `local-ig-install-<version>.sh`,
   from the repo's Releases page. The repo is private, so be logged in to GitHub in the browser.
2. **Run it.** The release notes show the exact command next to the download:
   ```bash
   bash ~/Downloads/local-ig-install-0.5.0.sh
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
     and data. That includes a 0.1.x ComfyUI install: see [Upgrading](#upgrading).
   - Later, the app's **Maintenance → Updates** moves to newer InvokeAI releases without a new
     installer. See [Updating InvokeAI](#updating-invokeai-and-rolling-back).
3. **Check it:** open **Local IG** from the app launcher, press **Start**, then **Open Invoke**,
   and make a first image by following [docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md). Then press **Stop**: the
   VRAM gauge drops back to what the desktop uses. **Maintenance → Verify** checks everything,
   including that the tray icon and the app's fonts are found.
4. **Rig address:** the router has a DHCP reservation giving the rig **10.10.51.45**. If you
   replace the router or the rig's network card, recreate it. InvokeAI listens on the network
   (port 8188) as soon as it starts, and no firewall changes are needed or made.
5. **Models:** Illustrious and NoobAI checkpoints and LoRAs from Civitai.
   - Download them into `~/Downloads`, then add them in the app: the Overview offers them, or
     **Maintenance → Models → Add models**. It suggests each file's folder under
     `~/local-ig-models/`, moves them there with their preview images, and registers them with
     InvokeAI in place. [docs/MODELS.md](docs/MODELS.md) has the details and the Civitai Type →
     folder table.
   - Putting a file into `~/local-ig-models/<folder>/` by hand works too: the next start
     registers it.
   - V-pred checkpoints without the marker need Prediction Type set once in Invoke's Model
     Manager ([docs/MODELS.md](docs/MODELS.md#v-prediction-noobai-v-pred-checkpoints)).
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
   ([docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md#save-your-standard-negative-as-a-style-preset)).
8. **Reference images (optional):** in Invoke, open **Models → Starter Models** and install
   **Standard Reference (IP Adapter ViT-H)**.
9. **Stream Deck (Deckhand):** add an "Open app" key for **Local IG**, as for any other app.
   Nothing local-ig-specific goes into Deckhand. Pressing it while the app is open brings the
   open window forward instead of starting a second copy.

## What the installer does

Each GitHub release has exactly one file, **`local-ig-install-<version>.sh`**: a small
self-extracting installer containing this repo's files. Download it from the release page in the
browser on the rig (the repo is private, so be logged in to GitHub). The same commands are in
the release notes, next to the download.

| To… | Do |
|---|---|
| **Install**, or **upgrade** an existing install (including 0.2 and 0.1.x) | In a terminal: `bash ~/Downloads/local-ig-install-0.5.0.sh` |
| **Update InvokeAI** to its newest release (no new installer needed) | **Maintenance → Updates** |
| Undo the last InvokeAI update or upgrade | **Maintenance → Rollback** |
| **Uninstall** (keeps models, images, Invoke's settings and database, and the old ComfyUI data) | **Maintenance → Uninstall**, or `bash ~/Downloads/local-ig-install-0.5.0.sh --uninstall` |
| Also delete models / images / settings | In the Uninstall dialog, untick what to delete and type the phrase it asks for |
| Check a downloaded installer isn't damaged | `bash ~/Downloads/local-ig-install-0.5.0.sh --check` |

**Installing** sets up the InvokeAI version this release was tested with (7.0.1), and the Local
IG app. It downloads:
- uv, from its public GitHub release, checked against the checksum in `versions.env`.
- Python 3.12, through uv, which checks its own built-in checksums.
- InvokeAI and its Python packages, several GB the first time. The versions come from **Invoke's
  own lock file** for that release (the same set Invoke's launcher installs, with torch 2.13.0 for
  CUDA 13.0), and every package is checked against its hash. The InvokeAI package's hash is the
  one PyPI publishes.
- The app's packages: PySide6 (Qt for Python), about 80 MB, with its own Qt, so a Nobara Qt update
  can't break the app. Hashes are checked against `lock/admin.txt`.
- The Phosphor icon font, from npm, checked against its checksum. The app's text uses Google Sans
  Flex and Google Sans Code if they're installed, and Noto Sans otherwise.

It's safe to re-run, and it removes its temporary files afterwards. It checks its own contents
against a SHA-256 checksum first, and refuses if the download is damaged. It needs NVIDIA driver
580 or newer; the rig has 620.85.02.

## Upgrading

**Upgrading** means running a newer installer over an existing install. There's no uninstall
first.
- If InvokeAI is running, the upgrade stops it first and starts it again at the end.
- If the app is open, it's closed for the upgrade and opened again afterwards, the way it was.
  Closing it doesn't touch InvokeAI.
- It updates local-ig's own files and never touches your config, models, images, workflows or
  settings.
- If the installer's tested InvokeAI is newer than yours, it's built next to the current one,
  smoke-tested and switched to. The previous one is kept for Rollback.
- It never downgrades a newer InvokeAI that an update installed.
- **From 0.4 or older (InvokeAI 6.14):** use this installer, not **Maintenance → Updates**. The old
  version's own update always looks for PyTorch built for CUDA 12.8, and InvokeAI 7 needs CUDA 13.0,
  so it fails and stays on 6.14.
  - InvokeAI 7 upgrades its database at its first start, and 6.14 can't read it afterwards.
    **Rollback** restores the copy made before the switch.
  - **Don't uninstall 0.4 first.** InvokeAI 6.14 can't be installed again: PyPI no longer has a
    package it needs (mediapipe 0.10.14). The copy kept for Rollback is the only one.
- **From 0.2:** the old "local-ig" launcher (which toggled InvokeAI on and off) is replaced by the
  **Local IG** app. Point the Stream Deck key at the app instead (step 9 under Rig, above).

**Upgrading from 0.1.x (ComfyUI)** happens the same way, in place:
1. It installs and tests InvokeAI, and switches only if that passes.
2. It removes the ComfyUI engine: its releases, Python 3.13, and its model-paths, input and temp
   files.
3. It moves ComfyUI's settings, workflows and database to `~/local-ig-user/comfyui-legacy/`,
   where they're kept.
4. Your models and ComfyUI images stay where they are. The old images aren't in Invoke's gallery;
   drag them in if you want them there.
5. The next start registers your models with Invoke.

There's no rollback to ComfyUI.

## Updating InvokeAI and rolling back

**Updating InvokeAI** (Maintenance → Updates) moves to its newest release between installers. The
app checks for one each time it starts and shows a badge; it never applies anything by itself.
1. The Updates page shows what would change:
   - the InvokeAI version, release date and link, and the highlights of Invoke's release notes;
   - a **driver check**: whether the rig's NVIDIA driver can run the new PyTorch CUDA build.
     Nobara's drivers lag a little behind, and if the driver is too old, or local-ig doesn't know
     what the new build needs, **Update now** is disabled and the page says why;
   - the Python version;
   - the packages that change, key ones first. The versions come from that release's **own lock
     file** from Invoke, the set Invoke tested and its launcher installs, and the InvokeAI
     package's hash from PyPI.
2. **Update now** builds the new version next to the running one and smoke-tests it on a spare
   port, while InvokeAI keeps running. Only if the test passes does it switch: it waits for
   Invoke's queue to finish (the Overview offers to cancel it instead), stops InvokeAI, switches,
   and starts it again. Closing the app doesn't interrupt it.
3. Invoke upgrades its database the first time a new version starts, so local-ig backs the
   database up first. The previous version stays installed: **Rollback** switches back and
   restores that backup. Images made after the update keep their files, but the restored gallery
   won't list them.

## Uninstalling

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

**Deleting Invoke's settings** removes all of `~/local-ig-user/`: InvokeAI's settings and database
(gallery, boards, model list, workflows) **and the old ComfyUI data in
`~/local-ig-user/comfyui-legacy/`**. Your image files and model files are separate and stay unless
you delete those too.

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
scripts/e2e-cpu.sh ~/.cache/local-ig-e2e   # real 0.1.2→0.3 migration, models sync and import, update, rollback, the
                                           # app (kill -9, jobs, upgrade), uninstall; InvokeAI on CPU
                                           # torch (~20 min, ~8 GB, real disk)
scripts/lock.sh                            # after changing INVOKE_VERSION or TORCH_EXTRA in versions.env
scripts/lock.sh --admin                    # after changing app/requirements.in (PySide6)
scripts/phosphor-map.py <npm package dir>  # after adding an icon to the app (app/qml/LocalIg/Ph.js)
scripts/release.sh [--prerelease]          # bump LOCAL_IG_VERSION in versions.env first
```

To look at the app on the laptop without a rig, run it against the fake local-ig and a scenario
(running, generating, waiting, off, busy, starting, stopping, failed, driver-old, up-to-date,
no-notes, and downloads and downloads-off for Add models):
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
     Check that build's minimum driver against the rig's; Nobara lags. (The build itself follows
     the lock; these are for the installer's driver check and the release notes.)
   - `UV_SHA256` comes from the `.sha256` file on uv's release.
3. Run `scripts/lock.sh`. It exports Invoke's own `uv.lock` for that release and adds the wheel
   hash from PyPI.
4. Run the tests and `scripts/e2e-cpu.sh`, bump `LOCAL_IG_VERSION`, then run
   `scripts/release.sh`. It packs this repo's files into `local-ig-install-<version>.sh`
   (`scripts/build-installer.sh`) and publishes that one file, with the install, update and
   uninstall commands in the release notes.
5. On the rig, download the new installer and run it with the command from the release notes.
   It upgrades in place.
