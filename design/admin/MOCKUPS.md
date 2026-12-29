# Mockup index

Screenshots are in `mockups/<id>.png` (2x scale). The rendered HTML for each artboard is in `markup/<id>.html`, the component CSS is in `mockup.css`, and the design values are in `TOKENS.md`. The original Claude Design export lives on the laptop in `~/local-ai-generator-admin-ui/`; the design itself is `project/Golem Studio Admin.dc.html`, and `project/Golem Studio Admin.html` is the self-contained bundle to open in a browser. The export isn't copied into this repo.

Quoted text is the designer's own description of each artboard. The icons are Phosphor (regular weight), the design's icon set.

## Turn 1: Golem Studio — service admin, four main-screen directions + maintenance states

> Assumptions: Linux desktop window (KDE Plasma, client-side decorations), resizable; cards shown at 860×560. Household user, so the opening view answers only "is it on, is it busy, take me to Invoke". Maintenance is its own page, never on the front. Live numbers are placeholders (RTX 4070, 12 GB). Codebase folder wasn't readable from here — copy and naming follow the brief.

### 1a — Status card

![1a](mockups/1a.png)

"1a Status card — one card, two bars, log tucked away"

### 1b — Side rail (the home screen)

![1b](mockups/1b.png)

"1b Side rail — arcs for VRAM/GPU, log as a quiet stream"

### 1c — Launcher

![1c](mockups/1c.png)

"1c Launcher — Open Invoke is the screen; everything else is a footnote"

### 1d — Console

![1d](mockups/1d.png)

"1d Console — status strip on top, live graph, log always visible"

> Maintenance states — drawn in the 1a chrome; they port to any direction

### 1e — Maintenance: update available

![1e](mockups/1e.png)

"1e Maintenance page · update available, preview before apply"

### 1f — Update in progress

![1f](mockups/1f.png)

"1f Update in progress — steps, one live line, nothing else"

### 1g — Rollback

![1g](mockups/1g.png)

"1g Rollback — restore points as a short list"

### 1h — Verify

![1h](mockups/1h.png)

"1h Verify — results in plain language, one line per check"

### 1i — Models sync

![1i](mockups/1i.png)

"1i Models sync — summary first, list on demand"

### 1j — Uninstall

![1j](mockups/1j.png)

"1j Uninstall — keep-my-data on by default, typed confirmation"

### 1k — Log view expanded

![1k](mockups/1k.png)

"1k Log view expanded — filter, follow, copy; the status stays in the header"

### 1l — Stopped after an error

![1l](mockups/1l.png)

"1l Stopped after an error — what happened, what to do, in that order"

The export ends with the designer's suggestions for a next turn:

> Try next: "make 1c the main screen and redo the states in its chrome" · "add a system-tray popover version of 1a" · "show the update-finished and rollback-confirm dialogs" · "make it interactive"

## Turn 2: Adding models from Downloads — riff on 1i

Added to the export later on 2026-09-28. The plan for it is [docs/IMPORT-PLAN.md](../../docs/IMPORT-PLAN.md); it
changes the dialog in places (move or copy instead of "delete the originals", real folders under
`~/golem-studio-models`, duplicate detection). Built 2026-09-28; IMPORT-PLAN.md §6 lists where the
build differs.

### 2a — Models page with Add models

![2a](mockups/2a.png)

"2a Models page — "Add models" next to Sync; files can also be dropped anywhere on the page"

### 2b — Add models dialog

![2b](mockups/2b.png)

"2b Add models — type guessed per file, correctable; copies into the matching synced folder, then syncs"

The export ends turn 2 with the designer's suggestions:

> Try next: "show the copy-in-progress state of 2b" · "make Add models a split button with Checkpoint / LoRA / VAE choices" · "add a per-folder view listing all 14 models"

## How the owner chose to use these (2026-09-28)

- **1b (side rail) is the home screen**, borrowing 1d's status line (Invoke version, GPU, uptime).
- **Maintenance is a page inside 1b's rail**, with Updates, Verify, Models and Rollback inside it (and Uninstall), instead of 1e's top tabs.
- **The numbers in the mockups are placeholders** (RTX 4070, 12 GB, Invoke 5.4.x, port 9090, 127.0.0.1). The app shows real values: RTX 4090, 24 GB, the installed Invoke version, port 8188 on 0.0.0.0.
- **Update screen:** shows the driver check from `golem-studio update`'s preview; release-notes bullets only if golem-studio can actually get them, otherwise the version and package changes.
- **States the export doesn't draw** (Off, starting, stopping, game-using-GPU with Start anyway, tray icon and menu, notifications, quit dialog) are derived from 1b's style. They're below, under "Derived states".
- **Mockups are a guide, not a spec** (standing rule, CLAUDE.md): as close as is practical in
  layout, hierarchy, spacing, colour and feel; every value in them is a placeholder, and the app
  always shows real ones; where Qt Quick can't match something exactly, the nearest good
  equivalent, noted.
