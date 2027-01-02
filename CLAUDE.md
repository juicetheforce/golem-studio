# CLAUDE.md — golem-studio

InvokeAI as an on/off systemd **user** service, run from a desktop app (Golem Studio). **The host** is
the computer that runs it; **the user** is whoever uses it; **the maintainer** is the person this project
is built with. It was called local-ig up to 0.5.0; don't use that name for anything new. Development
never happens on the host, which installs only from a GitHub release download: one self-extracting
installer script. PLAN.md is the design; read it before changing
anything.

## Hard rules

- **This repo is public, so everything in it stays general** (the maintainer's rule): docs, comments, tests,
  labels, mockups, commit messages and release notes. No names of people, no one's own computers, network
  addresses, other projects, household or habits. Say "the computer" or "another computer" in the
  guides and the app, and "the host" in internal docs and code. Example addresses are `<address>`, or
  `192.0.2.10` in test data.
- **No sudo without asking first.** That covers anything needing root: dnf, writes outside
  `$HOME`. Scripts never call sudo.
- **Nothing starts at boot or login, unless the user turns it on.** `golem-studio config start-at-boot yes` and `stay-on yes` are
  the only ways: off by default, undone by `no` and by uninstalling. The service's unit file has no `[Install]` section; only
  `golem-studio-boot.service` is ever enabled, and only by that setting. Never enable lingering or a unit anywhere else, and never add
  autostart entries.
- **Nothing system-wide at all.** Everything lives under `$HOME`: `~/golem-studio`,
  `~/golem-studio-models`, `~/golem-studio-user`, `~/Pictures/golem-studio`, `~/.config/systemd/user`,
  `~/.local/share/applications`, `~/.local/bin`.
- **Never add, change or propose firewall rules on any machine** unless the maintainer explicitly
  asks: it can break access between other computers on the network. InvokeAI listens on `0.0.0.0` from the start.
- **The docs are written for the user, including rebuilding after a reformat:**
  README.md (a short front page, about 100 lines), SETUP.md (install, upgrade, update,
  uninstall, reformat recovery, development) and the guides in docs/: STUDIO.md (the studio page:
  its stages and every setting), FIRST-IMAGE.md
  (using Invoke), MODELS.md (Civitai types, base models, v-pred, adding models),
  TROUBLESHOOTING.md, NO-DESKTOP.md (a computer without a desktop, everything by command) and COMMANDS.md (the command
  reference, an internal appendix). Update every
  one that's affected, together and in the same commit, whenever behaviour, paths, versions or
  steps change. Detail goes into the guides, not the README. The installer ships README, SETUP, LICENSE and
  the six guides to `~/golem-studio`. docs/GUIDE.md (from a picture to a 3D character, step by step, with pictures) stays on
  GitHub, and the page's **Guide** button (web/guide.js) has the same steps in short: change both together.
- **Nothing on the page is about one particular character** (the maintainer's rule): labels, examples and the requests that come
  with it say "the character", and go with anyone. What's typed for one task never shows up in another.
- **No containers, no distrobox, no SwarmUI, no ComfyUI, no node graphs shown to the user, no Invoke launcher app.**
  Plain InvokeAI in a uv-managed venv; the systemd service is the launcher.
- **Upgrades are in place.** A newer installer stops the service if it's running, upgrades, and
  starts it again. It never needs an uninstall, including for the future admin app, and it never
  downgrades an InvokeAI that `golem-studio update --invoke` installed.
- **Never delete models, generated images or user data** (`~/golem-studio-user`: Invoke's settings and
  database) in install, update or uninstall. They go only on an explicit
  `--purge-*` flag with a typed confirmation.
- **Invoke's own models folder is `~/golem-studio-models/invoke/`, never `~/golem-studio-models`
  itself.** Invoke deletes model files that are inside its models folder when a model is deleted
  in its UI. The user's files are registered in place (`inplace=true`) and must stay outside
  that folder, so Invoke can only unregister them.

## Host constraints

A 24 GB NVIDIA card (tested on an RTX 4090) on Linux with systemd. Its distribution can lag upstream
drivers, so never assume a new CUDA build is supported: check its minimum driver. Assume it's also used
for games and is off a lot of the time. It has no dev tools, no git clones and no GitHub token. Scripts may rely
only on bash, coreutils, curl, tar, gzip, systemd, notify-send, xdg-open and nvidia-smi. Anything
needing JSON or HTTP beyond curl runs with the current release's own Python (e.g.
`lib/models_sync.py`), never the system Python.
- **The host fetches one thing from this repo: its newest release's installer**, through
  `golem-studio update`, checked against the checksum GitHub lists. Everything else it needs from the
  repo is inside that installer. The repo is public, so the host has no key.
- Public downloads are fine: uv from its GitHub release, Python via uv, Invoke's lock files from
  raw.githubusercontent.com, and wheels from PyPI and download.pytorch.org.
- Verify checksums wherever the source publishes them.
- The installer stays small: this repo's files only.

## Development machine constraints

Assume it's someone's work machine. The only permitted dev tools are user-local
ones: uv in `~/.local/bin`, shellcheck via `uv tool install shellcheck-py`, and bats as a repo
submodule. No dnf, no global installs. Test units created during development must be removed
afterwards.

## Versions

Single source of truth: `versions.env`. **Every release uses the newest stable version of everything
we choose** (the maintainer's rule, because of vulnerabilities in old packages); packages inside Invoke
stay at its own lock. If something can't be the newest, tell the maintainer which and why. Before a
release, read `scripts/audit.py`'s report and tell the maintainer about the findings that matter for how
this tool is used. Don't pick versions from memory. Check upstream first:
- InvokeAI releases: `gh release list -R invoke-ai/InvokeAI`
- Python: the release's `pins.json`.
- PyTorch build: Invoke's Linux install docs and its launcher, currently the `cuda` extra
  (torch 2.13.0+cu130) of Invoke's own `uv.lock`. Never resolve Invoke's packages fresh.
- uv, Python, PySide6 (`app/requirements.in`), Phosphor, three.js (`scripts/three.sh`) and the bats submodule: their newest releases.
- Regenerate `lock/` with `scripts/lock.sh` (and `--admin`) after any pin change, then run
  `scripts/check-lock.sh`: it installs the real CUDA packages with their hashes, which the CPU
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
- **The app is the one interface on a desktop** (docs/ADMIN-PLAN.md), and everything it does also works by command, for computers
  without one (docs/NO-DESKTOP.md): starting, stopping, updating, verifying,
  syncing and adding models, uninstalling. The `golem-studio` commands are the engine it drives,
  documented as an internal and troubleshooting reference in docs/COMMANDS.md. There is no toggle command or toggle
  launcher.
- Plain `golem-studio status` still prints exactly `on`/`off` and exits 0/1.
- Test with bats plus stubs (`tests/stubs/`) for nvidia-smi, systemctl, systemd-run, journalctl,
  busctl, notify-send and curl, plus `tests/fake-invoke-api.py` for Invoke's model and queue API,
  against a temporary `$HOME`. The app has its own tests (`scripts/test-app.sh`: stdlib unittest,
  Qt offscreen, `app/tests/fake_golem_studio.py` in place of the CLI).
- **Stages and steps have the names game studios and 3D artists use** (the maintainer's rule): concept art, turnaround, body reference, base mesh,
  rig, and later sculpt, retopology, UVs, baking, textures. The "?" explains a term in plain words. Don't invent names for these.
- **Mockups are a guide, not a spec** (design/admin/). Get as close as is practical: layout,
  hierarchy, spacing, colours and overall feel matter most. Every value in them is a placeholder
  (GPU, VRAM, versions, ports, file names, numbers, log lines): always show real values from the
  system. Where Qt Quick can't reproduce something exactly, use the nearest good equivalent and
  note it briefly instead of spending effort on exact duplication. Function comes first.
- The admin app (docs/ADMIN-PLAN.md) must only call `golem-studio` commands; any logic it needs goes
  into the CLI first. It never stops the service as a side effect of quitting or crashing, and
  every stop it causes is graceful (`golem-studio stop`, queue-aware). It's single-instance, and the
  tray exists only while it's open.
- Anything that can only be verified on the host goes into `golem-studio verify`, so the maintainer can
  run it and paste the output back.
- **CHANGES.md gets a section per version**, in plain words for the user: the app's Updates page shows
  every section newer than what's installed.
- **Keep `.project.toml` current** (the maintainer's rule): in every pull request, `next` and `notes` say what is on the host,
  what is built, and what comes next.
- Releases: cut them only with `scripts/release.sh`. Tags are `vMAJOR.MINOR.PATCH`.
  - **Every release publishes exactly one asset**, the self-extracting
    `golem-studio-install-<version>.sh`.
  - **Its release notes show the install, update and uninstall commands** next to the download:
    `bash ~/Downloads/golem-studio-install-<version>.sh`, `golem-studio update`, `golem-studio uninstall`.
  - Run `scripts/e2e-cpu.sh` before releasing.
