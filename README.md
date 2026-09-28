# local-ig

Local image generation on the gaming rig. InvokeAI runs as an on/off service: it runs when you
turn it on, and when you turn it off it leaves no VRAM, RAM or processes behind. You use it in a
browser, on the rig or on the laptop.

> **Status: v0.2.0.** InvokeAI replaces ComfyUI. Proven on the rig and from the laptop on
> 2026-09-28. The design is in [PLAN.md](PLAN.md); progress is in [docs/PROGRESS.md](docs/PROGRESS.md).

To rebuild from scratch after a reformat, see [SETUP.md](SETUP.md).

## Daily use (on the rig)

| Want to… | Do |
|---|---|
| Turn it on or off | Click **local-ig** in the app launcher, press the Stream Deck button, or run `local-ig toggle` |
| Turn it on and open the UI | The launcher does this automatically. From a terminal: `local-ig start --open` |
| Check whether it's running | `local-ig status` prints `on` or `off` (exit code 0 or 1) |
| Turn it off | `local-ig stop`. A notification confirms how much VRAM was freed. |
| Register new model files | Happens by itself at every start. By hand: `local-ig models sync` |
| Find out what a downloaded model is | `local-ig inspect <file.safetensors>` (see [Models](#models-from-civitai-illustrious-and-noobai)) |

- **It won't start while a game is using the GPU.** You get a warning notification instead.
  To start anyway, run `local-ig start --force`.
- **It never starts on its own.** It stays off at boot and at login, and a crash leaves it off.

## Using it from the laptop

Turn it on at the rig, then open **http://10.10.51.45:8188** on the laptop. That address is the
rig's DHCP reservation on the router.

InvokeAI has no login in this setup, so anything on the home network can use it while it's on,
including its model manager. It's off whenever you're not using it.

## Where things live (rig)

| What | Where | Survives reinstall / uninstall? |
|---|---|---|
| Your model files | `~/local-ig-models/` (`checkpoints/`, `loras/`, `vae/`, …) | Yes. Deleted only with `--purge-models` |
| Models downloaded through Invoke | `~/local-ig-models/invoke/` (Invoke manages this folder; don't put files in it yourself) | Yes. Deleted only with `--purge-models` |
| Generated images | `~/Pictures/local-ig/images/` (file names are IDs like `3f2a….png`; thumbnails in `images/thumbnails/`) | Yes. Deleted only with `--purge-images` |
| Images from the ComfyUI days | `~/Pictures/local-ig/` (top level) | Yes. Deleted only with `--purge-images` |
| InvokeAI's settings and database (gallery, boards, model list, workflows) | `~/local-ig-user/invokeai/` (settings file: `invokeai.yaml`) | Yes. Deleted only with `--purge-user` |
| Old ComfyUI settings, workflows and database | `~/local-ig-user/comfyui-legacy/` | Yes. Deleted only with `--purge-user` |
| InvokeAI, Python, venvs | `~/local-ig/` | No. Disposable, rebuilt by install |
| local-ig settings: port, GPU-busy limits | `~/local-ig/config/local-ig.conf` | Survives update and re-install. Removed by uninstall |
| Service unit | `~/.config/systemd/user/local-ig.service` | Removed by uninstall |

The gallery lives in Invoke's database. The image files alone are all still there, but Invoke's
gallery, boards and image details need the database in `~/local-ig-user/invokeai/`, so keep the
two together when you back up.

## Models from Civitai (Illustrious and NoobAI)

**`.safetensors` is only a file format.** A checkpoint, a LoRA and a VAE can all be
`.safetensors`. The file name tells you nothing about what the file is. Two fields on the Civitai
model page tell you what to do with it:

- **Type decides the folder** under `~/local-ig-models/`:

  | Civitai Type | Folder |
  |---|---|
  | Checkpoint | `checkpoints/` |
  | LoRA, LyCORIS, DoRA | `loras/` |
  | Embedding (Textual Inversion) | `embeddings/` |
  | VAE | `vae/` |
  | Upscaler | `upscale_models/` |
  | ControlNet | `controlnet/` |

- **Base Model decides what it works with.** Illustrious and NoobAI are both SDXL-based. NoobAI
  was fine-tuned from Illustrious-XL (early release v0), so most LoRAs made for either one work
  on both. LoRAs for Pony or plain SDXL load fine, but they often work poorly on these models.
  LoRAs for SD 1.5, Flux or anything else don't work at all.

Not sure what a file is? `local-ig inspect <file>` reads the file's header and prints its type,
the folder it belongs in, and whether it's marked as v-prediction:

```
$ local-ig inspect ~/Downloads/someNoobaiMerge_vpred10.safetensors
type:      SDXL checkpoint (Illustrious, NoobAI, Pony and SDXL are all this)
folder:    ~/local-ig-models/checkpoints/
v-pred:    no marker. InvokeAI will treat it as a normal (epsilon) model. …
```

### How your files get into InvokeAI

Your files stay where they are. They're **registered in place**: Invoke records each file's path
and never copies or moves it.

- **Automatic:** every `local-ig start` registers any file in `~/local-ig-models` that Invoke
  doesn't know yet. It runs in the background once Invoke is up, and a notification says what
  it registered. Invoke hashes each new file once, which takes a few seconds per checkpoint.
- **By hand**, while it's running: `local-ig models sync`. It prints what it registered, what
  Invoke already knew, what it couldn't register and why, and which registered files have gone
  missing. It never removes anything.
- **V-pred checkpoints:** files carrying the `v_pred` marker are registered with Prediction Type
  `v_prediction` automatically. See [V-prediction](#v-prediction-noobai-v-pred-checkpoints).

### Adding models later

Either of these works:

1. **Drop the file into the right folder**, e.g. `~/local-ig-models/checkpoints/`, then start
   local-ig. If it's already running, run `local-ig models sync`.
2. **Use Invoke's Model Manager** (the **Models** tab):
   - **Add Model → URL or Local Path.**
     - For a file on the rig, paste its **full path** and tick **In-place install**, so it stays
       where it is. Without the tick, Invoke copies it into its own folder. Invoke doesn't
       understand `~`, so write `/home/<user>/local-ig-models/checkpoints/<file>.safetensors`,
       not `~/local-ig-models/…`.
     - For a download, paste a direct download link. Invoke saves the file in
       `~/local-ig-models/invoke/`.
   - **Scan Folder** lists the models in a folder and installs the ones you pick.
     - Give it the full path, e.g. `/home/<user>/local-ig-models/checkpoints`. `~` isn't
       expanded here either, and the scan finds nothing.
     - Tick **In-place install** here too.
   - **Starter Models** offers Invoke's curated downloads, such as the IP-Adapter needed for
     [reference images](#using-a-reference-image).

**Civitai links:** Invoke has no Civitai integration, so a model *page* link
(`civitai.com/models/…`) doesn't work.
- Use the file's *download* link: right-click the Download button on the page and copy the link.
  It looks like `https://civitai.com/api/download/models/<number>`.
- Civitai needs an API key for most downloads. Create one at civitai.com under **Account
  settings → API Keys**.
- Put the key into `~/local-ig-user/invokeai/invokeai.yaml`: the `remote_api_tokens` lines are
  already there, commented out. Then stop and start local-ig.
- The simplest route is still option 1: download in the browser, then move the file into the
  right folder.

**Deleting** a model in Invoke's Model Manager:
- For your files, it only removes the registration; the file stays in `~/local-ig-models`.
- Only files in Invoke's own folder, `~/local-ig-models/invoke/`, are actually deleted.
- To really remove one of your models, delete it in Invoke, then delete the file. If you delete
  the file first, `local-ig models sync` reports it as missing.

## Your first image

1. **Open Invoke** (`local-ig start --open`, or the launcher) and go to the **Generate** tab.
2. **Pick your checkpoint** in the model picker at the top of the settings panel.
3. **Write a tag prompt** in **Positive Prompt**. See
   [Prompting](#prompting-danbooru-tags-not-sentences).
   - The **Negative Prompt** box is hidden at first. Click the button beside the positive prompt
     to show it.
   - To avoid pasting the same negative every time, save it as a Style Preset, which Invoke's UI
     calls a **Prompt Template** (see
     [Save your standard negative](#save-your-standard-negative-as-a-style-preset)).
4. **Set the size** with **Aspect** / **Width** / **Height**. See [Resolution](#resolution).
5. **Apply the model's recommended settings** (below): **Scheduler**, **Steps**, **CFG Scale**.
6. Click **Invoke**. The image appears in the gallery and is saved under
   `~/Pictures/local-ig/images/`.

### The Civitai page's settings override the defaults

Every checkpoint page lists recommended settings, usually in the description or next to the
sample images. Use those, not Invoke's defaults. Here's where each one goes:

| Civitai setting | Invoke (Generate tab) | Notes |
|---|---|---|
| Sampler + schedule type | **Scheduler** | Invoke combines both into one name. Euler → **Euler**; Euler a → **Euler Ancestral**; DPM++ 2M Karras → **DPM++ 2M Karras**; DPM++ 2M SDE Karras → **DPM++ 2M SDE Karras** |
| Steps | **Steps** | |
| CFG scale | **CFG Scale** | These models want roughly 4–6 |
| CLIP skip | Nothing | See below |
| Resolution | **Aspect** / **Width** / **Height** | See [Resolution](#resolution) |
| VAE | Usually nothing | The VAE is baked into the checkpoint. Only if the page names a separate one: install it and pick it under **VAE** in the advanced settings |
| Hires fix / ADetailer | Skip for now | Those are A1111 extras. Invoke's **Upscaling** tab and the Canvas cover similar ground |

**CLIP skip:** most Illustrious and NoobAI pages say "CLIP skip 2". For SDXL, Invoke always
encodes prompts from the second-to-last CLIP layer, which is what CLIP skip 2 means. So there's
nothing to set. This was checked in InvokeAI 6.14.2's `invocations/compel.py`. Invoke's **CLIP
Skip** slider only affects SD 1.5 models.

For reference, the official model cards give these settings:
- **NoobAI-XL V-Pred 1.0:** Euler only ("other samplers will not work properly"), 28–35 steps,
  CFG 4–5.
- **NoobAI-XL 1.1 (eps):** Euler Ancestral, 25–30 steps, CFG 5–6.
- **Illustrious early release:** Euler Ancestral, 20–28 steps, CFG 5–7.5.

A merge or fine-tune on Civitai may differ, and its page wins.

### V-prediction (NoobAI "v-pred" checkpoints)

NoobAI comes in two kinds: normal **eps** checkpoints and **v-prediction** checkpoints. A v-pred
checkpoint needs its Prediction Type set to `v_prediction`. **Without it, images come out as flat
grey or brown mush.** Illustrious checkpoints are almost always eps; v-pred is mostly a NoobAI
thing, including merges built on NoobAI v-pred.

**InvokeAI never detects v-pred by itself**: 6.14.2 treats every SDXL checkpoint as eps. So:
- **Files with the `v_pred` marker** (`local-ig inspect` says `v-pred: YES`) are registered with
  Prediction Type `v_prediction` by `local-ig models sync`. There's nothing to do. The official
  NoobAI-XL V-Pred 1.0 file has the marker.
- **Files without it** need it set by hand if the Civitai page says v-pred (`V-Pred`, `vpred`,
  `v-prediction` in the name or description). Many merges and fine-tunes lose the marker.
  1. Open the **Models** tab and select the model.
  2. Click **Edit**, set **Prediction Type** to `v_prediction`, then click **Save**.
- **The symptom** that something is wrong: grey, washed-out images on a model that should be
  colourful.

Also for v-pred models: NoobAI v-pred was trained with "zero terminal SNR", which Invoke doesn't
apply. Invoke's own code suggests compensating with **CFG Rescale Multiplier 0.7**, in the
Generate tab's advanced settings. Use the page's scheduler, which for NoobAI v-pred is **Euler**
with CFG around 4–5. Don't set `v_prediction` on eps checkpoints; that produces garbage.

### Prompting: Danbooru tags, not sentences

Illustrious and NoobAI were trained on Danbooru-tagged images, so they respond to **comma-separated
tags**, not prose. Write what you'd see in a Danbooru tag list: subject count, character features,
pose, clothing, setting, lighting, medium.

Worked example. Descriptive idea:
> *A lone swordswoman with long silver hair stands on a cliff at night, seen from behind, looking
> out over a ruined city under a full moon. Dark, moody, painted look.*

As tags:
```
masterpiece, best quality, newest, absurdres, highres, safe,
1girl, solo, long hair, grey hair, from behind, standing, holding sword, katana, cloak,
floating hair, wind, cliff, night, night sky, full moon, moonlight, ruins, city, scenery,
wide shot, dark, backlighting, oil painting \(medium\)
```

How the prose became tags:
- **"a lone swordswoman"** became `1girl, solo, holding sword, katana`. Count and subject tags
  come first.
- **"silver hair"** became `grey hair`. Danbooru folds "silver hair" into `grey hair`, so that's
  the tag the model learned.
- **"looking out over a city"** became `from behind, wide shot, city, scenery`. Describe what's
  visible, not the story.
- **"dark, moody"** became `dark, night, moonlight, backlighting`. "Moody" isn't a tag; the
  lighting tags produce the mood.
- **"painted look"** became `oil painting \(medium\)`. Tags with brackets must be escaped as `\(`
  `\)`, because in Invoke plain `( )` groups words for weighting.
- **The first line is quality, date and rating tags.** That exact prefix comes from the NoobAI
  card. For Illustrious, `masterpiece, best quality` plus the quality tags the page lists is
  typical.

Typical **Negative Prompt**, from the official NoobAI card. Remember it's hidden until you click
the button beside the positive prompt:
```
nsfw, worst quality, old, early, low quality, lowres, signature, username, logo, bad hands,
mutated hands, mammal, anthro, furry, ambiguous form, feral, semi-anthro
```

The Illustrious (early release) card uses: `worst quality, comic, multiple views, bad quality, low
quality, lowres, displeasing, very displeasing, bad anatomy, bad hands, scan artifacts,
monochrome, greyscale, signature, twitter username, jpeg artifacts, 2koma, 4koma, guro, extra
digits, fewer digits`. Drop `monochrome, greyscale` if you want a dark, desaturated look.

#### Save your standard negative as a Style Preset

Invoke's UI calls style presets **Prompt Templates**. A template adds its text to the prompts you
type, so a template holding only a negative prompt saves pasting it every time.

1. Open the prompt template picker (**Choose Prompt Template**) above the prompt box, then click
   **Create Prompt Template**.
2. Give it a **Name**, for example "NoobAI negative".
3. Leave its **Positive Prompt** empty. With no placeholder, a template's text is appended to
   yours, so an empty one adds nothing.
4. Paste the negative above into its **Negative Prompt**, and save.
5. Select the template before generating. Its negative is added to every image.

Templates live in Invoke's database in `~/local-ig-user/invokeai/`, so they survive updates.
Make one per model family if their cards differ, e.g. one for NoobAI and one for Illustrious.

More prompting tips:
- **Emphasis uses Invoke's syntax, not A1111's.**
  - `moonlight+` or `(full moon)1.3` strengthens a tag; `cloak-` or `(cloak)0.7` weakens it.
  - Stay within about 0.7–1.4.
  - The A1111 form `(full moon:1.3)`, seen on many Civitai pages, doesn't work in Invoke:
    rewrite it as `(full moon)1.3`.
- **Artist and character tags** work if the model knows them. Use `artist:name`, the NoobAI style
  seen on its card, or just the name.
- **LoRAs** go in the **LoRAs** section of the Generate tab. Pick one, then set its weight;
  start with what the page suggests, often 0.6–1.0. Put its trigger words from the Civitai page
  in the positive prompt.
- Check spelling against Danbooru itself: search the tag at danbooru.donmai.us. If a tag has no
  results there, the model probably doesn't know it.

### Resolution

These models were trained on images of about 1 megapixel (around 1024×1024) in a set of fixed
shapes. Stay on these shapes:

| Shape | Size (W×H) |
|---|---|
| Square | 1024×1024 |
| Portrait | 896×1152, 832×1216 (NoobAI's default), 768×1344 |
| Landscape | 1152×896, 1216×832 |
| **Wide, about 16:9** | **1344×768**. This is the trained widescreen shape (7:4). For exactly 16:9, use 1360×768 or 1280×720 |

- Width and height must be multiples of 8. Multiples of 64 match the training shapes best.
- **Much wider or larger sizes repeat subjects.** At 2048×576 or 2688×768 you get two girls,
  extra heads, or the same tower twice, because the model fills each ~1024-pixel region as if it
  were a whole picture. That's why you extend an image sideways on the Canvas instead (below),
  and why the planned ultrawide wallpapers (PLAN.md §12) will be made that way too.
- Some newer Illustrious versions claim good results up to about 1536 pixels. Try it only if the
  page says so.

### Using a reference image

A reference image steers a new image's style or layout from a picture, without copying it. For
SDXL this uses an IP-Adapter model.

1. **One-time setup:** in the **Models** tab, open **Starter Models** and install **Standard
   Reference (IP Adapter ViT-H)**. It pulls in the image encoder it needs. It's saved in
   `~/local-ig-models/invoke/`.
2. **Add the reference:**
   - In the Generate tab, add a **Global Reference Image** and drop an image onto it, from the
     gallery or from your files.
   - Or right-click an image in the gallery and choose **Use as Reference Image**.
3. **Choose what it passes on** with **Mode**:
   - **Style and Composition:** colours, textures and layout.
   - **Style (Simple)**, **(Strong)** or **(Precise):** style only. Precise also keeps the
     reference's subject out.
   - **Composition Only:** layout, not style.
4. Set its **weight**. Around 0.5–0.8 blends it with your prompt; 1.0 follows the reference
   closely. Then click **Invoke**.

For even closer style matching there's **Precise Reference (IP Adapter Plus ViT-H)** in Starter
Models too.

### Extending an image sideways (outpainting on the Canvas)

This keeps a 16:9 picture's subject intact while adding more scene at the sides:

1. In the gallery, right-click your image and choose **New Canvas from Image**. This opens the
   **Canvas** tab with the image as a layer.
2. Press **C** for the **Bbox tool**. The bbox is the frame Invoke will generate into.
3. **Drag the bbox wider** so it covers the image plus empty space on one or both sides. For
   example, 1344 px wide becomes about 2000 px, which is 1344 plus roughly 330 on each side.
   Keep some of the original inside the bbox; that's what the new part matches.
4. Keep the same model, prompt and settings, and click **Invoke**.
   - Invoke fills the empty area first with the **LaMa** infill (the default **Infill
     Method**), then generates over it to match the picture.
   - It scales large bboxes down to about 1 megapixel to generate, then back up (**Scale Before
     Processing**). That keeps wide frames from repeating subjects.
5. If you get several attempts, pick the best one in the staging bar that appears under the
   canvas. Repeat to widen further; smaller steps look more natural than one huge one.
6. **Save Canvas to Gallery** (right-click the canvas) saves the whole widened picture to
   `~/Pictures/local-ig/images/`.

PatchMatch, the other common infill, is turned off here because building it needs OpenCV
installed system-wide. LaMa works well for outpainting.

## Install, update, uninstall

Each GitHub release has exactly one file, **`local-ig-install-<version>.sh`**: a small
self-extracting installer containing this repo's files. Download it from the release page in the
browser on the rig (the repo is private, so be logged in to GitHub). The same commands are in
the release notes, next to the download.

| To… | Run |
|---|---|
| **Install**, or **upgrade** an existing install (including a 0.1.x ComfyUI install) | `bash ~/Downloads/local-ig-install-0.2.0.sh` |
| **Update InvokeAI** to its newest release (no new installer needed) | `local-ig update` |
| Undo the last InvokeAI update or upgrade | `local-ig rollback` |
| **Uninstall** (keeps models, images, Invoke's settings and database, and the old ComfyUI data) | `local-ig uninstall`, or `bash ~/Downloads/local-ig-install-0.2.0.sh --uninstall` |
| Also delete models / images / settings | add `--purge-models`, `--purge-images`, `--purge-user` (each asks you to type a confirmation) |
| Check a downloaded installer isn't damaged | `bash ~/Downloads/local-ig-install-0.2.0.sh --check` |

**`--purge-user`** deletes all of `~/local-ig-user/`: InvokeAI's settings and database (gallery,
boards, model list, workflows) **and the old ComfyUI data in `~/local-ig-user/comfyui-legacy/`**.
Your image files and model files are separate and stay unless you purge those too.

**Installing** sets up the InvokeAI version this release was tested with (6.14.2). It downloads:
- uv, from its public GitHub release, checked against the checksum in `versions.env`.
- Python 3.12, through uv, which checks its own built-in checksums.
- InvokeAI and its Python packages, several GB the first time. The versions come from **Invoke's
  own lock file** for that release (the same set Invoke's launcher installs, with torch 2.7.1 for
  CUDA 12.8), and every package is checked against its hash. The InvokeAI package's hash is the
  one PyPI publishes.

It's safe to re-run, and it removes its temporary files afterwards. It checks its own contents
against a SHA-256 checksum first, and refuses if the download is damaged. It needs NVIDIA driver
570 or newer; the rig has 595.99.

**Upgrading** means running a newer installer over an existing install. There's no uninstall
first, and this includes future versions such as the admin app.
- If the service is running, it stops it first and starts it again at the end.
- It updates local-ig's own files and never touches your config, models, images, workflows or
  settings.
- If the installer's tested InvokeAI is newer than yours, it's built next to the current one,
  smoke-tested and switched to. The previous one is kept for `local-ig rollback`.
- It never downgrades a newer InvokeAI that `local-ig update` installed.

**Upgrading from 0.1.x (ComfyUI)** happens the same way, in place:
1. It installs and tests InvokeAI, and switches only if that passes.
2. It removes the ComfyUI engine: its releases, Python 3.13, and its model-paths, input and temp
   files.
3. It moves ComfyUI's settings, workflows and database to `~/local-ig-user/comfyui-legacy/`,
   where they're kept.
4. Your models and ComfyUI images stay where they are. The old images aren't in Invoke's gallery;
   drag them in if you want them there.
5. The next start registers your models with Invoke.

There's no rollback to ComfyUI.

**`local-ig update`** moves to InvokeAI's newest release between installers:
1. It asks GitHub for the latest release. If you're already on it, it stops there.
2. It fetches that release's **own lock file** from Invoke, the set Invoke tested and its launcher
   installs, and the InvokeAI package's hash from PyPI.
3. **It shows what would change**, then asks before doing anything:
   - the InvokeAI version, release date and link;
   - the Python version;
   - a **driver check**: whether the rig's NVIDIA driver can run the new PyTorch CUDA build.
     Nobara's drivers lag a little behind, and if the driver is too old, the update isn't
     offered;
   - every package that changes.

   `local-ig update --check` shows the preview and stops; `--yes` applies without asking.
4. It builds the new version next to the running one and smoke-tests it on a spare port. It
   switches only if the test passes, stopping InvokeAI briefly if it's running and starting it
   again afterwards.
5. Invoke upgrades its database the first time a new version starts, so local-ig backs the
   database up first. The previous version stays installed: `local-ig rollback` switches back and
   restores that backup. Images made after the update keep their files, but the restored gallery
   won't list them.

## Troubleshooting

- Logs: `journalctl --user -u local-ig -e`
- Is anything still on the GPU? `nvidia-smi`. After `local-ig stop` it should show no python process.
- Full self-check: `local-ig verify`
- It says "GPU busy" but no game is running: check `nvidia-smi`. The limits are
  `GPU_MAX_VRAM_MB` and `GPU_MAX_UTIL` in `local-ig.conf`.
- A model doesn't show up in Invoke: run `local-ig models sync` and read what it says. Check the
  file is in the right folder with `local-ig inspect`.
- Grey or brown mush from a NoobAI model: see [V-prediction](#v-prediction-noobai-v-pred-checkpoints).
- Stopping while Invoke is generating: `local-ig stop --when-idle` waits until its queue is empty;
  `local-ig stop --cancel-queue` cancels the image in progress and everything queued first (Invoke
  would otherwise run queued images at its next start). Plain `stop` doesn't wait.
- Machine-readable output, used by the coming admin app: `local-ig status --json`, `queue --json`,
  `update --check --json`, `releases --json`, `verify --json`, `models last --json`,
  `logs --json`, and `uninstall --plan --json`. `--events` turns a long command's output into JSON
  lines, and `local-ig job run <command>` runs one detached, so it finishes even if the app closes.
- InvokeAI's own settings live in `~/local-ig-user/invokeai/invokeai.yaml`; after editing, stop and
  start local-ig. The host, port, image folder and Invoke's models folder are set by local-ig, so
  changing those there has no effect. The port is `PORT` in `~/local-ig/config/local-ig.conf`.

## Versions

InvokeAI 6.14.2 with PyTorch 2.7.1 for CUDA 12.8 (from Invoke's own lock), Python 3.12 managed
by uv. The exact pins are in `versions.env` and `lock/`.
