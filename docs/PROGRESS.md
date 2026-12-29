# local-ig progress (handoff)

Last updated 2026-12-29 (0.5.0 built, not yet checked on the rig). The full design is in [PLAN.md](../PLAN.md); how
to use it is in [README.md](../README.md) and its guides in this folder (FIRST-IMAGE, MODELS,
TROUBLESHOOTING, COMMANDS); installing and rebuilding are in [SETUP.md](../SETUP.md). Working rules
are in [CLAUDE.md](../CLAUDE.md).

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
2. ✅ **0.3.0 passed the rig checklist** (ADMIN-PLAN.md §9) on 2026-09-28 with nothing broken, and
   is a full release (https://github.com/juicetheforce/local-ig/releases/tag/v0.3.0). Verify on
   the rig: service static and active, torch 2.7.1+cu128 on the RTX 4090 (driver 595.99.02), the
   app loading with Google Sans Flex/Code and Phosphor, the tray host present, the LAN address
   answering, 5 models registered.
3. ✅ **Model import** (turn 2 of the design), built on the laptop 2026-09-28 with the owner's
   answers to [IMPORT-PLAN.md](IMPORT-PLAN.md) §5: Not these, no pickle formats (listed as
   skipped), previews and metadata move with their model. `models scan/import/dismiss`, the Add
   models dialog, the Overview's Downloads line, the Models page as 2a. Deviations and its rig
   checks: IMPORT-PLAN.md §6. In **0.4.0**.
4. ✅ **Docs restructured:** README is a ~100-line front page; the detail moved, nothing dropped,
   into docs/FIRST-IMAGE.md, docs/MODELS.md, docs/TROUBLESHOOTING.md, docs/COMMANDS.md (internal
   appendix) and SETUP.md (install, upgrade, update, uninstall). The installer ships the four
   guides to `~/local-ig/docs`. CLAUDE.md's docs rule covers them all. In 0.4.0.
5. ✅ **App icon:** the owner chose variant A of three (the design's sparkle in the accent on
   Nocturne's dark tile, with an accent outline so it holds on dark panels): `desktop/local-ig.svg`
   for the launcher and the window. The tray draws the same path, filled: accent gradient on,
   grey off. In 0.4.0.
6. ✅ **0.4.0 passed its rig checks** (IMPORT-PLAN.md §6) on 2026-09-28 and is a full release
   (https://github.com/juicetheforce/local-ig/releases/tag/v0.4.0). The launcher showed the new
   icon only after a restart (Plasma's cache). Whether Invoke shows a moved preview was answered
   from Invoke 6.14.2's code: for LoRAs only, from `<name>.png/.jpg/.jpeg/.webp` (not
   `.preview.png`), with `<name>.json` giving the description and trigger phrases; MODELS.md says
   so.

## Later

- Ultrawide wallpapers (PLAN.md §12), reworked as an InvokeAI Canvas procedure.

## Where the next session picks up

- **0.5.0 (InvokeAI 7)**, built 2026-12-29, waits for its rig check: install it, start, stop (VRAM
  freed), Maintenance → Verify, and the Models page.
  - Why: 0.4.0's update fetched PyTorch for CUDA 12.8 whatever Invoke's lock said, and InvokeAI 7
    needs CUDA 13.0. The build now follows the lock.
  - InvokeAI 7 turns accounts on by default; the unit keeps them off.
  - InvokeAI 6.14 can't be installed fresh any more (mediapipe 0.10.14 left PyPI), so don't
    uninstall on the rig before 0.5.0 has passed.
  - The owner had the rig's old models and images deleted on 2026-12-29 to start clean.
- **After that:** the Golem Studio page with three buttons (New concept, Show her back, Make her
  walk), agreed 2026-12-29.
- Open idea for the owner: on import, name a LoRA's `<name>.preview.png`
  `<name>.png` when that name is free, so Invoke picks it up as the thumbnail. Next phase in the
  plan: ultrawide wallpapers (PLAN.md §12).
- Dev on the laptop: `scripts/test-app.sh` builds `.venv-admin`; `app/tests/fake_local_ig.py
  --write <dir>` gives scenarios for looking at every screen (SETUP.md, "Laptop").