- **Fonts:** Google Sans Flex for UI text and Google Sans Code for the log and numbers (both installed on the rig), falling back to Noto Sans and Noto Sans Mono. The mockups are drawn in Inter, the export's font; the sizes and weights in `TOKENS.md` still apply.
- **Title bar:** the design's own, built the way Deckhand and Fleuron build theirs (see `docs/ADMIN-PLAN.md` §3).
- **The app is the one interface.** The toggle launcher and `golem-studio toggle` are gone; the Stream Deck launches the app like any other desktop app.

## Derived states (drawn 2026-09-28, for review)

Drawn from 1b in the export's Nocturne style: `states/<id>.png` (2x), source `states/states.html`, rendered with `node design/admin/states/render.mjs`. Values are real where known: RTX 4090, 24 GB, Invoke 6.14.2, port 8188, and the VRAM figures from the rig test. Log lines and future versions are illustrative.

### s1 — Home · running

![s1](states/s1.png)

1b with 1d's status line (Invoke version, GPU, uptime) and real values. The rail footer carries the laptop address instead of the GPU, which moved into the status line.

### s2 — Home · off

![s2](states/s2.png)

Start is the one action; Open Invoke is disabled. The gauges show what the desktop and other apps use.

### s3 — Home · starting

![s3](states/s3.png)

Shown while `golem-studio start` waits for Invoke to answer. No Stop: the start holds golem-studio's lock until Invoke answers or times out.

### s4 — Home · stopping

![s4](states/s4.png)

Through `golem-studio stop`; the VRAM gauge falls as the driver frees memory.

### s5 — Home · off, a game is using the GPU

![s5](states/s5.png)

Same thresholds as `golem-studio start`. Start becomes "Start anyway" (`start --force`).

### s6 — Stop while generating

![s6](states/s6.png)

Asks before stopping: wait for the queue, or cancel the queue (the image in progress and the queued ones; Invoke would otherwise run queued items at its next start).

### s7 — Waiting for the queue

![s7](states/s7.png)

Still running, visibly on its way out; "Cancel the queue and stop" stops sooner, "Don't stop" withdraws the request.

### s8 — Quit while Invoke is running

![s8](states/s8.png)

From the tray menu or the app menu only; the window's X never quits.

### s9 — App menu

![s9](states/s9.png)

The brand in the title bar opens it; Quit lives here and in the tray menu.

### s10 — Stopped unexpectedly

![s10](states/s10.png)

1l in 1b's chrome. The reason is the last error line from the journal, not a guess.

### s11 — Maintenance → Updates: preview

![s11](states/s11.png)

Maintenance expands in the rail (no top tabs). The driver check from `golem-studio update`'s preview comes first. Release-note bullets appear because GitHub's release API returns the notes; package changes are always shown.

### s12 — Maintenance → Updates: driver too old

![s12](states/s12.png)

Update is disabled and the page says why. The driver numbers are hypothetical; the rig's 595.99 passes every current CUDA build.

### s13 — Maintenance → Updates: applying

![s13](states/s13.png)

The real steps of `golem-studio update`. It runs detached from the app, so closing the window or a crash doesn't interrupt it.

### s14 — Maintenance → Rollback

![s14](states/s14.png)

golem-studio keeps one earlier version. The database caveat (newer images drop out of the gallery) is spelled out.

### s15 — Maintenance → Verify

![s15](states/s15.png)

`golem-studio verify` as a checklist, with the raw report to copy and paste back.

### s16 — Maintenance → Models

![s16](states/s16.png)

What `models sync` really reports. It never removes anything, so "file missing" replaces the export's "removed".

### s17 — Maintenance → Uninstall

![s17](states/s17.png)

Keeps everything by default. Each purge takes the CLI's own typed phrase.

### s18 — Tray icon and menu

![s18](states/s18.png)

The icon is the app's; Plasma draws the menu and tooltip (Breeze), not Nocturne.

### s19 — Notifications

![s19](states/s19.png)

Plasma draws them. The app sends three of its own; the rest come from the golem-studio commands it runs.
