# golem-studio progress (handoff)

Last updated 2027-01-01 (0.9.0 passed on the host; 0.9.1 passed too; 0.10.0 is out; 0.11.0 is out; 0.12.0 is out; 0.13.0 is out; 0.14.0 is out; 0.14.1 is out; 0.14.2 is out; 0.14.3 is out; 0.15.0 passed on the host; 0.15.1 is built). The host is the computer that runs Golem Studio. Up to 0.5.0 the
project had another name; older entries below use the new one throughout. The full design is in [PLAN.md](../PLAN.md); how
to use it is in [README.md](../README.md) and its guides in this folder (STUDIO, FIRST-IMAGE, MODELS,
TROUBLESHOOTING, COMMANDS); installing and rebuilding are in [SETUP.md](../SETUP.md). Working rules
are in [CLAUDE.md](../CLAUDE.md).

## Done

**v0.2.0, released 2026-09-28: InvokeAI replaced ComfyUI.**
- **Engine:** InvokeAI 6.14.2, Python 3.12, and torch 2.7.1+cu128 from Invoke's own `uv.lock`.
- **Service:** a systemd user service on port 8188 over the LAN, never started at boot.
  `golem-studio start/stop/toggle/status/verify` all work, as does the desktop launcher.
- **Models:** `golem-studio models sync` registers the files in `~/golem-studio-models` in place, setting
  v-pred where the file has the marker. It also runs in the background after every start.
- **Updates:** `golem-studio update` uses each release's own lock, with a driver check in the
  preview. The database is backed up before each switch, and `rollback` restores it.
- **Installer:** one small self-extracting file, `golem-studio-install-<v>.sh`. It installs, upgrades
  in place (0.1.x ComfyUI installs are migrated, with their data moved to
  `~/golem-studio-user/comfyui-legacy/`), and uninstalls with `--uninstall`, keeping your data.
- **Tests:** 88 bats tests. `scripts/e2e-cpu.sh` covers the real 0.1.2 → 0.2 migration, in-place
  model registration, update, rollback and uninstall, on CPU torch.

## Proven on the host (2026-09-28)

- Host: RTX 4090, driver 595.99.02, KDE Plasma.
- v0.2.0 passes on the host, and from another computer.
- VRAM:
  - **1,773 MiB** before start;
  - **9,752 MiB** with a model loaded, of which Invoke's process used 7,676 MiB;
  - **1,766 MiB** after `golem-studio stop`, with the process gone. Stop releases everything.
- Doc fixes from the host, already applied:
  - Invoke's Scan Folder and Local Path need full paths, because they don't expand `~`.
  - The Negative Prompt box is hidden behind a button, and a Prompt Template can hold a standard
    negative.

## The admin app: Golem Studio (0.3.0, built 2026-09-28)

