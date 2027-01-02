# Golem Studio

From concept art to finished game asset, on your own computer. A page where you make a picture, change any
part of it, make it move, draw it from every side and shape a character's body, a weapon or a prop in 3D, on top of InvokeAI, which runs as an on/off service: it runs when you
turn it on, and when you turn it off it leaves no VRAM, RAM or processes behind. You use it in a
browser, on that computer or on any other one on the same network.

**The Golem Studio app is the one place to run it:** start and stop, adding models, updates, verify,
rollback and uninstall. The `golem-studio` commands underneath are the engine the app drives.

> **Status: v0.18.0, in active development.** The design is in [PLAN.md](PLAN.md); progress
> is in [docs/PROGRESS.md](docs/PROGRESS.md).

**What it needs:** Linux with systemd, and an NVIDIA graphics card with 24 GB of memory and driver 580
or newer. It's tested on an RTX 4090 with KDE Plasma.

## Install

Download the one file on the latest GitHub release, `golem-studio-install-<version>.sh`,
then in a terminal:

```bash
bash ~/Downloads/golem-studio-install-0.18.0.sh
```

On a computer without a desktop, add `--no-app` and follow [docs/NO-DESKTOP.md](docs/NO-DESKTOP.md).

The same command upgrades an existing install in place. Everything else — what it downloads,
updating, rollback, uninstalling, and rebuilding after a reformat — is in
[SETUP.md](SETUP.md).

## Open the app and make something

Open **Golem Studio** from the app launcher. Launching it again while it's open brings the open window forward.

1. **Start** on the Overview. It won't start while a game is using the GPU; it says so and offers
   **Start anyway**.
2. The studio page opens in the browser. The first time, press **Models** there and download what the
   page needs (about 111 GB). **Open the studio page** in the app opens it again.
3. Go through the stages at the top, from a picture to a 3D model: [docs/GUIDE.md](docs/GUIDE.md). For
   everything else, **Open the engine** is Invoke itself: [docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md).
4. **Stop** when you're done. If Invoke is generating, it asks: **wait for the queue, then stop**,
   or **cancel the queue and stop** (the image in progress and the queued ones, so nothing runs by
   surprise next time). A notification confirms the VRAM was freed.

| Want to… | In the app |
|---|---|
| See what it's doing | The Overview: VRAM (Invoke's own and everything else's), GPU load, uptime, the queue, the latest log lines. **Logs** has the full log. |
| Add models you downloaded | The Overview offers files waiting in `~/Downloads`; or **Maintenance → Models → Add models**, or drop files on the Models page. See [docs/MODELS.md](docs/MODELS.md). |
| Update, check the install, sync models, roll back, uninstall | **Maintenance** in the side rail: Updates, Verify, Models, Rollback, Uninstall |

- **Closing the window (X) doesn't quit.** The app stays in the tray (a notification says so the
  first time); left-click the tray icon to show it. **Quit** is in the tray menu and the app menu
  (click **Golem Studio** at the top left, or Ctrl+Q). With InvokeAI running it asks: **Stop Invoke
  and quit**, **Quit and leave Invoke running**, or **Cancel**.
- **Quitting or a crash of the app never stops InvokeAI.** Everything the app changes runs on its
  own, so it finishes even if the app closes.
- **Nothing starts on its own,** unless you ask for it ([docs/NO-DESKTOP.md](docs/NO-DESKTOP.md#settings)). Not
  InvokeAI, and not the app: it runs only from when you open it until you quit it. A crash of InvokeAI leaves it off, and the app shows the last error.

## From another computer

Turn it on, then open **`http://<address>:8188/studio/`** in a browser on the other computer. The app
shows the address at the bottom left; click it to copy it. InvokeAI has no login in this setup, so
anything on the same network can use it while it's on, including its model manager. It's off whenever you're not using it.

## Where your files live

| What | Where | Kept by reinstall and uninstall? |
|---|---|---|
| Your model files | `~/golem-studio-models/` (`checkpoints/`, `loras/`, `vae/`, …) | Yes; deleted only with `--purge-models` |
| Models downloaded through Invoke | `~/golem-studio-models/invoke/` (Invoke manages it; don't put files in it yourself) | Yes; deleted only with `--purge-models` |
| Generated images | `~/Pictures/golem-studio/images/` (ID names like `3f2a….png`; thumbnails in `images/thumbnails/`) | Yes; deleted only with `--purge-images` |
| 3D models you brought in on the page | `~/Pictures/golem-studio/3d/` | Yes; deleted only with `--purge-images` |
| InvokeAI's settings and database (gallery, boards, model list, workflows) | `~/golem-studio-user/invokeai/` (settings: `invokeai.yaml`) | Yes; deleted only with `--purge-user` |
| InvokeAI, Python, venvs | `~/golem-studio/` | No: disposable, rebuilt by install |
| golem-studio settings: port, GPU-busy limits | `~/golem-studio/config/golem-studio.conf` | Kept by update and re-install; removed by uninstall |
| The Golem Studio app (its own Python, Qt and icon font) | `~/golem-studio/admin/` | No: rebuilt by install |
| The app's window size and "tray notice shown" | `~/golem-studio/config/admin.ini` | Kept by update and re-install; removed by uninstall |
| Service unit (with `start-at-boot`, also `golem-studio-boot.service`) · app launcher and its icon | `~/.config/systemd/user/golem-studio.service` · `~/.local/share/applications/golem-studio.desktop`, icon `~/golem-studio/share/golem-studio-<checksum>.svg` | Removed by uninstall |

The gallery lives in Invoke's database. The image files alone are all still there, but Invoke's
gallery, boards and image details need the database in `~/golem-studio-user/invokeai/`, so keep the
two together when you back up.

## Guides

- [docs/GUIDE.md](docs/GUIDE.md): from a picture to a 3D character, weapon or prop, step by step, with pictures. Start here.
- [docs/STUDIO.md](docs/STUDIO.md): the studio page: its models, making and editing pictures, the turnaround, the 3D body, weapons and props, clips, 4K, licences.
- [docs/FIRST-IMAGE.md](docs/FIRST-IMAGE.md): your first image in Invoke — the Civitai page's
  settings, prompting in Danbooru tags, a standard negative, sizes, reference images, widening a
  picture on the Canvas.
- [docs/MODELS.md](docs/MODELS.md): Civitai types and base models, adding models with the app,
  how they're registered, v-pred checkpoints, deleting.
- [docs/NO-DESKTOP.md](docs/NO-DESKTOP.md): a computer without a desktop, with everything by command.
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): when something doesn't work.
- [SETUP.md](SETUP.md): install, upgrade, update InvokeAI, uninstall, rebuild after a reformat,
  and developing.
- [docs/COMMANDS.md](docs/COMMANDS.md): the `golem-studio` commands underneath (internal reference).

## License

Golem Studio is under the [PolyForm Shield License 1.0.0](LICENSE). In short: use it for anything, also to make things you
sell, change it and share it, but don't use it to make a product that competes with it, paid or free. What you make
with it is yours. The license text is what counts, not this summary. Models and other people's parts keep their own
licenses, listed in [docs/STUDIO.md](docs/STUDIO.md#licences).

## Versions

InvokeAI 7.0.2 with PyTorch 2.13.0 for CUDA 13.0 (from Invoke's own lock), Python 3.12 managed
by uv. The app: PySide6 6.12.1 (Qt 6.12, Qt Quick) on its own Python 3.15, and the Phosphor 2.1.2
icon font. The exact pins are in `versions.env` and `lock/`. Each release uses the newest versions;
only the packages inside InvokeAI stay at the ones Invoke tested.
