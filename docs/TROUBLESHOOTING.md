# Troubleshooting

When something doesn't work. Back to the [README](../README.md).

## First steps

- **Maintenance → Verify** checks the install. **Copy report** copies the full text to paste into
  a bug report. From a terminal it's `golem-studio verify`.
- **Logs** shows InvokeAI's log live, with filters; **Save** writes it to `~/Downloads`.

## Common problems

- **It says a game is using the GPU, but none is running:** check `nvidia-smi`. The limits are
  `GPU_MAX_VRAM_MB` and `GPU_MAX_UTIL` in `~/golem-studio/config/golem-studio.conf`. **Start anyway**
  starts it regardless.
- **Invoke stopped unexpectedly:** the Overview shows its last error, and **See log** has the rest.
  golem-studio never restarts it by itself; starting it again is safe. If it keeps happening, run
  **Maintenance → Verify**.
- **A model doesn't show up in Invoke:** **Maintenance → Models → Sync now**, and read what it
  says. Check the file is in the right folder with `golem-studio inspect <file>`
  ([MODELS.md](MODELS.md)).
- **The Models page says InvokeAI can't tell what a file is:** the file is damaged, or it's a kind
  of model this InvokeAI doesn't know. Compare its size with the download page and download it again
  if they differ. If they match, a newer InvokeAI may read it. After replacing the file or updating
  InvokeAI, delete its entry in Invoke's **Models** tab (your file stays), then **Sync now**.
- **The studio page doesn't open, a button fails or a download is refused:** see
  [STUDIO.md](STUDIO.md#when-something-goes-wrong).
- **Updates says it "could not ask GitHub":** the machine is offline, or GitHub is down. Nothing has changed; press
  **Check again** later. **"checksum mismatch"** means the download was damaged: check again, and it downloads anew.
- **An update or install says the new InvokeAI "couldn't be installed":** a package couldn't be
  downloaded, or no longer exists. **"failed its test"** means it installed but didn't start or
  couldn't use the graphics card. Either way nothing was switched, and the version you had still
  works. Copy the log. **"Hash mismatch"** in the log means a downloaded package isn't the exact file
  InvokeAI's own list names. The install stops on purpose; don't work around it.
- **Invoke asks you to sign in:** it shouldn't. InvokeAI 7 has accounts, and golem-studio turns them off
  in its service file. Re-run the installer to restore that file, then stop and start InvokeAI.
- **Add models doesn't offer a file from Downloads:**
  - it may still be downloading, or have finished less than 30 seconds ago: open the dialog again;
  - `.ckpt`, `.pt`, `.pth` and `.bin` files are never added (they can run code when loaded); the
    dialog lists them with that reason;
  - it's already under `~/golem-studio-models`, by name or as the same file under another name;
  - you chose **Not these** for it: use **Choose more** in the dialog to pick it anyway.
- **Add models said a copy didn't match:** the copy was deleted and the original is still in
  Downloads. Try again; if it keeps happening, check the drive (`df -h`, the system journal).
- **Grey or brown mush from a NoobAI model:** see
  [V-prediction](MODELS.md#v-prediction-noobai-v-pred-checkpoints).
- **A 3D model won't come in on the page:** it has to be one GLB file, at most 200 MB and three million triangles. If the page says it's
  compressed, export it again without Draco or Meshopt compression. The ones you brought in are in `~/Pictures/golem-studio/3d/`; if a file is gone from there,
  bring it in again.
- **InvokeAI's own settings** live in `~/golem-studio-user/invokeai/invokeai.yaml`; after editing,
  stop and start InvokeAI. The host, port, image folder, Invoke's models folder and accounts
  (`multiuser`, off) are set by golem-studio, so changing those there has no effect. `golem-studio config` shows and
  changes the port (`PORT` in `~/golem-studio/config/golem-studio.conf`).
- **The app launcher shows an old icon:** run `kbuildsycoca6 --noincremental` in a terminal, which makes
  KDE read its launcher entries again. Installers after 0.8.4 make it notice by themselves.
- **The app won't open:** run `golem-studio app` in a terminal to see why, and `golem-studio verify`.
- **Another computer can't reach it:** InvokeAI must be on (the app's Overview says Running), and the
  address is the one at the bottom left of the app, `http://<address>:8188/studio/`. **Verify** checks that it answers on the LAN
  address.

- **It stops when the SSH connection closes:** `golem-studio config stay-on yes`
  ([NO-DESKTOP.md](NO-DESKTOP.md#settings)).
- **"can't reach your account's systemd":** sign in as that user directly or over SSH, not with `su` or `sudo`.

## From a terminal

The commands the app runs are listed in [COMMANDS.md](COMMANDS.md), for troubleshooting over SSH
from another computer. `journalctl --user -u golem-studio -e` and `nvidia-smi` work as usual.
