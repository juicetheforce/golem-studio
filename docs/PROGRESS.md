# local-ig progress (handoff)

Last updated 2026-09-28. The full design is in [PLAN.md](../PLAN.md); how to use it is in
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

## Next: the admin app (PLAN.md §16)

A PySide6 desktop app with a tray icon, for managing local-ig without a terminal. It runs the
`local-ig` commands and never duplicates their logic.

- **Plan approved 2026-09-28: [ADMIN-PLAN.md](ADMIN-PLAN.md)** (decisions in its §11), with the
  design in [design/admin/](../design/admin/MOCKUPS.md) (artboards 1a–1l, derived states s1–s19).
  Building in the order of its §10. The title bar (§3) waits for the owner's OK on what carries over
  from Deckhand and Fleuron (Electron).
- It needs `--json` and non-interactive modes added to the CLI first, with tests. That includes
  the update preview with its driver check, `uninstall --plan`, and typed purge confirmations
  passed from the app's dialog.
- Open questions are listed in §16:
  - tray at login vs the "nothing starts at login" rule;
  - uninstalling from inside the app;
  - notifications;
  - UI testing.

## Later

- Ultrawide wallpapers (PLAN.md §12), reworked as an InvokeAI Canvas procedure.
