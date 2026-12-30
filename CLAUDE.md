# CLAUDE.md — golem-studio

InvokeAI on the owner's gaming rig as an on/off systemd **user** service, run from a desktop app
(Golem Studio). It was called local-ig up to 0.5.0; don't use that name for anything new. Development happens on the laptop, and the rig installs only from a GitHub release
download: one self-extracting installer script. PLAN.md is the design; read it before changing
anything.

## Hard rules

- **No sudo without asking first.** That covers anything needing root: dnf, writes outside
  `$HOME`. Scripts never call sudo.
- **Nothing starts at boot or login.** The unit file has no `[Install]` section. Never run
  `systemctl --user enable`, never enable lingering, never add autostart entries.
- **Nothing system-wide at all.** Everything lives under `$HOME`: `~/golem-studio`,
  `~/golem-studio-models`, `~/golem-studio-user`, `~/Pictures/golem-studio`, `~/.config/systemd/user`,
  `~/.local/share/applications`, `~/.local/bin`.
- **Never add, change or propose firewall rules on any of the owner's machines** unless the
  owner explicitly asks. The owner runs many servers on the home network, and restricting ports
  risks breaking access between machines. InvokeAI listens on `0.0.0.0` from the start.
- **The owner's docs are written for the owner, including rebuilding after a reformat:**
  README.md (a short front page, about 100 lines), SETUP.md (install, upgrade, update,
  uninstall, reformat recovery, laptop development) and the guides in docs/: STUDIO.md (the studio page:
  changing a part, new pictures), FIRST-IMAGE.md
  (using Invoke), MODELS.md (Civitai types, base models, v-pred, adding models),
  TROUBLESHOOTING.md and COMMANDS.md (the command reference, an internal appendix). Update every
  one that's affected, together and in the same commit, whenever behaviour, paths, versions or
  steps change. Detail goes into the guides, not the README. The installer ships README, SETUP and
  the five guides to `~/golem-studio`.
- **No containers, no distrobox, no SwarmUI, no ComfyUI, no node graphs shown to the owner, no Invoke launcher app.**
  Plain InvokeAI in a uv-managed venv; the systemd service is the launcher.
- **Upgrades are in place.** A newer installer stops the service if it's running, upgrades, and
  starts it again. It never needs an uninstall, including for the future admin app, and it never
  downgrades an InvokeAI that `golem-studio update --invoke` installed.
- **Never delete models, generated images or user data** (`~/golem-studio-user`: Invoke's settings and
  database) in install, update or uninstall. They go only on an explicit
  `--purge-*` flag with a typed confirmation.
- **Invoke's own models folder is `~/golem-studio-models/invoke/`, never `~/golem-studio-models`
  itself.** Invoke deletes model files that are inside its models folder when a model is deleted
  in its UI. The owner's files are registered in place (`inplace=true`) and must stay outside
  that folder, so Invoke can only unregister them.

## Rig constraints

