# Models: Civitai, folders, v-pred, adding them

How to tell what a downloaded model is, where it goes, how it gets into InvokeAI, and the one
setting Invoke never gets right by itself (v-pred). Back to the [README](../README.md).

## What a Civitai download is (Illustrious and NoobAI)

**`.safetensors` is only a file format.** A checkpoint, a LoRA and a VAE can all be
`.safetensors`. The file name tells you nothing about what the file is. Two fields on the Civitai
model page tell you what to do with it:

- **Type decides the folder** under `~/golem-studio-models/`:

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

You rarely need to work this out yourself: the app's **Add models** reads each file and suggests
the folder (below). To check one file from a terminal, `golem-studio inspect <file>` reads its header
and prints its type, the folder it belongs in, and whether it's marked as v-prediction:

```
$ golem-studio inspect ~/Downloads/someNoobaiMerge_vpred10.safetensors
type:      SDXL checkpoint (Illustrious, NoobAI, Pony and SDXL are all this)
folder:    ~/golem-studio-models/checkpoints/
v-pred:    no marker. InvokeAI will treat it as a normal (epsilon) model. …
```

It recognises checkpoints (SDXL, SD 1.x, FLUX, SD3), LoRAs, embeddings, VAEs, upscalers,
ControlNets and text encoders, and `.gguf` files by the architecture they declare. It reads only
the header, so it's instant even on a 7 GB file.

## Adding models with the app

Download from Civitai in the browser as usual, into `~/Downloads`. Then:

- **When you open Golem Studio** with model files waiting in Downloads, the Overview shows a quiet line
  under the gauges: "2 model files in Downloads · **Add…**". Nothing pops up.
  - **Not these** on that line stops offering those files. They're remembered by name, size and
    date, so a new download with the same name is offered again.
- **Maintenance → Models → Add models** opens the same dialog. You can also **drop files**
  anywhere on the Models page, e.g. from Dolphin, or use **Choose more** in the dialog to pick
  files from anywhere. Files you pick or drop are always listed, even ones you chose Not these for.

The dialog lists each file with:
- what it is ("LoRA · SDXL", "Checkpoint · SDXL · v-pred") and the folder it will go to;
- a **folder menu** to change that: Checkpoints, LoRAs, VAEs, Embeddings, Upscalers, then the
  other folders under `~/golem-studio-models`. A file golem-studio can't identify starts on **Choose a
  folder…**, and **Add** stays disabled until you pick one or untick the file;
- its size.

It also shows what it won't add, and why:
- **Already there:** a file with the same name anywhere under `~/golem-studio-models`, or the same
  file under another name (same size and the same SHA-256). It can't be ticked. Nothing is ever
  overwritten.
- **Never offered:** `.ckpt`, `.pt`, `.pth` and `.bin` files. They're Python pickles, which can
  run code when they're loaded, so golem-studio doesn't open, move or add them; it lists them with the
  reason. Only `.safetensors` (and `.gguf`) are added.
- **Not yet:** a download still in progress (`.part`, `.crdownload`, or Firefox's empty
  placeholder beside its `.part` file), and a file changed in the last 30 seconds. They're offered
  the next time you open the dialog.

**Move** (the default) or **Copy**:
- **Move** takes the files out of Downloads. On the same drive it's a rename, so it's instant.
  Onto another drive, each file is copied under a hidden name, checked against the original
  (SHA-256), and only then put in place and the original removed. If the check fails, the copy is
  deleted and the original stays.
- **Copy** does the same copy and check, and leaves the originals where they are.
- The line under it gives the real numbers: "15.2 GB · moves within the drive, instantly", or
  "15.2 GB to copy · 38.0 GB free". It refuses files that wouldn't fit.

**A model's preview image and metadata go with it:** files beside it with the same base name,
such as `<name>.preview.png`, `<name>.png`/`.jpg`/`.jpeg`/`.webp`, `<name>.civitai.info`,
`<name>.json`, `<name>.yaml` and `<name>.txt`. One whose name is already taken in the target
folder stays where it is.

