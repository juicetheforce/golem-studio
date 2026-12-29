# Your first image in Invoke

From **Start** in the Golem Studio app to a finished picture, with Illustrious and NoobAI checkpoints:
the Civitai settings, prompting in tags, sizes, reference images and widening a picture. Back to
the [README](../README.md). Getting models in is in [MODELS.md](MODELS.md).

## The steps

1. **Open Invoke** (**Start**, then **Open the engine** in the app or on the studio page) and go to the **Generate** tab.
2. **Pick your checkpoint** in the model picker at the top of the settings panel. If it isn't
   there, add it with the app's **Add models** ([MODELS.md](MODELS.md#adding-models-with-the-app)).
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
   `~/Pictures/golem-studio/images/`.

## The Civitai page's settings override the defaults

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
nothing to set. This was checked in InvokeAI 7.0.1's `invocations/text_encoder/compel.py`. Invoke's **CLIP
Skip** slider only affects SD 1.5 models.

For reference, the official model cards give these settings:
- **NoobAI-XL V-Pred 1.0:** Euler only ("other samplers will not work properly"), 28–35 steps,
  CFG 4–5.
- **NoobAI-XL 1.1 (eps):** Euler Ancestral, 25–30 steps, CFG 5–6.
- **Illustrious early release:** Euler Ancestral, 20–28 steps, CFG 5–7.5.

A merge or fine-tune on Civitai may differ, and its page wins.

**NoobAI v-pred checkpoints** also need their Prediction Type right, or images come out as grey or
brown mush: see [V-prediction](MODELS.md#v-prediction-noobai-v-pred-checkpoints).

## Prompting: Danbooru tags, not sentences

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

### Save your standard negative as a Style Preset

Invoke's UI calls style presets **Prompt Templates**. A template adds its text to the prompts you
type, so a template holding only a negative prompt saves pasting it every time.

1. Open the prompt template picker (**Choose Prompt Template**) above the prompt box, then click
   **Create Prompt Template**.
2. Give it a **Name**, for example "NoobAI negative".
3. Leave its **Positive Prompt** empty. With no placeholder, a template's text is appended to
   yours, so an empty one adds nothing.
4. Paste the negative above into its **Negative Prompt**, and save.
5. Select the template before generating. Its negative is added to every image.

Templates live in Invoke's database in `~/golem-studio-user/invokeai/`, so they survive updates.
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

## Resolution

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
  and why the planned ultrawide wallpapers ([PLAN.md](../PLAN.md) §12) will be made that way too.
- Some newer Illustrious versions claim good results up to about 1536 pixels. Try it only if the
  page says so.

## Using a reference image

A reference image steers a new image's style or layout from a picture, without copying it. For
SDXL this uses an IP-Adapter model.

1. **One-time setup:** in the **Models** tab, open **Starter Models** and install **Standard
   Reference (IP Adapter ViT-H)**. It pulls in the image encoder it needs. It's saved in
   `~/golem-studio-models/invoke/`.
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

## Extending an image sideways (outpainting on the Canvas)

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
   `~/Pictures/golem-studio/images/`.

PatchMatch, the other common infill, is turned off here because building it needs OpenCV
installed system-wide. LaMa works well for outpainting.
