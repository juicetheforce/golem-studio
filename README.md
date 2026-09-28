# local-ig

Local image generation on the gaming rig. InvokeAI runs as an on/off service: it runs when you
turn it on, and when you turn it off it leaves no VRAM, RAM or processes behind. You use it in a
browser, on the rig or on the laptop.

**The Local IG app is the one place to run it:** start and stop, adding models, updates, verify,
rollback and uninstall. The `local-ig` commands underneath are the engine the app drives.

> **Status: v0.4.0 is a pre-release for the rig checks: adding models from Downloads, these docs
> and the app's icon** ([docs/IMPORT-PLAN.md](docs/IMPORT-PLAN.md)). v0.3.0 (the Local IG app)
> passed on the rig on 2026-09-28. The design is in [PLAN.md](PLAN.md); progress is in
> [docs/PROGRESS.md](docs/PROGRESS.md).

## Install

Download the one file on the latest GitHub release, `local-ig-install-<version>.sh` (be logged
in to GitHub; the repo is private), then in a terminal on the rig:

```bash
bash ~/Downloads/local-ig-install-0.4.0.sh
```

The same command upgrades an existing install in place. Everything else — what it downloads,
upgrading, updating InvokeAI, rollback, uninstalling, and rebuilding after a reformat — is in
[SETUP.md](SETUP.md).

## Open the app and make a first image

Open **Local IG** from the app launcher, or press its Stream Deck key (Deckhand opens it like any
other app). Launching it again while it's open brings the open window forward.

1. **Start** on the Overview. It won't start while a game is using the GPU; it says so and offers
   **Start anyway**.
2. **Open Invoke**: it opens in the browser, on the **Generate** tab.
3. Pick your checkpoint, write a tag prompt, set the size and the model page's settings, and
   click **Invoke**. [docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md) walks through it step by step.
4. **Stop** when you're done. If Invoke is generating, it asks: **wait for the queue, then stop**,
   or **cancel the queue and stop** (the image in progress and the queued ones, so nothing runs by
   surprise next time). A notification confirms the VRAM was freed.

| Want to… | In the app |
|---|---|
| See what it's doing | The Overview: VRAM (Invoke's own and everything else's), GPU load, uptime, the queue, the latest log lines. **Logs** has the full log. |
| Add models you downloaded | The Overview offers files waiting in `~/Downloads`; or **Maintenance → Models → Add models**, or drop files on the Models page. See [docs/MODELS.md](docs/MODELS.md). |
| Update InvokeAI, check the install, sync models, roll back, uninstall | **Maintenance** in the side rail: Updates, Verify, Models, Rollback, Uninstall |

- **Closing the window (X) doesn't quit.** The app stays in the tray (a notification says so the
  first time); left-click the tray icon to show it. **Quit** is in the tray menu and the app menu
  (click **Local IG** at the top left, or Ctrl+Q). With InvokeAI running it asks: **Stop Invoke
  and quit**, **Quit and leave Invoke running**, or **Cancel**.
- **Quitting or a crash of the app never stops InvokeAI.** Everything the app changes runs on its
  own, so it finishes even if the app closes.
- **Nothing starts on its own.** Not InvokeAI, and not the app: it runs only from when you open it
  until you quit it. A crash of InvokeAI leaves it off, and the app shows the last error.

## From the laptop

Turn it on at the rig, then open **http://10.10.51.45:8188** on the laptop (the rig's DHCP
reservation). InvokeAI has no login in this setup, so anything on the home network can use it
while it's on, including its model manager. It's off whenever you're not using it.

## Where your files live (rig)

| What | Where | Kept by reinstall and uninstall? |
|---|---|---|
| Your model files | `~/local-ig-models/` (`checkpoints/`, `loras/`, `vae/`, …) | Yes; deleted only with `--purge-models` |
| Models downloaded through Invoke | `~/local-ig-models/invoke/` (Invoke manages it; don't put files in it yourself) | Yes; deleted only with `--purge-models` |
| Generated images | `~/Pictures/local-ig/images/` (ID names like `3f2a….png`; thumbnails in `images/thumbnails/`) | Yes; deleted only with `--purge-images` |
| Images from the ComfyUI days | `~/Pictures/local-ig/` (top level) | Yes; deleted only with `--purge-images` |
| InvokeAI's settings and database (gallery, boards, model list, workflows) | `~/local-ig-user/invokeai/` (settings: `invokeai.yaml`) | Yes; deleted only with `--purge-user` |
| Old ComfyUI settings, workflows and database | `~/local-ig-user/comfyui-legacy/` | Yes; deleted only with `--purge-user` |
| InvokeAI, Python, venvs | `~/local-ig/` | No: disposable, rebuilt by install |
| local-ig settings: port, GPU-busy limits | `~/local-ig/config/local-ig.conf` | Kept by update and re-install; removed by uninstall |
| The Local IG app (its own Python, Qt and icon font) | `~/local-ig/admin/` | No: rebuilt by install |
| The app's window size and "tray notice shown" | `~/local-ig/config/admin.ini` | Kept by update and re-install; removed by uninstall |
| Service unit · app launcher and its icon | `~/.config/systemd/user/local-ig.service` · `~/.local/share/applications/local-ig.desktop`, icon `~/local-ig/share/local-ig.svg` | Removed by uninstall |

The gallery lives in Invoke's database. The image files alone are all still there, but Invoke's
gallery, boards and image details need the database in `~/local-ig-user/invokeai/`, so keep the
two together when you back up.

## Guides

- [docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md): your first image in Invoke — the Civitai page's
  settings, prompting in Danbooru tags, a standard negative, sizes, reference images, widening a
  picture on the Canvas.
- [docs/MODELS.md](docs/MODELS.md): Civitai types and base models, adding models with the app,
  how they're registered, v-pred checkpoints, deleting.
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): when something doesn't work.
- [SETUP.md](SETUP.md): install, upgrade, update InvokeAI, uninstall, rebuild after a reformat,
  and developing on the laptop.
- [docs/COMMANDS.md](docs/COMMANDS.md): the `local-ig` commands underneath (internal reference).

## Versions

InvokeAI 6.14.2 with PyTorch 2.7.1 for CUDA 12.8 (from Invoke's own lock), Python 3.12 managed
by uv. The app: PySide6 6.11.2 (Qt 6.11, Qt Quick) on its own Python 3.12, and the Phosphor 2.1.2
icon font. The exact pins are in `versions.env` and `lock/`.