What Invoke does with them (checked in InvokeAI 7.0.1's code): **for LoRAs only**, when it
registers the file, it makes `<name>.png`, `.jpg`, `.jpeg` or `.webp` the model's thumbnail and
reads `<name>.json` for its description and trigger phrases. It doesn't read
`<name>.preview.png`, and it ignores these files for checkpoints and everything else. It reads
them once, at registration. To give a LoRA a thumbnail, save its image beside it as `<name>.png`
before adding it, e.g. `detail.png` next to `detail.safetensors`; for any model, **Edit** in
Invoke's Models tab takes an image too.

**Add** runs in the background, like the app's other jobs: the dialog shows each file's progress
and result, and closing it (or the app) doesn't stop it. Then:
- **If InvokeAI is running**, a model sync runs straight away, so the models are in Invoke's
  picker without a restart. The Models page shows what it registered.
- **If it's off**, the next start registers them.

## How your files get into InvokeAI

Your files stay where they are. They're **registered in place**: Invoke records each file's path
and never copies or moves it.

- **Automatic:** every start registers any file in `~/golem-studio-models` that Invoke doesn't know
  yet. It runs in the background once Invoke is up, and a notification says what it registered.
  Invoke hashes each new file once, which takes a few seconds per checkpoint. Adding models with
  the app runs the same sync.
- **By hand**, while it's running: **Maintenance → Models → Sync now**. The Models page shows how
  many models Invoke has of each kind, what the last sync registered, what it couldn't register
  and why, and which registered files have gone missing. It never removes anything.
- **Files Invoke can't identify** count as failed, with the reason, at every sync until you fix
  them. Invoke itself lists them as "unknown" without an error, but can't use them. What to do:
  [TROUBLESHOOTING.md](TROUBLESHOOTING.md#common-problems).
- **V-pred checkpoints:** files carrying the `v_pred` marker are registered with Prediction Type
  `v_prediction` automatically. See [V-prediction](#v-prediction-noobai-v-pred-checkpoints).

## Other ways to add models

1. **Put the file into the right folder yourself**, e.g. `~/golem-studio-models/checkpoints/`, then
   start InvokeAI. If it's already running: **Maintenance → Models → Sync now**.
2. **Use Invoke's Model Manager** (the **Models** tab):
   - **Add Model → URL or Local Path.**
     - For a file on the computer that runs it, paste its **full path** and tick **In-place install**, so it stays
       where it is. Without the tick, Invoke copies it into its own folder. Invoke doesn't
       understand `~`, so write `/home/<user>/golem-studio-models/checkpoints/<file>.safetensors`,
       not `~/golem-studio-models/…`.
     - For a download, paste a direct download link. Invoke saves the file in
       `~/golem-studio-models/invoke/`.
   - **Scan Folder** lists the models in a folder and installs the ones you pick.
     - Give it the full path, e.g. `/home/<user>/golem-studio-models/checkpoints`. `~` isn't
       expanded here either, and the scan finds nothing.
     - Tick **In-place install** here too.
   - The studio page's own models are downloaded from its **Models** window ([STUDIO.md](STUDIO.md)).
   - **Starter Models** offers Invoke's curated downloads, such as the IP-Adapter needed for
     [reference images](FIRST-IMAGE.md#using-a-reference-image).

**Civitai links:** Invoke has no Civitai integration, so a model *page* link
(`civitai.com/models/…`) doesn't work.
- Use the file's *download* link: right-click the Download button on the page and copy the link.
  It looks like `https://civitai.com/api/download/models/<number>`.
- Civitai needs an API key for most downloads. Create one at civitai.com under **Account
  settings → API Keys**.
- Put the key into `~/golem-studio-user/invokeai/invokeai.yaml`: the `remote_api_tokens` lines are
  already there, commented out. Then stop and start InvokeAI.
- The simplest route is still to download in the browser and use **Add models**.

## Deleting a model

Deleting a model in Invoke's Model Manager:
- For your files, it only removes the registration; the file stays in `~/golem-studio-models`.
- Only files in Invoke's own folder, `~/golem-studio-models/invoke/`, are actually deleted. That's why
  golem-studio never adds anything to that folder.
- To really remove one of your models, delete it in Invoke, then delete the file. If you delete
  the file first, the Models page reports it as missing.

## V-prediction (NoobAI "v-pred" checkpoints)

NoobAI comes in two kinds: normal **eps** checkpoints and **v-prediction** checkpoints. A v-pred
checkpoint needs its Prediction Type set to `v_prediction`. **Without it, images come out as flat
grey or brown mush.** Illustrious checkpoints are almost always eps; v-pred is mostly a NoobAI
thing, including merges built on NoobAI v-pred.

**InvokeAI never detects v-pred by itself**: 6.14.2 treats every SDXL checkpoint as eps. So:
- **Files with the `v_pred` marker** (the Add models dialog shows **v-pred**, and `golem-studio
  inspect` says `v-pred: YES`) are registered with Prediction Type `v_prediction` by the model
  sync. There's nothing to do. The official NoobAI-XL V-Pred 1.0 file has the marker.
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
