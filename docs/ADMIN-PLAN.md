# Admin app: detailed plan

Status: **approved 2026-09-28, with the owner's answers and changes (§11). Built on the laptop,
title bar included (§12); released as 0.3.0, which passed the §9 checklist on the rig on
2026-09-28.** It expands
PLAN.md §16. The design is in [design/admin/MOCKUPS.md](../design/admin/MOCKUPS.md): the export's
artboards 1a–1l, and the states it doesn't draw, s1–s19.

## 1. What it is

**Golem Studio** is the desktop app on the rig, and **the one interface for golem-studio**. It covers
starting, stopping, opening Invoke, logs, updates, verify, model sync, rollback and uninstall. The
owner opens it when about to generate and quits it when done.
- The Stream Deck launches it like any other registered desktop app, so nothing golem-studio-specific
  goes into Deckhand.
- The old toggle launcher and `golem-studio toggle` are removed.
- The `golem-studio` commands stay, but only as the engine the app drives. docs/COMMANDS.md documents
  them as an internal and troubleshooting reference.

The app manages golem-studio only. Invoke's own settings stay in Invoke's UI.

**One engine.** The app only runs `golem-studio` commands (CLAUDE.md). It doesn't call `systemctl`,
`nvidia-smi`, `journalctl`, `curl`, `xdg-open` or Invoke's API itself, and it never kills a
process. Anything it needs becomes a `golem-studio` feature first, with bats tests.

## 2. Tech

| | Choice | Why |
|---|---|---|
| UI | **PySide6 6.11.2, Qt Quick (QML)**, `pyside6-essentials` + `shiboken6` only (80 MB wheel, ~240 MB installed) | Essentials already has QtQuick, QtQuick.Shapes (the arc gauges), Controls (Basic), QtDBus (tray), QtSvg and the Wayland and xcb platform plugins, so Addons isn't needed. Checked in the wheel 2026-09-28. The wheel needs glibc 2.34; Nobara 44 has 2.43. |
| Look | Nocturne from the export as a `Theme.qml` singleton: tokens from `design/admin/TOKENS.md` plus our own components (rail item, outlined button, arc gauge, card, dialog, step list) | Matches the design. The stock Controls styles don't. |
| Fonts | **Google Sans Flex** for UI text and **Google Sans Code** for the log and numbers. Both are installed on the rig (and the laptop), and Qt finds them through fontconfig. Fallbacks: **Noto Sans** and **Noto Sans Mono**. | Owner's choice. Nothing downloaded for text. |
| Icons | **Phosphor** regular (`Phosphor.ttf` from the `@phosphor-icons/web` 2.1.2 npm tarball), downloaded at install time and checked against npm's published sha512 and our pinned sha256. It goes in `~/golem-studio/admin/fonts/` and is loaded with `QFontDatabase.addApplicationFont`; icons are drawn as glyphs. | The design's icon set. Committing it would roughly quadruple the installer, which is 87 KB today. |
| Python | uv-managed **3.12.14**, as its own pin (`ADMIN_PYTHON_VERSION` in `versions.env`) | Invoke updates can move the engine's Python (pins.json) without touching the app. |
| Venv | `~/golem-studio/admin/.venv`, installed with `uv pip sync --require-hashes` from **`lock/admin.txt`** | Brings its own Qt, so a Nobara Qt update can't break it. Engine updates and rollbacks don't touch it. |
| Lock | `scripts/lock.sh --admin`: `uv pip compile --generate-hashes` for Python 3.12 and `x86_64-manylinux_2_34`, from `app/requirements.in` | Hashed, reproducible, never resolved on the rig. |
| Tray | `QSystemTrayIcon` + `QMenu`. On Plasma, Qt exports it over D-Bus as a StatusNotifierItem, and **Plasma draws the menu and tooltip** in Breeze (s18). | That's how Plasma trays work. Only the icon is ours. |
| Notifications | `QSystemTrayIcon.showMessage` → freedesktop notifications, drawn by Plasma (s19) | No `notify-send` from the app. |
| Single instance | A `QLocalServer` socket at `$XDG_RUNTIME_DIR/golem-studio-admin.sock`, plus a pid file. A second launch passes its `XDG_ACTIVATION_TOKEN` to the running app, which brings its window forward, and then exits. | The Stream Deck or the launcher pressed twice must not open a second copy. On Wayland, raising another process's window needs the launch's activation token. Verified on the laptop (KDE Wayland) first; if KWin still refuses focus, the taskbar entry asks for attention instead. |

## 3. The title bar (the design's own, Deckhand's and Fleuron's approach)

