# local-ig progress (handoff)

Last updated 2026-09-28 (end of the admin-app session). The full design is in [PLAN.md](../PLAN.md); how to use it is in
[README.md](../README.md); rebuilding is in [SETUP.md](../SETUP.md). Working rules are in
[CLAUDE.md](../CLAUDE.md).

## Done

**v0.2.0, released 2026-09-28: InvokeAI replaced ComfyUI.**
- **Engine:** InvokeAI 6.14.2, Python 3.12, and torch 2.7.1+cu128 from Invoke's own `uv.lock`.
- **Service:** a systemd user service on port 8188 over the LAN, never started at boot.
  `local-ig start/stop/toggle/status/verify` all work, as do the desktop launcher and the Stream
  Deck toggle.
- **Models:** `local-ig models sync` registers the files in `~/local-ig-models` in place, setting
  v-pred where the file has the marker. It also runs in the background after every start.
- **Updates:** `local-ig update` uses each release's own lock, with a driver check in the
  preview. The database is backed up before each switch, and `rollback` restores it.
- **Installer:** one small self-extracting file, `local-ig-install-<v>.sh`. It installs, upgrades
  in place (0.1.x ComfyUI installs are migrated, with their data moved to
  `~/local-ig-user/comfyui-legacy/`), and uninstalls with `--uninstall`, keeping your data.
- **Tests:** 88 bats tests. `scripts/e2e-cpu.sh` covers the real 0.1.2 → 0.2 migration, in-place
  model registration, update, rollback and uninstall, on CPU torch.

## Proven on the rig (2026-09-28)

- Rig: Nobara 44, RTX 4090, driver 595.99.02.
- v0.2.0 passes on the rig, and from the laptop at http://10.10.51.45:8188.
- VRAM:
  - **1,773 MiB** before start;
  - **9,752 MiB** with a model loaded, of which Invoke's process used 7,676 MiB;
  - **1,766 MiB** after `local-ig stop`, with the process gone. Stop releases everything.
- Doc fixes from the rig, already applied:
  - Invoke's Scan Folder and Local Path need full paths, because they don't expand `~`.
  - The Negative Prompt box is hidden behind a button, and a Prompt Template can hold a standard
    negative.

## The admin app: Local IG (0.3.0, built on the laptop 2026-09-28)

Plan and decisions: [ADMIN-PLAN.md](ADMIN-PLAN.md); design: [design/admin/](../design/admin/MOCKUPS.md)
(the export's artboards 1a–1l and the derived states s1–s19).
- **Engine:** `status --json`, the queue and graceful stops (`--when-idle`, `--cancel-queue`),
  `--events`, detached jobs (`job run`), the update preview as JSON with Invoke's release notes,
  `releases`, `verify --json`, `logs --json`, `open`, `app`, and uninstall plans and confirmations.
  `toggle` is gone.
- **App:** PySide6 + QML in `~/local-ig/admin`, every screen of the design, the tray, single
  instance, the close and quit rules. It only runs `local-ig` commands.
- **Installer:** installs, upgrades (closing and reopening a running app) and removes it.
- **Tests:** 134 bats tests, 15 app tests offscreen, the end-to-end test with the app.

## Next

1. ✅ **The title bar**, approved and built: frameless, KWin moves, snaps and resizes it; KWin
   draws no shadow for it (checked), so it has a 1px outline.
2. **0.3.0 is published as a pre-release** (2026-09-28,
   https://github.com/juicetheforce/local-ig/releases/tag/v0.3.0). **Waiting on the owner** to run
   the rig checklist
   (ADMIN-PLAN.md §9): the tray, notifications, the Stream Deck launching the app, stopping during
   a real queue, "Start anyway" with a game.
3. **Model import** (turn 2 of the design): planned in [IMPORT-PLAN.md](IMPORT-PLAN.md) (a new
   `local-ig models import`; move by default, copy-and-verify across drives; Downloads offered on
   app open; duplicates by name and contents; sync straight after). Built after 0.3.0 passes on
   the rig; three questions in its §5.

## Later

- Ultrawide wallpapers (PLAN.md §12), reworked as an InvokeAI Canvas procedure.

## Where the next session picks up

- The owner runs the 0.3.0 rig checklist (ADMIN-PLAN.md §9) and pastes back the Verify report and
  anything that failed. Fix what the rig turns up; once it passes, make 0.3.0 a full release
  (`gh release edit v0.3.0 --prerelease=false`) and mark PLAN.md §10/§14 done.
- The owner answers IMPORT-PLAN.md §5 (three questions); then build model import as the next
  release, in the order of that plan.
- Dev on the laptop: `scripts/test-app.sh` builds `.venv-admin`; `app/tests/fake_local_ig.py
  --write <dir>` gives scenarios for looking at every screen (SETUP.md, "Laptop").