Nobara 44, RTX 4090 24 GB, NVIDIA driver 620.85.02. Nobara lags upstream drivers on purpose, so
never assume a new CUDA build is supported: check its minimum driver. It's a gaming machine and
is shut down nightly. It has no dev tools, no git clones and no GitHub token. Scripts may rely
only on bash, coreutils, curl, tar, gzip, systemd, notify-send, xdg-open and nvidia-smi. Anything
needing JSON or HTTP beyond curl runs with the current release's own Python (e.g.
`lib/models_sync.py`), never the system Python.
- **The rig fetches one thing from this repo: its newest release's installer**, through
  `golem-studio update`, checked against the checksum GitHub lists. Everything else it needs from the
  repo is inside that installer. The repo is public (the owner's choice, 2026-12-29), so the rig has no key.
- Public downloads are fine: uv from its GitHub release, Python via uv, Invoke's lock files from
  raw.githubusercontent.com, and wheels from PyPI and download.pytorch.org.
- Verify checksums wherever the source publishes them.
- The installer stays small: this repo's files only.

## Laptop constraints

Fedora 44 KDE, and it's the owner's work machine. The only permitted dev tools are user-local
ones: uv in `~/.local/bin`, shellcheck via `uv tool install shellcheck-py`, and bats as a repo
submodule. No dnf, no global installs. Test units created during development must be removed
afterwards.

## Versions

Single source of truth: `versions.env`. **Every release uses the newest stable version of everything
we choose** (the owner's rule, because of vulnerabilities in old packages); packages inside Invoke
stay at its own lock. If something can't be the newest, tell the owner which and why. Before a
release, read `scripts/audit.py`'s report and tell the owner about the findings that matter for how
this tool is used. Don't pick versions from memory. Check upstream first:
- InvokeAI releases: `gh release list -R invoke-ai/InvokeAI`
- Python: the release's `pins.json`.
- PyTorch build: Invoke's Linux install docs and its launcher, currently the `cuda` extra
  (torch 2.13.0+cu130) of Invoke's own `uv.lock`. Never resolve Invoke's packages fresh.
- uv, Python, PySide6 (`app/requirements.in`), Phosphor and the bats submodule: their newest releases.
- Regenerate `lock/` with `scripts/lock.sh` (and `--admin`) after any pin change, then run
  `scripts/check-lock.sh`: it installs the rig's real CUDA packages with their hashes, which the CPU
  tests can't show.

## Working safely

- **Edit files with the file-editing tools** (Edit, Write), never by writing file content
  through shell heredocs, `echo` or `printf` redirections, or scripts piped into an interpreter.
  A quoting error once turned part of such an edit into shell commands aimed at `/`; permissions
  stopped it, but inside `$HOME` it would have run.
- **Never edit a script while it's running.** Bash reads a script as it goes, so an edit mid-run
  makes it execute shifted text. Wait for the run to end, or work on a copy.

## Conventions

- Bash with `set -euo pipefail`. Everything must pass shellcheck. Shared code goes in `lib/common.sh`.
- Install and update are idempotent. Config files are written only if absent.
- **The app is the one interface** (docs/ADMIN-PLAN.md): starting, stopping, updating, verifying,
  syncing and adding models, uninstalling. The `golem-studio` commands are the engine it drives,
  documented as an internal and troubleshooting reference in docs/COMMANDS.md. The Stream Deck launches the app like any
  desktop app; nothing golem-studio-specific goes into Deckhand. There is no toggle command or toggle
  launcher.
- Plain `golem-studio status` still prints exactly `on`/`off` and exits 0/1.
- Test with bats plus stubs (`tests/stubs/`) for nvidia-smi, systemctl, systemd-run, journalctl,
  busctl, notify-send and curl, plus `tests/fake-invoke-api.py` for Invoke's model and queue API,
  against a temporary `$HOME`. The app has its own tests (`scripts/test-app.sh`: stdlib unittest,
  Qt offscreen, `app/tests/fake_golem_studio.py` in place of the CLI).
- **Mockups are a guide, not a spec** (design/admin/). Get as close as is practical: layout,
  hierarchy, spacing, colours and overall feel matter most. Every value in them is a placeholder
  (GPU, VRAM, versions, ports, file names, numbers, log lines): always show real values from the
  system. Where Qt Quick can't reproduce something exactly, use the nearest good equivalent and
  note it briefly instead of spending effort on exact duplication. Function comes first.
- The admin app (docs/ADMIN-PLAN.md) must only call `golem-studio` commands; any logic it needs goes
  into the CLI first. It never stops the service as a side effect of quitting or crashing, and
  every stop it causes is graceful (`golem-studio stop`, queue-aware). It's single-instance, and the
  tray exists only while it's open.
- Anything that can only be verified on the rig goes into `golem-studio verify`, so the owner can
  run it and paste the output back.
- **CHANGES.md gets a section per version**, in plain words for the owner: the app's Updates page shows
  every section newer than what's installed.
- **Keep `.project.toml` current** (the owner's rule): in every pull request, `next` and `notes` say what is on the rig,
  what is built, and what comes next.
- Releases: cut them only with `scripts/release.sh`. Tags are `vMAJOR.MINOR.PATCH`.
  - **Every release publishes exactly one asset**, the self-extracting
    `golem-studio-install-<version>.sh`.
  - **Its release notes show the install, update and uninstall commands** next to the download:
    `bash ~/Downloads/golem-studio-install-<version>.sh`, `golem-studio update`, `golem-studio uninstall`.
  - Run `scripts/e2e-cpu.sh` before releasing.