> **Approved by the owner 2026-09-28** as below: no right-click window menu (Alt+F3 works), close
> hovers to the text colour. **Shadow, checked on the laptop's KWin (Wayland) 2026-09-28:** a
> capture of the frameless window with and without shadows is the same size, so KWin draws none,
> and the window has the 1px outline (neutral-700). `GOLEM_STUDIO_NATIVE_FRAME=1` falls back to KWin's
> frame.

Deckhand's editor and Fleuron are **Electron**, so their approach carries over but not their code.
What carries over, and what has to be written for Qt Quick:

| Deckhand/Fleuron | Carries over? | In Qt Quick |
|---|---|---|
| Frameless (`frame: false`), opaque, never transparent: a transparent frameless window loses its resize boundaries | Yes, the decision | `Qt.FramelessWindowHint`, opaque `color` |
| Buttons on the right, in Breeze order: minimise, maximise, close; the maximise mark switches to restore while maximised | Yes | The same 14 px glyphs. The SVG paths port unchanged into `Shape`/`PathSvg`. Maximise state comes from `Window.visibility`. |
| Close lifts to red on hover | Adjusted | Nocturne has no red, so close lifts to the text colour, like the other buttons. |
| Dimmed while another window is active (their bar and buttons fade to 30%), because nothing outside the app dims it | Yes | `Window.active`, **with no IPC**: Electron pushes focus and maximise state from the main process to the page, and QML reads them directly. |
| Drag to move: `-webkit-app-region: drag` on the bar, `no-drag` on the buttons | Idea only | A `DragHandler` on the bar calls `window.startSystemMove()`, so KWin moves it and snapping works. |
| Resize from every edge and corner (Chromium provides it for frameless windows) | **No, new code** | A frameless Qt window has no resize border. Invisible 6 px edge and corner handlers call `startSystemResize(edges)`. |
| Double-click the bar to maximise, right-click for KWin's window menu (Chromium and the compositor do both) | **Partly** | Double-click: our own handler. Right-click window menu: Qt has no public call for Wayland's `show_window_menu`, so there's none. Alt+F3 still opens it, and Alt+F4 still closes. |
| Drop shadow left on (KWin draws it for Electron's frameless windows) | **Unknown until tried** | KWin may draw no shadow or border for a frameless Qt window. If it doesn't, the window gets a 1 px Nocturne outline (`shadow-md`'s ring). |
| Size and maximised remembered, never position (Wayland places windows); written on a debounced change, never on close; clamped to the largest screen | Yes | The same rules, stored in `~/golem-studio/config/admin.ini`. |
| Native Wayland (Electron's ozone switch) | Not needed | Qt uses Wayland by default under Plasma. |
| Single instance (`requestSingleInstanceLock` + `second-instance`) | Idea only | `QLocalServer` (§2). |
| Screenshot check mode (offscreen render for comparing with the design) | Yes, as an idea | `QT_QPA_PLATFORM=offscreen` + `grabWindow()` in the app's tests (§9). |

## 4. Screens

s1–s19 in `design/admin/states/` define the screens. Behaviour behind them:

- **States** come from `golem-studio status --json` (§5), polled every 2 s while the window is
  visible and every 10 s while it's in the tray:
  - `off`; `off` + `gpu_busy` (s5);
  - `starting` (unit active, Invoke not answering yet) (s3);
  - `on` (s1), including `generating` with queue counts;
  - `stopping` (s4);
  - `failed`, when the unit exited on its own (s10).

  An operation running from a terminal shows as well.
- **Real values:**
  - the GPU name trimmed to "RTX 4090", and its total VRAM (24 GB);
  - Invoke's own VRAM apart from everything else's;
  - GPU load and temperature;
  - the installed Invoke version;
  - uptime;
  - port 8188 from `golem-studio.conf`;
  - the laptop address.
- **The app never starts Invoke by itself.** Opening the app shows its state; Start is a button.
- **Starting:** there's no Stop while starting. `golem-studio start` holds the lock until Invoke
  answers, or it times out after 180 s and stops Invoke again.
- **Logs page:** 1k, with 1b's header. It follows the journal through `golem-studio logs --follow
  --json`, and has the filter, Follow, Copy and Save controls.
- **Updates (s11–s13)** (since 0.9.0 the page updates Golem Studio as a whole, and offers InvokeAI alone apart; PLAN.md §8):
  - **Checking:** once each time the app starts, for the rail badge only (`update --check --quick
    --json`, a single GitHub API call). The full preview is fetched when the Updates page opens or
    Check again is pressed. **Nothing is applied without the owner pressing Update now.**
  - **The preview** shows the driver check line from `golem-studio update`, then Python, then the
    package changes, key packages first.
  - **Release notes:** GitHub's `releases/latest` API, which `update` already calls, returns them.
    Bullets come from Invoke's "New Features" and "Bug fixes" sections, without the "by @user in
    <PR>" tails. If the notes are missing or don't parse, the block isn't shown.
  - **Update is disabled**, with the reason, when the driver is too old.
  - **While applying**, the page shows `update`'s five real steps and the current output line.
- **Rollback (s14):** golem-studio keeps one earlier version. The confirmation says that Invoke's
  database goes back to the copy taken at the last update.
- **Verify (s15):** `verify --json` as a checklist, with **Copy report** for the plain text.
- **Models (s16):** the last sync's result, and Sync now (only while Invoke is running). It never
  removes anything.
- **Uninstall (s17):** keeps everything by default. Unticking a folder asks for the CLI's own
  phrase, which the app passes to the CLI, and the CLI checks it again.

## 5. CLI changes (built and tested first)

These are ordinary `golem-studio` features with bats tests. JSON is emitted by bash, or, where it has
to *parse* JSON or HTTP, by the current release's Python (CLAUDE.md). Queue counts are flat
integers that bash can read with `grep`, the same way `update` reads `tag_name`.

| Command | Output / behaviour |
|---|---|
| **removed:** `toggle` | The app replaces it. The desktop entry `golem-studio.desktop` now opens the app, so an upgrade replaces the old toggle launcher in place. |
| `status --json` | `state`, `since`, `uptime_s`, `port`, `invoke_version`, `golem_studio_version`, `operation` (the start/stop/update/… in progress, from a state file written by `take_lock`), `gpu{name,vram_used_mb,vram_total_mb,util,temp_c,invoke_vram_mb,busy}` (`busy` uses `start`'s thresholds), `queue{pending,in_progress,current_started}` when on, and `failure{exit_code,last_error,at}` after a crash. Plain `status` prints `on`/`off` as before. |
| `queue [--json]` | Queue counts and the current item: `GET /api/v1/queue/default/status` and `/current`. |
| `stop --when-idle` | Waits until nothing is in progress or pending, then stops as now. While it waits it checks a request file, so the next two can reach it without the lock. |
| `stop --cancel-queue` | Cancels everything queued (`PUT …/cancel_all_except_current`), then the running item (`PUT …/i/<id>/cancel`), waits up to 30 s for it to end, then stops. This cancels items rather than deleting them, so Invoke's queue history stays. If a `--when-idle` wait is running, it turns that wait into this. |
| `stop --abort-wait` | Withdraws a waiting `--when-idle` stop ("Don't stop", s7). |
| `update/rollback/uninstall … --when-idle\|--cancel-queue` | Passed through to their internal stop, so every stop the app causes is graceful. |
| `--events` on start, stop, update, rollback, models sync, uninstall | JSON lines on stdout: `step` (with `n`/`of`), `line`, `wait`, `gpu_busy`, `done` (with `exit`). |
| `job run <command…>` / `job list --json` | Runs `golem-studio <command> --events` detached in a transient user unit `golem-studio-job-<id>.service` (`systemd-run --user --collect -p KillMode=process`). Events go to `$XDG_RUNTIME_DIR/golem-studio/jobs/<id>.jsonl` and the exit status to `<id>.exit`. The app starts every change this way, so **quitting or crashing can't interrupt an update or a stop**. A restarted app re-attaches with `job list`. |
| `update --check --json [--quick]` | The whole preview: `current`, `latest`, `published`, `url`, `python{old,new}`, `driver{installed,cuda,needs,ok,text}`, `packages{key[],other[]}`, `notes{sections[{title,items[]}]}` or `null`. `--quick` asks only the GitHub API and skips the lock. |
| `releases --json` | `current` and `previous`: version, source, built date, Python, size, and when the database copy was taken. |
| `verify --json` | One item per check: `{id,status,label,detail}`. Adds a disk-space check and the app's own checks (§8). The plain-text `verify` stays for pasting. |
| `models sync` | Also saves its summary to `~/golem-studio/state/models-sync.json`, with a total count. `models last --json` reads it back. |
| `logs [-n N] [--follow] [--json]` | The service journal. `--json` gives `{t,level,source,msg}`, parsed from Invoke's plain format. |
| `uninstall --plan --json` | What would be removed and kept, with sizes. |
| `uninstall --purge-X --confirm "<phrase>"` | A purge without a terminal; the phrase must match exactly. |
| `open [invoke\|images\|models]` | `xdg-open`, for the app's buttons and menu. |
| `app [--hidden]` | Starts the app (single-instance). The desktop entry runs this. |

**Fix:** `min_driver_for` returns 0 for a CUDA major it doesn't know (a future cu14x), which
passes the driver check. An unknown CUDA major becomes "can't tell", and `update` refuses.

## 6. Closing, quitting, crashing

- **The window's X** hides the window to the tray. The app keeps running and the service is left
  alone. The first time only, the app sends "Golem Studio is still in the tray", and records that in
  `~/golem-studio/config/admin.ini`.
- **Quit** appears only in the tray menu and the app menu (s9), and Ctrl+Q while the window has
  focus. If Invoke is running, a dialog asks (s8): **Stop Invoke and quit** (the default) ·
  **Quit and leave Invoke running** · **Cancel**. "Stop and quit" goes through the graceful stop;
  the app quits once the stop job has started, and the job finishes on its own.
- **Every stop from the app** checks the queue first.
  - If something is generating, s6 offers **Wait for the queue, then stop** (`--when-idle`) or
    **Cancel the queue and stop** (`--cancel-queue`: the image in progress and everything
    queued, so nothing generates by surprise at the next start).
  - s7 shows the wait, with **Cancel the queue and stop** and **Don't stop**.
  - Every one goes through `golem-studio stop`.
- **The app never stops the service as a side effect.**
  - There's no cleanup hook that stops Invoke.
  - SIGTERM (from the installer or uninstaller) just quits the app.
  - Changes run as detached jobs.
  - The service is in its own systemd unit, never in the app's cgroup.
  - Tests kill the app with SIGKILL while Invoke is on and during a job, and check that both carry
    on.
- **Nothing starts at login.** The tray exists only while the app is open.

## 7. Tray and notifications

- **Tray icon** (s18), the golem's head, drawn from the app icon's own shapes (up to 0.7: the owner
  chose variant A, the accent sparkle on Nocturne's dark tile, for the launcher; the tray uses
  the sparkle alone. The golem replaced both in 0.8.0, and the sparkle in the window's title bar and About in 0.8.4):
  - off: grey;
  - starting or stopping: dimmed accent with a spinner badge;
  - on: the icon's colours;
  - crashed: grey with a warning badge.
- **App icon:** `desktop/golem-studio.svg`, installed in `~/golem-studio/share/`; the launcher uses a copy with its checksum in the name, so a desktop never shows a kept older picture. The launcher
  entry and the window (so the task switcher) use it.
- **Clicks:** left-click shows or hides the window; middle-click does nothing. The tooltip gives
  the state, the VRAM and the queue.
- **Tray menu:** the state (greyed out) · Open the studio page · Open the engine (Invoke) · Start/Stop Invoke (while a game is using
  the GPU it reads "Start Invoke anyway…" and opens the window first) · Show Golem Studio · Quit Golem
  Studio…
- **Notifications:** the ones the `golem-studio` commands already send stay as they are. The app adds
  three: "still in the tray" (once), "Invoke stopped unexpectedly" (with Show and Start) and
  "Queue finished — stopping Invoke".

## 8. Install, upgrade, uninstall

- **Repo layout:**
  - `app/golem_studio_admin/`: `main`, `cli`, `jobs`, `tray`, `state`, `instance`;
  - `app/qml/`: `Main.qml`, `Theme.qml`, `components/` (including `TitleBar.qml`), `pages/`;
  - `app/icons/`;
  - `app/requirements.in`, and `lock/admin.txt`.

  `desktop/golem-studio.desktop.in` becomes the app's entry. The installer still carries only this
  repo's files, a few hundred KB more than now.
- **install.sh** gets a new step after the engine:
  1. If the app is running, send it SIGTERM. It's found through its pid file, checked against
     `/proc/<pid>/cmdline`, and signalled with bash's built-in `kill`.
  2. Build `admin/.venv`, only if the hash of `lock/admin.txt` changed.
  3. Copy `app/` into `~/golem-studio/admin/app`.
  4. Fetch Phosphor, verifying its checksum.
  5. Install the desktop entry, which replaces the toggle launcher.
  6. At the end, start the app again if it was running, hidden if it was hidden.

  Engine upgrades, update and rollback never touch the app.
- **uninstall.sh** also sends the app SIGTERM and removes the desktop entry. `~/golem-studio`, with
  the venv, goes as before. Uninstalling from inside the app runs as a detached job, and the app
  quits.
- **`verify` adds:**
  - the app's venv imports PySide6 and loads a QML scene offscreen;
  - Phosphor is present;
  - Google Sans Flex and Code, or their Noto fallbacks, are found (`fc-list` isn't among the
    allowed tools, so the app's Python asks Qt);
  - Plasma's StatusNotifierWatcher is on the session bus (`busctl --user`, part of systemd);
  - whether the app is running.

## 9. Testing

- **bats** covers every change in §5:
  - `fake-invoke-api.py` gains the queue endpoints and a queue that drains over time;
  - new cases for the `systemd-run` and `journalctl` stubs;
  - install, upgrade and uninstall of the app with fake uv, including the toggle launcher being
    replaced;
  - the pid-file signalling.
- **App tests:**
  - **Framework:** stdlib `unittest`, run on the laptop in a dev copy of the admin venv. No new
    dev tools.
  - **What they cover:**
    - mapping `status --json` onto the screen states;
    - the close and quit rules;
    - single-instance handover;
    - re-attaching to a job;
    - every page and state loading in QML offscreen against a fake `golem-studio`, with screenshots
      to compare by eye with s1–s19.
- **e2e (`scripts/e2e-cpu.sh`)** adds:
  - the app installed, and started offscreen;
  - `kill -9` on the app while Invoke is on, after which Invoke is still on;
  - `kill -9` on the app during a job, after which the job finishes;
  - an upgrade while the app is running, after which it's relaunched;
  - uninstall removing it and keeping the data.
- **Laptop, by hand (KDE Wayland):** the tray registering (checked), the frameless window drawing
  without a shadow (checked, so it has the outline).
- **Rig checklist**, for the owner to run and report back:
  - `golem-studio verify`;
  - the title bar: drag the window, snap it to a screen edge, resize it from an edge and a corner,
    double-click to maximise and back, minimise, and see it dim behind another window;
  - the Stream Deck launching the app, and launching it again (it comes forward);
  - the tray and its menu;
  - X closing to the tray, with the notice once;
  - both paths through the quit dialog;
  - stopping during a real 4-image queue, both ways;
  - "Start anyway" with a game running;
  - an update preview.

## 10. Build order

1. **CLI** (§5) + bats.
2. **App skeleton:**
   - `Theme.qml` and the components;
   - the title bar (§3);
   - Overview in all its states;
   - the tray;
   - single instance;
   - the close and quit rules.
3. **Maintenance pages and Logs.**
4. **Installer, desktop entry and verify**, plus e2e.
5. **Docs:**
   - README and SETUP together present the app as the one interface, with the commands as a
     short reference;
   - CLAUDE.md follows the new rules;
   - PLAN.md §16 becomes a summary of this file.
6. **Release golem-studio 0.3.0** as a pre-release, test it on the rig with the checklist, then make
   it a full release.

## 11. Decisions (2026-09-28)

- **Tray only while the app is open.** The owner opens the app to generate and quits it when
  done. Nothing starts at login.
- **Cancel means the whole queue:** the image in progress and the queued ones.
- **The design's custom title bar**, built the way Deckhand and Fleuron build theirs. They're
  Electron, and what carries over is listed in §3.
- **No toggle.** The toggle launcher and `golem-studio toggle` are removed. The Stream Deck launches
  the app.
- **Updates:** checked once when the app starts, for the badge. Never applied without the owner.
- **The app is the one interface.** The commands are the engine, documented briefly for
  troubleshooting.
- **Single instance.** A second launch brings the running window forward.
- **Fonts:** Google Sans Flex and Google Sans Code, falling back to Noto Sans and Noto Sans Mono.
  Phosphor is downloaded at install time with checksums.

## 12. Build status and deviations (2026-09-28)

Built on the laptop, steps 1–5 of §10: the engine commands (§5), the app with every screen, the
tray, single instance and the close/quit rules, and the installer, verify and docs. Tests: 134 bats
tests, 15 app tests (`scripts/test-app.sh`), and the end-to-end test with the app's steps.

Where the build differs from the plan above:
- **The title bar** is built as §3 says: frameless, dragged with startSystemMove() (KWin snaps
  and tiles), double-click maximises, resize edges with startSystemResize(), the 1px outline in
  place of a shadow. Dragging, resizing and snapping are on the rig checklist; they need a person
  at the mouse.
- **"Invoke stopped unexpectedly" has no Start button.** PySide6 can't send the notification
  server's unsigned id over D-Bus (checked 2026-09-28), so notifications go through
  `QSystemTrayIcon.showMessage`: clicking one opens the window, where Start is.
- **Release notes:** sections of GitHub's generated "What's Changed" PR lists are left out of the
  highlights; security sections come first.
- **The laptop address** in the rail footer comes from `ip route` in `status --json`, as `verify`
  already did.
- **The design export gained turn 2** ("Adding models from Downloads"). It's planned separately,
  for the next release: [IMPORT-PLAN.md](IMPORT-PLAN.md).

