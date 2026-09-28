# CLAUDE.md — local-ig

ComfyUI on the owner's gaming rig as an on/off systemd **user** service. Development happens on
the laptop, and the rig installs only from a GitHub release download: one self-extracting
installer script. PLAN.md is the design;
read it before changing anything.

## Hard rules

- **No sudo without asking first.** That covers anything needing root: dnf, writes outside
  `$HOME`. Scripts never call sudo.
- **Nothing starts at boot or login.** The unit file has no `[Install]` section. Never run
  `systemctl --user enable`, never enable lingering, never add autostart entries.
- **Nothing system-wide at all.** Everything lives under `$HOME`: `~/local-ig`,
  `~/local-ig-models`, `~/local-ig-user`, `~/Pictures/local-ig`, `~/.config/systemd/user`,
  `~/.local/share/applications`, `~/.local/bin`.
- **Never add, change or propose firewall rules on any of the owner's machines** unless the
  owner explicitly asks. The owner runs many servers on the home network, and restricting ports
  risks breaking access between machines. ComfyUI listens on `0.0.0.0` from the start.
- **README.md and SETUP.md are written for the owner rebuilding after a reformat.** Update them
  together, in the same commit, whenever behaviour, paths, versions or steps change.
- **No containers, no distrobox, no SwarmUI.** Plain ComfyUI in a uv-managed venv.
- **Upgrades are in place.** A newer installer stops ComfyUI if it's running, upgrades, and
  starts it again. It never needs an uninstall, including for future UI versions, and it never
  downgrades a ComfyUI that `local-ig update` installed.
- **Never delete models, generated images or ComfyUI settings/workflows** (`~/local-ig-user`)
  in install, update or uninstall. They go only on an explicit `--purge-*` flag with a typed
  confirmation.

## Rig constraints

Nobara 44, RTX 4090 24 GB, NVIDIA driver 595.99. Nobara lags upstream drivers on purpose, so never
assume a new CUDA build is supported: check its minimum driver. It's a gaming machine and is shut down nightly. It has
no dev tools, no git clones and no GitHub token. Scripts may rely only on bash, coreutils, curl,
tar, gzip, systemd, notify-send, xdg-open and nvidia-smi.
- **Nothing on the rig may fetch from this private repo**; everything it needs from the repo is
  inside the installer.
- Public downloads are fine: ComfyUI and uv from their GitHub releases, Python via uv, and wheels
  from PyPI and download.pytorch.org.
- Verify checksums wherever the source publishes them.
- The installer stays small: this repo's files only.

## Laptop constraints

Fedora 44 KDE, and it's the owner's work machine. The only permitted dev tools are user-local
ones: uv in `~/.local/bin`, shellcheck via `uv tool install shellcheck-py`, and bats as a repo
submodule. No dnf, no global installs. Test units created during development must be removed
afterwards.

## Versions

Single source of truth: `versions.env`. Don't pick versions from memory. Check upstream first:
- ComfyUI releases: `gh release list -R Comfy-Org/ComfyUI`
- PyTorch build: the ComfyUI README's Linux NVIDIA section, currently cu130
- Regenerate `lock/` with `scripts/lock.sh` after any pin change

## Conventions

- Bash with `set -euo pipefail`. Everything must pass shellcheck. Shared code goes in `lib/common.sh`.
- Install and update are idempotent. Config files are written only if absent.
- `local-ig status` prints exactly `on`/`off` and exits 0/1. Don't change that contract; Stream
  Deck buttons depend on it.
- Test with bats plus stubs (`tests/stubs/`) for nvidia-smi, systemctl, notify-send and curl,
  against a temporary `$HOME`.
- Anything that can only be verified on the rig goes into `local-ig verify`, so the owner can
  run it and paste the output back.
- Releases: cut them only with `scripts/release.sh`. Tags are `vMAJOR.MINOR.PATCH`.
  - **Every release publishes exactly one asset**, the self-extracting
    `local-ig-install-<version>.sh`.
  - **Its release notes show the install, update and uninstall commands** next to the download:
    `bash ~/Downloads/local-ig-install-<version>.sh`, `local-ig update`, `local-ig uninstall`.
  - Run `scripts/e2e-cpu.sh` before releasing.
