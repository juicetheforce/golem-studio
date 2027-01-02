# SETUP — install, upgrade, uninstall, rebuilding

Installing, upgrading and removing golem-studio, setting it up again after a reformat, and developing
it. Keep this in step with README.md and the guides in docs/. Using it is in the
[README](README.md); models in [docs/MODELS.md](docs/MODELS.md).

> **Status: v0.17.1 (InvokeAI 7), in active development.**

## Installing

Prerequisites: Linux with systemd, a 24 GB NVIDIA graphics card, and its driver, 580 or newer
(`nvidia-smi` shows the version). A computer without a desktop works
too: [docs/NO-DESKTOP.md](docs/NO-DESKTOP.md). Nothing else is needed; don't install dev tools, and don't use Invoke's own launcher
app. The **Golem Studio** app is the launcher and runs everything else too. It brings its own Qt; for
its text it uses Google Sans Flex and Google Sans Code if they're installed,
and Noto Sans otherwise.

1. **Download** the one file on the latest GitHub release, `golem-studio-install-<version>.sh`,
   from the repo's Releases page.
2. **Run it.** The release notes show the exact command next to the download:
   ```bash
   bash ~/Downloads/golem-studio-install-0.17.1.sh
   ```
   That's all there is to it: nothing to extract.
   - It verifies its own contents by checksum first, and refuses if the file is damaged.
   - It downloads uv from its public GitHub release (checksum verified) and Python 3.12
     through uv.
   - It installs InvokeAI with its Python packages from Invoke's own lock file (hashes
     verified; several GB the first time), all into `~/golem-studio`.
   - It installs the **Golem Studio** app into `~/golem-studio/admin` (PySide6 with its own Qt, hashes
     verified, and the Phosphor icon font) and adds it to the app launcher.
   - It's safe to run again if it's interrupted, and it cleans up its temporary files.
   - A newer installer run the same way upgrades an existing install in place, keeping config
     and data: see [Upgrading](#upgrading).
   - After this, the app's **Maintenance → Updates** gets newer versions; no more downloading by
     hand. See [Updating](#updating-and-rolling-back).
3. **Check it:** open **Golem Studio** from the app launcher and press **Start**. The studio page opens;
   get its models and make something by following [docs/STUDIO.md](docs/STUDIO.md). Then press **Stop**: the
   VRAM gauge drops back to what the desktop uses. **Maintenance → Verify** checks everything,
   including that the tray icon and the app's fonts are found.
4. **Its address on the network:** the app shows it at the bottom left. To keep it the same, reserve it
   for this computer in the router. InvokeAI listens on the network (port 8188) as soon as it starts,
   and the installer changes nothing in any firewall.
5. **Models for the engine (optional):** Illustrious and NoobAI checkpoints and LoRAs from Civitai.
   - Download them into `~/Downloads`, then add them in the app: the Overview offers them, or
     **Maintenance → Models → Add models**. It suggests each file's folder under
     `~/golem-studio-models/`, moves them there with their preview images, and registers them with
     InvokeAI in place. [docs/MODELS.md](docs/MODELS.md) has the details and the Civitai Type →
     folder table.
   - Putting a file into `~/golem-studio-models/<folder>/` by hand works too: the next start
     registers it.
   - V-pred checkpoints without the marker need Prediction Type set once in Invoke's Model
     Manager ([docs/MODELS.md](docs/MODELS.md#v-prediction-noobai-v-pred-checkpoints)).
   - In Invoke's Model Manager (**Scan Folder**, or **Add Model → URL or Local Path**), always
     give the full path, e.g. `/home/<user>/golem-studio-models/checkpoints`, and tick
     **In-place install**. Invoke doesn't expand `~`.
   - If `~/golem-studio-models` survived the reformat, or you restored it from backup, there's
     nothing to do.
   - The same goes for `~/golem-studio-user/`: InvokeAI's settings and database, with the gallery,
     boards and model list. Restore it together with `~/Pictures/golem-studio/` so the gallery matches
     the image files.
6. **Civitai downloads through Invoke (optional):** create an API key at civitai.com under
   **Account settings → API Keys**. Paste it into the commented `remote_api_tokens` lines in
   `~/golem-studio-user/invokeai/invokeai.yaml`, then stop and start InvokeAI in the app.
7. **Standard negative prompt:** recreate your Style Preset (a **Prompt Template** in Invoke's UI) if `~/golem-studio-user` wasn't restored
   ([docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md#save-your-standard-negative-as-a-style-preset)).
8. **Reference images (optional):** in Invoke, open **Models → Starter Models** and install
   **Standard Reference (IP Adapter ViT-H)**.

## What the installer does

Each GitHub release has exactly one file, **`golem-studio-install-<version>.sh`**: a small
self-extracting installer containing this repo's files. The same commands are in
the release notes, next to the download.

| To… | Do |
|---|---|
| **Install**, or **upgrade** by hand | In a terminal: `bash ~/Downloads/golem-studio-install-0.17.1.sh` |
| Install **without the desktop app**, or add the app later | The same command with `--no-app`, or with `--app`. Without either, it stays the way it was |
| **Update** Golem Studio and everything under it | **Maintenance → Updates** |
| Go back to the version before the last update | **Maintenance → Rollback** |
| **Uninstall** (keeps models, images, and Invoke's settings and database) | **Maintenance → Uninstall**, or `bash ~/Downloads/golem-studio-install-0.17.1.sh --uninstall` |
| Also delete models / images / settings | In the Uninstall dialog, untick what to delete and type the phrase it asks for |
| Check a downloaded installer isn't damaged | `bash ~/Downloads/golem-studio-install-0.17.1.sh --check` |

**Installing** sets up the InvokeAI version this release was tested with (7.0.2), and the Golem
Studio app. It downloads:
- uv, from its public GitHub release, checked against the checksum in `versions.env`.
- Python 3.12 for InvokeAI and 3.15 for the app, through uv, which checks its own built-in
  checksums.
- InvokeAI and its Python packages, several GB the first time. The versions come from **Invoke's
  own lock file** for that release (the same set Invoke's launcher installs, with torch 2.13.0 for
  CUDA 13.0), and every package is checked against its hash. As Invoke's lock expects, everything
  comes from PyPI except the CUDA builds of torch and torchvision, which come from PyTorch's own
  site. The InvokeAI package's hash is the one PyPI publishes.
- The app's packages: PySide6 (Qt for Python), about 80 MB, with its own Qt, so a system Qt update
  can't break the app. Hashes are checked against `lock/admin.txt`.
- The Phosphor icon font, from npm, checked against its checksum. The app's text uses Google Sans
  Flex and Google Sans Code if they're installed, and Noto Sans otherwise.

It's safe to re-run, and it removes its temporary files afterwards. It checks its own contents
against a SHA-256 checksum first, and refuses if the download is damaged. It needs NVIDIA driver
580 or newer, and two system libraries that every desktop has (libGL and GLib); it says so if they're missing.

## Upgrading

**Upgrading** means running a newer installer over an existing install. There's no uninstall
first. From 0.9.0 on, the app's Updates page downloads the installer and runs it for you; by hand
does the same.
- Everything that takes long or can fail comes first, while InvokeAI and the app keep running: the
  downloads, and if the installer's tested InvokeAI is newer than yours, building it next to the
  current one and testing it. If any of that fails, nothing has changed.
- Then InvokeAI is stopped if it's running, the files are switched, and it's started again.
- If the app is open, it's closed for the switch and opened again afterwards, the way it was.
  Closing it doesn't touch InvokeAI.
- It updates golem-studio's own files and never touches your config, models, images, workflows or
  settings.
- The installers of this version and the one before are kept in `~/golem-studio/installers`, for Rollback.
- It never downgrades a newer InvokeAI that an update installed.

## Updating and rolling back

**Updating** (Maintenance → Updates) brings everything to the newest set that was tested together:
Golem Studio itself, InvokeAI and its packages, and the tools under them. The app checks when it starts
and shows a badge; it never applies anything by itself. The NVIDIA driver, the system and your models
aren't part of it.
1. The page shows what's new since your version, whether InvokeAI changes, and whether the NVIDIA
   driver is new enough. Some distributions ship new drivers later than others; if the driver is too old, **Update**
   can't be pressed and the page says why.
2. **Update** downloads the installer from this repo's GitHub releases, compares it with the checksum
   GitHub lists, and runs it: see [Upgrading](#upgrading). It waits for running pictures before it stops
   InvokeAI (the Overview offers to cancel them instead). The app closes and opens again; closing it
   yourself doesn't interrupt the update.

**InvokeAI by itself:** if a newer InvokeAI is out than the one Golem Studio was tested with, the page says
so. **Look at it** shows what changes, and **Update InvokeAI** installs it anyway. Waiting for the next
Golem Studio is safer: its page depends on InvokeAI's insides.

**Rollback** (Maintenance → Rollback) goes back to the version before the last update: Golem Studio with the
InvokeAI it had, or InvokeAI alone if that was the last thing you updated.
- If InvokeAI didn't change, your pictures and projects stay exactly as they are.
- If it did, its database from the day of the update is put back, because an older InvokeAI may not read
  the newer one. Pictures made since then keep their files, but Golem Studio won't list them. The page
  says which of the two it is before you press.
- `stay-on` and `start-at-boot` came with 0.17.0. Going back to an older version turns them off, because it
  couldn't turn them off itself, and it puts the app back on a computer without a desktop.
- Only one step back is kept. Rolling back twice brings the newer version back.

## Uninstalling

In the app: **Maintenance → Uninstall**. It closes the app and removes `~/golem-studio`, the service
and the launcher. If Golem Studio turned on `stay-on` or `start-at-boot`, it turns them off. If the install is broken, run `bash ~/Downloads/golem-studio-install-<version>.sh
--uninstall` instead (or `golem-studio uninstall`, the same as `~/golem-studio/uninstall.sh`).

It keeps models, images, and InvokeAI's settings and database, unless you choose otherwise:
- untick **Keep my models** (or `--purge-models`) to also delete `~/golem-studio-models`;
- untick **Keep my images** (or `--purge-images`) to also delete `~/Pictures/golem-studio`;
- untick **Keep Invoke's settings** (or `--purge-user`) to also delete `~/golem-studio-user`.

Each one asks you to type a confirmation phrase.

**Deleting Invoke's settings** removes all of `~/golem-studio-user/`: InvokeAI's settings and database
(gallery, boards, model list, workflows). Your image files and model files are separate and stay unless
you delete those too.

## Developing

Using it from another computer needs only a browser. To *develop* this repo (user-local tools only, no sudo):
```bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # uv → ~/.local/bin
uv tool install shellcheck-py
gh repo clone juicetheforce/golem-studio && cd golem-studio && git submodule update --init
```

Day-to-day development:
```bash
tests/bats/bin/bats tests/                 # the engine's tests (stubs + a fake Invoke API; ~3 min)
scripts/test-app.sh                        # the app's tests, offscreen against a fake golem-studio; builds
                                           # a dev venv in .venv-admin from lock/admin.txt (git-ignored)
scripts/e2e-cpu.sh ~/.cache/golem-studio-e2e   # real install, models sync and import, update, rollback, the app
                                           # (kill -9, jobs, upgrade), uninstall; InvokeAI on CPU
                                           # torch (~20 min, ~8 GB, real disk)
node tests/check-graphs.mjs <address>      # the page's jobs against a running InvokeAI (needs node)
node tests/check-page.mjs <address> <dir>  # the page in a real browser (needs Playwright; cloud sessions have it)
node tests/check-views.mjs <address> <dir> # the same for Turnaround
node tests/check-body.mjs <address> <dir>  # the same for the 3D body
node tests/check-rig-page.mjs <address> <dir> # the same for its rig
node tests/check-rig.mjs                   # how well the skin bends, measured (no browser)
node tests/check-projects.mjs <address> <dir> # the same for projects and tasks
scripts/check-lock.sh                      # really install the CUDA packages in a temp folder,
                                           # hashes checked (~5 GB download, no graphics card needed)
scripts/audit.py                           # known vulnerabilities in every package we ship
scripts/lock.sh                            # after changing INVOKE_VERSION or TORCH_EXTRA in versions.env
scripts/lock.sh --admin                    # after changing app/requirements.in (PySide6)
scripts/three.sh                           # after changing THREE_VERSION in versions.env
scripts/phosphor-map.py <npm package dir>  # after adding an icon to the app (app/qml/GolemStudio/Ph.js)
scripts/release.sh [--prerelease]          # bump GOLEM_STUDIO_VERSION in versions.env first
```

To look at the app without installing it, run it against the fake golem-studio and a scenario
(running, generating, waiting, off, busy, starting, stopping, failed, driver-old, up-to-date,
no-notes, and downloads and downloads-off for Add models):
```bash
app/tests/fake_golem_studio.py --write /tmp/gs-scenarios
cd app && FAKE_GS_SCENARIO=/tmp/gs-scenarios/generating.json GOLEM_STUDIO_CLI=$PWD/tests/fake_golem_studio.py \
  GOLEM_STUDIO_ADMIN_FONTS=$PWD/../.venv-admin/fonts GOLEM_STUDIO_ADMIN_SETTINGS=/tmp/gs-scenarios/admin.ini \
  ../.venv-admin/bin/python -m golem_studio_admin
```

Give the end-to-end test a work dir on a real disk, not `/tmp`, which is RAM on many
distributions.

A newer InvokeAI arrives with the next Golem Studio release, tested with it. The Updates page also offers it
by itself, marked as not tested yet.

Changing the *tested* versions the installer sets up:
1. Check upstream: `gh release list -R invoke-ai/InvokeAI`, and the release's `pins.json` for its
   Python version.
2. Update `versions.env`:
   - `INVOKE_VERSION` and `PYTHON_VERSION`.
   - `TORCH_BACKEND` and `MIN_DRIVER_MAJOR`, if Invoke's lock moves to a different CUDA build.
     Check that build's minimum driver: some distributions ship new ones late. (The build itself follows
     the lock; these are for the installer's driver check and the release notes.)
   - `UV_SHA256` comes from the `.sha256` file on uv's release.
   - `ADMIN_PYTHON_VERSION`: the newest Python that PySide6 supports. PySide6 itself is in
     `app/requirements.in`.
3. Run `scripts/lock.sh`, which exports Invoke's own `uv.lock` for that release and adds the wheel
   hash from PyPI, and `scripts/lock.sh --admin` for the app.
4. Run `scripts/check-lock.sh` and `scripts/audit.py` (the release script runs them too). Read the
   audit's report: say which findings matter for how this tool is used.
5. Run the tests and `scripts/e2e-cpu.sh`, bump `GOLEM_STUDIO_VERSION`, then run
   `scripts/release.sh`. It packs this repo's files into `golem-studio-install-<version>.sh`
   (`scripts/build-installer.sh`) and publishes that one file, with the install, update and
   uninstall commands in the release notes.
6. Install it from the app's Updates page, or download the new installer and run it. Either way it
   upgrades in place.