Plan and decisions: [ADMIN-PLAN.md](ADMIN-PLAN.md); design: [design/admin/](../design/admin/MOCKUPS.md)
(the export's artboards 1a–1l and the derived states s1–s19).
- **Engine:** `status --json`, the queue and graceful stops (`--when-idle`, `--cancel-queue`),
  `--events`, detached jobs (`job run`), the update preview as JSON with Invoke's release notes,
  `releases`, `verify --json`, `logs --json`, `open`, `app`, and uninstall plans and confirmations.
  `toggle` is gone.
- **App:** PySide6 + QML in `~/golem-studio/admin`, every screen of the design, the tray, single
  instance, the close and quit rules. It only runs `golem-studio` commands.
- **Installer:** installs, upgrades (closing and reopening a running app) and removes it.
- **Tests:** 134 bats tests, 15 app tests offscreen, the end-to-end test with the app.

## Next

1. ✅ **The title bar**, approved and built: frameless, KWin moves, snaps and resizes it; KWin
   draws no shadow for it (checked), so it has a 1px outline.
2. ✅ **0.3.0 passed the host checklist** (ADMIN-PLAN.md §9) on 2026-09-28 with nothing broken, and
   is a full release (https://github.com/juicetheforce/golem-studio/releases/tag/v0.3.0). Verify on
   the host: service static and active, torch 2.7.1+cu128 on the RTX 4090 (driver 595.99.02), the
   app loading with Google Sans Flex/Code and Phosphor, the tray host present, the LAN address
   answering, 5 models registered.
3. ✅ **Model import** (turn 2 of the design), built 2026-09-28 with the maintainer's
   answers to [IMPORT-PLAN.md](IMPORT-PLAN.md) §5: Not these, no pickle formats (listed as
   skipped), previews and metadata move with their model. `models scan/import/dismiss`, the Add
   models dialog, the Overview's Downloads line, the Models page as 2a. Deviations and its host
   checks: IMPORT-PLAN.md §6. In **0.4.0**.
4. ✅ **Docs restructured:** README is a ~100-line front page; the detail moved, nothing dropped,
   into docs/FIRST-IMAGE.md, docs/MODELS.md, docs/TROUBLESHOOTING.md, docs/COMMANDS.md (internal
   appendix) and SETUP.md (install, upgrade, update, uninstall). The installer ships the four
   guides to `~/golem-studio/docs`. CLAUDE.md's docs rule covers them all. In 0.4.0.
5. ✅ **App icon:** the maintainer chose variant A of three (the design's sparkle in the accent on
   Nocturne's dark tile, with an accent outline so it holds on dark panels): `desktop/golem-studio.svg`
   for the launcher and the window. The tray draws the same path, filled: accent gradient on,
   grey off. In 0.4.0.
6. ✅ **0.4.0 passed its host checks** (IMPORT-PLAN.md §6) on 2026-09-28 and is a full release
   (https://github.com/juicetheforce/golem-studio/releases/tag/v0.4.0). The launcher showed the new
   icon only after a restart (Plasma's cache). Whether Invoke shows a moved preview was answered
   from Invoke 6.14.2's code: for LoRAs only, from `<name>.png/.jpg/.jpeg/.webp` (not
   `.preview.png`), with `<name>.json` giving the description and trigger phrases; MODELS.md says
   so.

## Later

- Ultrawide wallpapers (PLAN.md §12), reworked as an InvokeAI Canvas procedure.

## Where the next session picks up

- ✅ **0.6.0 (Golem Studio, InvokeAI 7)** passed on the host 2026-12-29: installed clean, started in 7.7 s,
  made a picture with a starter model, stopped in 1.4 s with no Invoke process left, Verify clean.
  - 0.5.0 never installed on the host: uv's `--torch-backend` took triton 3.7.1 from PyTorch's index,
    which has a different file under that version than PyPI, so its hash didn't match Invoke's lock.
    `sync_lock` in `lib/release.sh` now names the indexes itself, and `scripts/check-lock.sh`
    installs the real CUDA set before every release.
  - InvokeAI 7 turns accounts on by default; the unit keeps them off.
  - The rename is complete and there's no upgrade path from the old name, on purpose.
  - The mockup PNGs in design/admin/mockups still show the old name.
- **0.7.0: the studio page** with three buttons (New concept, Show her back, Make her walk; PLAN.md
  §17), built 2026-12-29. Its graphs were accepted by a real InvokeAI 7.0.1 but have never drawn
  anything: that needs the host. Its host check: get the models (about 72 GB), try each button, note
  the times and any failed tile, and compare the results with Midjourney's. Carry on if the back
  views are clearly better.
  - Not in it, on purpose: a Build room, 3D, sliders beyond these controls, dragging points, marking
    an area, style training.
- **0.8.0: the one-picture screen** (PLAN.md §18), built 2026-12-29 after 0.7.0's host test and a comparison
  of ten models there. It replaces the three buttons. Its model settings drew well on the host, but the new
  graphs haven't drawn anything. Its host check: change one part, fix one face, make a new picture and take it
  to 4K, download it to another computer. **Passed 2026-12-29:** good results, and the 4K works really well.
  The maintainer's findings became 0.8.1.
- **0.8.2** (0.8.1 plus one fix: tries and pictures always open whole, not zoomed in on the change), built 2026-12-29 from that test: **How many** (1 to 16), **Make it 4K** and **Download** in the
  right panel, **New picture** as the first option, **Keep** in place of "Use this one" (kept pictures come
  first in the strip), no left column, and **Variety**. The tries of a set looked nearly the same (same pose,
  faces that differed only in light), because these models draw much the same picture from the same words
  whatever the seed. So each try now gets a pose, camera, head turn and so on of its
  own from the lists in `web/variety.js`, chosen by its seed. The starting request no longer fixes the
  pose and camera. Not checked on a graphics card: how far each model follows those directions. Its host
  check: a set of new pictures and a set of faces, at the default Variety and at the most.
- **0.8.3**, built 2026-12-29: an **Erase the painted area** button (the maintainer tried removing something in 0.8.0 and it worked well), and picture stacks and the family row (`web/stacks.js`), because edits were hard to
  find in one long row. It reads what was saved with each picture, so older ones are grouped too. Next: a test of
  clicking the picture to zoom to a part (PLAN.md §18), then one update button for everything (0.9.0).
  This version also replaces the redraw slider with three choices, and asks for a face to keep its sex and age at the
  highest Variety (0.8.2 mostly drew men there); that needs checking on the host.
- **0.8.4**, built 2026-12-30: the golem in the app's title bar and About, in place of the sparkle. The launcher's
  icon file has its checksum in its name, so the taskbar and the app launcher pick up a changed icon.
  From the maintainer's 0.8.3 test: **Keep its shape** changed nothing, because FLUX.3 counts its start in noise and got a
  number meant as a share of the work (`fluxStart` in `web/recipes.js`); stacks spread out in their row instead of
  opening in the editor; the family row is right under the editor; and there is an Edit history on the right side.
  Passed on the host 2026-12-30, except that the app launcher kept showing the old icon.
- **0.8.5**, built 2026-12-30: **Pick a piece** in Change a part, because painting takes time and careful
  dragging: a loose box or a click, and InvokeAI's own `segment_anything` step (SAM 2.1 large)
  finds the edges. It replaces the click-to-zoom idea, which the wheel zoom made pointless. "Rub out" is now
  "Unpaint". The installer puts the launcher entry in place with a move, so KDE notices a new icon.
  On the host 2026-12-30: useful, but it grabbed far too much; boxes around hair went better. The launcher icon is
  still to be confirmed.
- **0.8.6**, built 2026-12-30, from that test: a progress bar for the download (InvokeAI reports it only as
  socket.io events, so `downloads()` in `web/base.js` listens to those while it runs); our own picking step
  (`lib/studio_pick.py`), because InvokeAI's merges the model's three guesses into the biggest; **Smaller**, **Bigger**
  and a click to leave a spot out; **Reference picture** as the top choice under Style in New picture; and explanations
  behind a "?" instead of lines of text. The picking model was tried for real, on a CPU, on a full-size picture.
  To check on the host: picks on armour, and how near **Copy closely** stays to its reference.
- **0.8.7**, built 2026-12-30, from a mockup the maintainer approved: a home page and separate projects, before 3D adds many
  more files. `web/boards.js` has the projects (each is a board of InvokeAI's), `web/home.js` draws the home page, and
  `lib/studio_server.py` answers `/studio/size` (from 0.9.0 also the models and the program). To check on the host: everything from before is in the first project.
- **0.9.0**, built 2026-12-30, from the plan agreed on 2026-12-29: one Update button (PLAN.md §8). The installer now
  builds and tests before it stops anything, which also helps upgrades by hand. To check on the host: install it by hand
  while the app is open and InvokeAI is on; then the release after it is the first real press of the button.
  **Passed on the host 2026-12-30.**
  It also makes the large picture on Home a slideshow of all projects (the maintainer's idea, 2026-12-30).
- **At the end:** a wiki stored with the tool, with "Learn more" in each "?".
- **0.9.1**, built 2026-12-30: the public docs, the app's labels and the installer's messages no longer describe one
  particular setup. The installer prints the real network address (`lan_ip`, now in `lib/common.sh`). To check on the
  host: update to it with the Update button, its first real press.
- **0.10.0**, built 2026-12-30: **Matching views** (`web/matching.js`, `web/fixes.js`, the steps and words in
  `web/recipes.js`), from a mockup the maintainer approved, and InvokeAI 7.0.2 (the same packages as 7.0.1). The order and
  words come from test pictures on the host: the back alone from the front (4 of 4 usable), both sides in one picture from the
  front and back (3 of 4 clean), the plain body as one sheet of four. Naming what is on the character's left and right, and where
  that is in each view, stopped the armour from changing sides (8 of 8 backs). Redrawing one figure only works when the old one
  is taken out first (0 of 4, then 4 of 4). Known: a view can come out up to 3% taller than the front, so the 3D step has to scale them.
  Left out until it's tried: doing the same small fix on the other views by itself. To check on the host: a whole character from start to finish.
- **0.11.0**, built 2027-01-01: the **Body** step (PLAN.md §19) and the new icon. To check on the host: the plain views of a real
  character, from the check to the GLB opened in another program.
- **0.12.0**, built 2027-01-01, from a mockup the maintainer approved: tasks inside projects (PLAN.md §18). Trying 0.11.0 with a second
  character added three things: numbers on the steps and a guide, because nothing said what comes next; requests and labels that go
  with any character; and words that stay with their task. To check on the host: group the projects that are there, and look that every
  picture came along; then a new character all the way from one picture to an approved body.
- **0.13.0**, built 2027-01-01, from a mockup the maintainer approved with changes: four stages with their own steps, each opening when the one
  before it is done; Make or add and Edit as separate steps; a way back in every step; and boxes that say what to write in them (PLAN.md §18). The maintainer's
  test on the host stopped at the back view: it started by itself, four tries were the same, and it couldn't follow a picture of the back.
- **0.14.0**, built 2027-01-02, from those findings (PLAN.md §18): stages with the names studios use; a turnaround that follows the person's own
  pictures, one picture at a time; an Edit that really changes the painted part (22 drawings on the host); Keep on the picture; a way back to
  tries that are still being drawn. To check on the host: a back view with a picture of the back, **Redraw** with words, **Side views**, and then all the
  way to an approved body. On the host the back view with a picture of the back came out very well, also with words for **Redraw**.
- **0.14.1**, built 2027-01-02: on the host both side views faced the same way, because the words never said which way they should. Now they do (8 drawings on the
  host, 12 figures out of 12 right), and **Turn one around** mirrors one that doesn't (PLAN.md §18). To check on the host: **Side views**, and then
  **Body turnaround**, whose words changed the same way and haven't drawn anything yet.
- **0.14.2**, built 2027-01-02: the blank mannequin came out as a woman in a body suit for a man, because the words asked for the suit and never said whose body it
  is. New words and a choice (6 drawings on the host, all right; PLAN.md §18). To check on the host: the new **Blank mannequin**, its **Body turnaround**, and a
  woman with long hair, which hasn't been drawn with these words yet. Change it, Remove it and Erase the painted area also hide the old part from the model now,
  which drew it again every time (12 drawings on the host, the old part gone in all of them). To check on the host: **Remove it** on a part of a plain body.
- **0.14.3**, built 2027-01-02: Base mesh & rig lost heads, shoulders and parts of the arms when it cut the views out, called a good front wrong, and made bodies that
  were too slim. The cut-out, the choice of the best fit and the check are new, tried on 23 real sheets on the host (PLAN.md §19). Also, Back in Turnaround and Body
  reference goes to the step before instead of staying in the same one. **The whole workflow was tested with it, 2027-01-01:** it works and is quick. Missing in Shape it: control
  over the chest, forearms and legs, and a body that stands like the drawing.
- **0.15.0**, built 2027-01-02: muscles with a slider each, Definition, joints to drag and a pose that goes into the GLB, a finer mesh, shoulders that rise with a raised
  arm, a panel that scrolls by itself, and the parts in a dropdown (PLAN.md §19). Passed on the host: the same character again, from **Shape it** to the GLB.
- **0.15.1**, built 2027-01-02: **Choose a body** keeps its full width when you come back from **Shape it**. To check on the host: just that.
- **0.16.0**, built 2027-01-02: 86 helper bones, the **Rig** step, moves in the GLB, nipples for men, and the elbow and navel smoothed (PLAN.md §19). Opened in Godot 4.8: its skin
  is 2 mm off the page at most. To check on the host: a finished character in every test pose, then its GLB in Godot.
- **0.17.0**, built 2027-01-02, from a plan the maintainer agreed to: a computer without a desktop, with everything by command (PLAN.md §20). To check on the host:
  the update, that the app works as before, and `golem-studio models sets`. Not tried anywhere: drawing on a server with an NVIDIA card.
- **0.18.0**, built 2027-01-02, from a mockup the maintainer approved: a new task asks what to create, and a weapon or prop has its own Turnaround and the High poly stage
  (PLAN.md §21). To check on the host: whether the models draw a good **Isolate**, **Side view** and **Front and top** (nothing was really drawn yet), and a real GLB from
  **First model** to the download, opened in Godot.
- Next for a weapon or prop: low poly and baking, textures (how they should look isn't decided), and where it's held. Other kinds (creature, armor, building or
  scenery, vehicle or machine, icon or 2D art) get a card once their steps work.
- Later, whenever it's convenient: custom style presets that can use any installed model.
- Open idea for the maintainer: on import, name a LoRA's `<name>.preview.png`
  `<name>.png` when that name is free, so Invoke picks it up as the thumbnail. Next phase in the
  plan: ultrawide wallpapers (PLAN.md §12).
- Dev on the development machine: `scripts/test-app.sh` builds `.venv-admin`; `app/tests/fake_golem_studio.py
  --write <dir>` gives scenarios for looking at every screen (SETUP.md, "Developing").

