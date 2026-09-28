# local-ig

Local image generation on the gaming rig. ComfyUI runs as an on/off service: it runs when you
turn it on, and when you turn it off it leaves no VRAM, RAM or processes behind.

> **Status: v0.1.2 pre-release.** Tested on the laptop; not yet run on the rig. The design is
> in [PLAN.md](PLAN.md).

To rebuild from scratch after a reformat, see [SETUP.md](SETUP.md).

## Daily use (on the rig)

| Want to… | Do |
|---|---|
| Turn it on or off | Click **local-ig** in the app launcher, press the Stream Deck button, or run `local-ig toggle` |
| Turn it on and open the UI | The launcher does this automatically. From a terminal: `local-ig start --open` |
| Check whether it's running | `local-ig status` prints `on` or `off` (exit code 0 or 1) |
| Turn it off | `local-ig stop`. A notification confirms how much VRAM was freed. |
| Find out what a downloaded model is | `local-ig inspect <file.safetensors>` (see [Models](#models-from-civitai-illustrious-and-noobai)) |

- **It won't start while a game is using the GPU.** You get a warning notification instead.
  To start anyway, run `local-ig start --force`.
- **It never starts on its own.** It stays off at boot and at login, and a crash leaves it off.

## Using it from the laptop

Turn it on at the rig, then open **http://10.10.51.45:8188** on the laptop. That address is the
rig's DHCP reservation on the router.

ComfyUI has no login, so anything on the home network can use it while it's on. It's off
whenever you're not using it.

## Where things live (rig)

| What | Where | Survives reinstall / uninstall? |
|---|---|---|
| Models | `~/local-ig-models/` (checkpoints, loras, vae, upscale_models, …) | Yes. Deleted only with `--purge-models` |
| Generated images | `~/Pictures/local-ig/` | Yes. Deleted only with `--purge-images` |
| ComfyUI, Python, venvs | `~/local-ig/` | No. Disposable, rebuilt by install |
| Settings and saved workflows | `~/local-ig-user/` | Yes. Deleted only with `--purge-user` |
| Config: port, GPU-busy limits, extra ComfyUI flags | `~/local-ig/config/local-ig.conf` | Survives update and re-install. Removed by uninstall |
| Service unit | `~/.config/systemd/user/local-ig.service` | Removed by uninstall |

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
v-pred:    no marker. ComfyUI will treat it as a normal (eps) model. …
```

New files show up in ComfyUI's model lists after you press **R** in the browser tab or reload
the page. There's no need to restart ComfyUI.

## Your first image

These are single-file checkpoints: the model, text encoders and VAE are all in one file. Start
from ComfyUI's standard SDXL workflow:

1. Open the templates browser and pick **Image → "SDXL1.0: Text to Image (Simple)"**. It's the
   `image_sdxl_simple` template bundled with v0.37.0, and it chains **Load Checkpoint → two CLIP
   Text Encode boxes (positive and negative) → KSampler → VAE Decode → Save Image**, with an
   **Empty Latent Image** setting the size. It will say `sd_xl_base_1.0.safetensors` is missing;
   ignore that. Don't download it.
2. In **Load Checkpoint**, pick your Illustrious or NoobAI checkpoint.
3. Apply the model's recommended settings (below), write a tag prompt (below), and click **Run**.
   Images are saved to `~/Pictures/local-ig/`.
4. Save the workflow (**Workflow → Save**) once it works. Saved workflows live in
   `~/local-ig-user/` and survive updates and reinstalls.

### The Civitai page's settings override the template

Every checkpoint page lists recommended settings, usually in the description or next to the
sample images. Use those, not the template's defaults. Here's where each one goes:

| Civitai setting | ComfyUI node → field | Notes |
|---|---|---|
| Sampler | **KSampler → sampler_name** | Euler = `euler`, Euler a = `euler_ancestral`, DPM++ 2M = `dpmpp_2m`, DPM++ 2M SDE = `dpmpp_2m_sde` |
| Schedule type (e.g. "Karras") | **KSampler → scheduler** | A1111 names like "DPM++ 2M **Karras**" are two settings here: sampler `dpmpp_2m` + scheduler `karras`. No suffix → `normal` |
| Steps | **KSampler → steps** | |
| CFG scale | **KSampler → cfg** | The template's default of 7 is too high for most of these models; they want roughly 4–6 |
| CLIP skip | Usually nothing | See below |
| Resolution | **Empty Latent Image → width / height** | See [Resolution](#resolution) |
| VAE | Usually nothing | The VAE is baked into the checkpoint. Only if the page names a separate one: add **Load VAE** and connect it to **VAE Decode** |
| Hires fix / ADetailer | Skip for now | Those are A1111 extras; ComfyUI does them with extra nodes |

**CLIP skip:** most Illustrious and NoobAI pages say "CLIP skip 2". For SDXL models, ComfyUI
already uses the second-to-last CLIP layer by default, which is what CLIP skip 2 means (checked in
v0.37.0's `comfy/sdxl_clip.py`). So you don't need anything. Don't add a **CLIP Set Last Layer**
node with its default of `-1`: that switches to the *last* layer, which is CLIP skip 1. If a page
really wants CLIP skip 1, that node at `-1` is how you get it.

For reference, the official NoobAI cards give these settings:
- **NoobAI-XL V-Pred 1.0:** Euler only ("other samplers will not work properly"), 28–35 steps,
  CFG 4–5.
- **NoobAI-XL 1.1 (eps):** Euler a, 25–30 steps, CFG 5–6.
- **Illustrious early release:** Euler a, 20–28 steps, CFG 5–7.5.

A merge or fine-tune on Civitai may differ, and its page wins.

### V-prediction (NoobAI "v-pred" checkpoints)

NoobAI comes in two kinds: normal **eps** checkpoints and **v-prediction** checkpoints. A v-pred
checkpoint needs a different sampling setup. **Without it, images come out as flat grey or brown
mush.** Illustrious checkpoints are almost always eps; v-pred is mostly a NoobAI thing, and
merges built on NoobAI v-pred.

How to tell whether a checkpoint is v-pred:
- **The Civitai page:** the name, version name or file name says `V-Pred`, `vpred` or
  `v-prediction`, and the description says so, usually with a warning about settings.
- **The file:** run `local-ig inspect <file>`.
  - `v-pred: YES` means the file carries the `v_pred` marker, and ComfyUI v0.37.0 configures v-pred
    (and zsnr, if the file also has the `ztsnr` marker) **by itself**. You don't need anything. The
    official NoobAI-XL V-Pred 1.0 file has both markers.
  - `no marker` means ComfyUI will treat it as eps. Many Civitai merges and fine-tunes lose the
    marker. If the page says v-pred, you have to set it yourself, as below.
- **The symptom:** grey, washed-out images on a model that should be colourful.

The fix, verified against v0.37.0's `comfy_extras/nodes_model_advanced.py`:
1. Double-click the canvas and search for **`ModelSamplingDiscrete`**.
2. Wire **Load Checkpoint → MODEL** into it, and connect its **MODEL** output to **KSampler →
   model**.
3. Set **sampling = `v_prediction`**.
4. Set **zsnr = `true`** for NoobAI v-pred models, which are trained with zero terminal SNR.
   `zsnr` is an *advanced* input; if the node only shows `sampling`, expand its advanced inputs.
5. Use the page's sampler. For NoobAI v-pred that's `euler`, CFG around 4–5.

Optional: if v-pred images look over-contrasted or burnt, add **`RescaleCFG`** (multiplier 0.7)
between `ModelSamplingDiscrete` and the KSampler. Don't add `ModelSamplingDiscrete` to eps
checkpoints; `v_prediction` on an eps model produces garbage.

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
  `\)`, because in ComfyUI plain `( )` means *emphasis*.
- **The first line is quality, date and rating tags.** That exact prefix comes from the NoobAI
  card. For Illustrious, `masterpiece, best quality` plus the quality tags the page lists is
typical.

Typical negative prompt (the second CLIP Text Encode box), from the official NoobAI card:
```
nsfw, worst quality, old, early, low quality, lowres, signature, username, logo, bad hands,
mutated hands, mammal, anthro, furry, ambiguous form, feral, semi-anthro
```

The Illustrious (early release) card uses: `worst quality, comic, multiple views, bad quality, low
quality, lowres, displeasing, very displeasing, bad anatomy, bad hands, scan artifacts,
monochrome, greyscale, signature, twitter username, jpeg artifacts, 2koma, 4koma, guro, extra
digits, fewer digits`. Drop `monochrome, greyscale` if you want a dark, desaturated look.

More prompting tips:
- **Emphasis:** `(full moon:1.3)` strengthens a tag and `(cloak:0.7)` weakens it. Stay within
  about 0.7–1.4.
- **Artist and character tags** work if the model knows them. Use `artist:name`, the NoobAI style
  seen on its card, or just the name.
- **A LoRA's trigger words** from its Civitai page go in the positive prompt. To use a LoRA, add
  **Load LoRA (Model and CLIP)** after Load Checkpoint and connect both its MODEL and CLIP
  outputs onward. Start with the strength the page suggests, often 0.6–1.0.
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

- Width and height must be multiples of 8 (ComfyUI enforces this). Multiples of 64 match the
  training shapes best.
- **Much wider or larger sizes repeat subjects.** At 2048×576 or 2688×768 you get two girls,
  extra heads, or the same tower twice, because the model fills each ~1024-pixel region as if it
  were a whole picture. That's why the ultrawide wallpaper workflow (PLAN.md §12) makes a normal
  16:9 image first and then *extends it sideways* by outpainting, instead of generating 32:9
  directly.
- Some newer Illustrious versions claim good results up to about 1536 pixels. Try it only if the
  page says so.

## Install, update, uninstall

Each GitHub release has exactly one file, **`local-ig-install-<version>.sh`**: a small
self-extracting installer containing this repo's files. Download it from the release page in the
browser on the rig (the repo is private, so be logged in to GitHub). The same commands are in
the release notes, next to the download.

| To… | Run |
|---|---|
| **Install**, or **upgrade** an existing install to a newer local-ig | `bash ~/Downloads/local-ig-install-0.1.2.sh` |
| **Update ComfyUI** to its newest release (no new installer needed) | `local-ig update` |
| Undo the last ComfyUI update or upgrade | `local-ig rollback` |
| **Uninstall** (keeps models, images, workflows and settings) | `local-ig uninstall`, or `bash ~/Downloads/local-ig-install-0.1.2.sh --uninstall` |
| Also delete models / images / workflows and settings | add `--purge-models`, `--purge-images`, `--purge-user` (each asks you to type a confirmation) |
| Check a downloaded installer isn't damaged | `bash ~/Downloads/local-ig-install-0.1.2.sh --check` |

**Installing** sets up the ComfyUI version this release was tested with (v0.37.0). It downloads
three things:
- ComfyUI's source and uv from their public GitHub releases, checksum-verified against the values
  in `versions.env`.
- Python 3.13 through uv, which checks its own built-in checksums.
- The Python packages from the release's lock file, with hashes (PyPI and download.pytorch.org;
  several GB the first time).

It's safe to re-run, and it removes its temporary files afterwards. It checks its own contents
against a SHA-256 checksum first, and refuses if the download is damaged.

**Upgrading** means running a newer installer over an existing install. There's no uninstall
first, and this includes future versions such as a UI.
- If ComfyUI is running, it stops it first and starts it again at the end.
- It updates local-ig's own files and never touches your config, models, images, workflows or
  settings.
- If the installer's tested ComfyUI is newer than yours, it's built next to the current one,
  smoke-tested and switched to. The previous one is kept for `local-ig rollback`.
- It never downgrades a newer ComfyUI that `local-ig update` installed.

**`local-ig update`** moves to ComfyUI's newest release between installers:
1. It asks GitHub for the latest release. If you're already on it, it stops there.
2. It resolves that release's Python packages fresh, not from the lock. PyTorch is the newest
   version that's at least two weeks old, as ComfyUI's README recommends.
3. **It shows what would change** (ComfyUI version, release date and link, every package that
   changes) and asks before doing anything. `local-ig update --check` shows the preview and
   stops; `--yes` applies without asking.
4. It builds the new version next to the running one and smoke-tests it on a spare port. It
   switches only if the test passes, stopping ComfyUI briefly if it's running and starting it
   again afterwards.
5. The previous version stays installed: `local-ig rollback` switches back.

GitHub publishes no checksums for ComfyUI's source archives, so an update's download can't be
verified. The preview shows its sha256 for the record.

## Troubleshooting

- Logs: `journalctl --user -u local-ig -e`
- Is anything still on the GPU? `nvidia-smi`. After `local-ig stop` it should show no python process.
- Full self-check: `local-ig verify`
- It says "GPU busy" but no game is running: check `nvidia-smi`. The limits are
  `GPU_MAX_VRAM_MB` and `GPU_MAX_UTIL` in `local-ig.conf`.
- Extra ComfyUI flags go in `EXTRA_ARGS="…"` in `local-ig.conf`. Then `local-ig stop` and
  `local-ig start`.

## Versions

ComfyUI v0.37.0, PyTorch 2.14.0 (CUDA 13.0 wheels), Python 3.13 managed by uv. The exact pins
are in `versions.env`.
