// What each button needs and does: its models, its sizes, and the InvokeAI graph it runs.
// No page code here, so the graphs can be checked against a real InvokeAI (tests/check-graphs.mjs).

const HF = "https://huggingface.co/";

// Names and sources are InvokeAI 7.0.1's own starter models, so ones installed there count too.
export const MODELS = {
  krea: {
    name: "Krea-2 Turbo (int8)", gb: 13.5, base: "krea-2", type: "main",
    source: HF + "Comfy-Org/Krea-2/resolve/1171f4dc7e325bf3734586942e737872506c73e1/diffusion_models/krea2_turbo_int8_convrot.safetensors",
  },
  qwenVae: {
    name: "Qwen Image VAE", gb: 0.25, base: "qwen-image", type: "vae",
    source: "Qwen/Qwen-Image-Edit-2511::vae/diffusion_pytorch_model.safetensors",
  },
  qwenText: {
    name: "Qwen3-VL 4B Encoder (Diffusers)", gb: 8.9, base: "any", type: "qwen3_vl_encoder",
    source: "Qwen/Qwen3-VL-4B-Instruct",
  },
  flux: {
    name: "FLUX.3 Klein (int8)", gb: 5.8, base: "flux3", type: "main", gated: true,
    // Not a web link: InvokeAI sends the saved Hugging Face sign-in only for repo::file sources.
    source: "black-forest-labs/flux-3-image-klein-comfy::diffusion_models/flux3-image-klein-int8-convrot.safetensors",
  },
  fluxHelper: {
    name: "FLUX.3 Prompt Upsampler (int8)", gb: 9.7, base: "any", type: "text_llm", gated: true,
    source: "black-forest-labs/flux-3-image-klein-comfy::text_encoders/qwen3.5_9b_flux3_prompt_upsampler_int8_convrot.safetensors",
  },
  fluxVae: {
    name: "FLUX.2 VAE", gb: 0.35, base: "flux2", type: "vae",
    source: "black-forest-labs/FLUX.2-klein-4B::vae",
  },
  wanHigh: {
    name: "Wan 2.2 I2V A14B High Noise (Q8_0)", gb: 15.4, base: "wan", type: "main",
    source: HF + "QuantStack/Wan2.2-I2V-A14B-GGUF/resolve/main/HighNoise/Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf",
  },
  wanLow: {
    name: "Wan 2.2 I2V A14B Low Noise (Q8_0)", gb: 15.4, base: "wan", type: "main",
    source: HF + "QuantStack/Wan2.2-I2V-A14B-GGUF/resolve/main/LowNoise/Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf",
  },
  wanVae: {
    name: "Wan 2.2 A14B VAE", gb: 0.25, base: "wan", type: "vae",
    source: "Wan-AI/Wan2.2-T2V-A14B-Diffusers::vae/diffusion_pytorch_model.safetensors",
  },
  wanText: {
    name: "Wan T5 Encoder (UMT5-XXL)", gb: 11.4, base: "any", type: "wan_t5_encoder",
    source: "Wan-AI/Wan2.2-T2V-A14B-Diffusers::text_encoder+tokenizer",
  },
  wanFastHigh: {
    name: "Wan 2.2 I2V Lightning High Noise (4-step, V1)", gb: 0.6, base: "wan", type: "lora",
    source: HF + "lightx2v/Wan2.2-Lightning/resolve/main/Wan2.2-I2V-A14B-4steps-lora-rank64-Seko-V1/high_noise_model.safetensors",
  },
  wanFastLow: {
    name: "Wan 2.2 I2V Lightning Low Noise (4-step, V1)", gb: 0.6, base: "wan", type: "lora",
    source: HF + "lightx2v/Wan2.2-Lightning/resolve/main/Wan2.2-I2V-A14B-4steps-lora-rank64-Seko-V1/low_noise_model.safetensors",
  },
};

export const FLUX_LICENCE_PAGE = HF + "black-forest-labs/flux-3-image-klein-comfy";

// About one megapixel each, every side a multiple of 16.
export const SHAPES = {
  tall: { label: "Tall", w: 768, h: 1344 },
  portrait: { label: "Portrait", w: 896, h: 1152 },
  square: { label: "Square", w: 1024, h: 1024 },
  landscape: { label: "Landscape", w: 1152, h: 896 },
  wide: { label: "Wide", w: 1344, h: 768 },
};

export const MAX_REFS = 10;     // what FLUX.3 takes
export const MAX_SEED = 2147483647;
const CLIP_FRAMES = 81;         // Wan's own clip length: 5 seconds at 16 pictures a second
const CLIP_FPS = 16;

const to16 = (n) => Math.max(16, Math.round(n / 16) * 16);

/** About one megapixel in the proportions of a w × h picture. */
export function sameShape(w, h) {
  const k = Math.sqrt((1024 * 1024) / (w * h));
  return { w: to16(w * k), h: to16(h * k) };
}

/** The clip size: the picture's proportions with the short side at 480 or 720. */
export function clipSize(w, h, short) {
  const k = short / Math.min(w, h);
  return { w: to16(w * k), h: to16(h * k) };
}

/** `count` seeds from `first`, wrapping at the highest one. */
export function seedsFrom(first, count) {
  return Array.from({ length: count }, (_, i) => (first + i) % (MAX_SEED + 1));
}

/** "picture 2" in the prompt becomes the name FLUX.3 knows that reference by. */
export function namePictures(prompt, count) {
  return prompt.replace(/\bpicture\s+(\d+)\b/gi, (all, n) => (+n >= 1 && +n <= count ? `<ref_image_${n - 1}>` : all));
}

const field = (m) => ({ key: m.key, hash: m.hash, name: m.name, base: m.base, type: m.type });

class Graph {
  constructor() { this.nodes = {}; this.edges = []; }
  add(id, type, inputs = {}) {
    this.nodes[id] = { id, type, is_intermediate: true, use_cache: true, ...inputs };
    return id;
  }
  link(from, output, to, input) {
    this.edges.push({ source: { node_id: from, field: output }, destination: { node_id: to, field: input } });
  }
  /** The node that saves the result: on the button's board, with the settings that made it. */
  save(type, boardId, settings, inputs = {}) {
    this.add("settings", "core_metadata", { seed: 0, ...settings });
    this.add("result", type, { is_intermediate: false, use_cache: false, board: { board_id: boardId }, ...inputs });
    this.link("settings", "metadata", "result", "metadata");
  }
}

// s: the controls' values. m: installed models by the keys of `needs`. board: where results go.
export const RECIPES = {
  concept: {
    title: "New concept",
    makes: "Four pictures in the style of one you choose",
    action: "Make four pictures",
    count: 4,
    media: "images",
    needs: ["krea", "qwenVae", "qwenText"],
    prompt: "Full-body concept art of a battle-worn knight, an adult woman aged 32, standing calmly and holding a long glaive. "
      + "Sculpted pale-gold and silver plate armour over dark cloth. Long silver hair swept straight back from a bare forehead. "
      + "A wide, empty place with a plain blue-grey sky and wet, reflective ground. Soft daylight, clean and smooth digital painting.",
    build(s, m, board) {
      const { w, h } = SHAPES[s.shape];
      const g = new Graph();
      g.add("model", "krea2_model_loader", { model: field(m.krea), vae_model: field(m.qwenVae), qwen3_vl_encoder_model: field(m.qwenText) });
      g.add("prompt", "krea2_text_encoder", { prompt: s.prompt });
      g.link("model", "qwen3_vl_encoder", "prompt", "qwen3_vl_encoder");
      g.add("draw", "krea2_denoise", { width: w, height: h, steps: 8, cfg_scale: 1, seed: 0 });
      g.link("model", "transformer", "draw", "transformer");
      g.link("prompt", "conditioning", "draw", "positive_conditioning");
      if (s.style && s.strength > 0) {
        g.add("style", "krea2_style_reference", { image: { image_name: s.style.name }, style_strength: s.strength, width: w, height: h });
        g.link("model", "vae", "style", "vae");
        g.link("style", "style_reference", "draw", "style_reference");
      }
      g.save("qwen_image_l2i", board, {
        generation_mode: "krea2_txt2img", positive_prompt: s.prompt, width: w, height: h, steps: 8, model: field(m.krea),
        studio: { recipe: "concept", prompt: s.prompt, shape: s.shape, strength: s.strength, style: s.style || null },
      });
      g.link("draw", "latents", "result", "latents");
      g.link("model", "vae", "result", "vae");
      return g;
    },
  },

  back: {
    title: "Show her back",
    makes: "Four views from behind, from a picture of the front",
    action: "Make four back views",
    count: 4,
    media: "images",
    needs: ["flux", "fluxVae", "qwenText"],
    prompt: "The same woman and the same armour as in picture 1, seen from directly behind. She is an adult in her early thirties. "
      + "Full body, standing upright and facing away from the camera, her face not visible. Her long platinum hair hangs down her back. "
      + "Same metal, colours, boots, cloth train and curved scythe as in picture 1. "
      + "Same plain blue-grey sky, wet reflective ground and light. Clean, smooth finish.",
    build(s, m, board) {
      const { w, h } = s.shape === "same" ? sameShape(s.pictures[0].width, s.pictures[0].height) : SHAPES[s.shape];
      const g = new Graph();
      g.add("model", "flux3_model_loader", { model: field(m.flux), vae_model: field(m.fluxVae), qwen3_vl_encoder_model: field(m.qwenText) });
      g.add("prompt", "flux3_text_encoder", { prompt: namePictures(s.prompt, s.pictures.length) });
      g.link("model", "qwen3_vl_encoder", "prompt", "qwen3_vl_encoder");
      g.add("draw", "flux3_denoise", { width: w, height: h, steps: 16, cfg_scale: 1, seed: 0 });
      g.link("model", "transformer", "draw", "transformer");
      g.link("model", "vae", "draw", "vae");
      g.link("prompt", "conditioning", "draw", "positive_conditioning");
      g.add("pictures", "collect");
      s.pictures.forEach((p, i) => {
        g.add(`picture_${i + 1}`, "flux_kontext", { image: { image_name: p.name } });
        g.link(`picture_${i + 1}`, "kontext_cond", "pictures", "item");
      });
      g.link("pictures", "collection", "draw", "kontext_conditioning");
      g.save("flux2_vae_decode", board, {
        generation_mode: "flux3_img2img", positive_prompt: s.prompt, width: w, height: h, steps: 16, model: field(m.flux),
        studio: { recipe: "back", prompt: s.prompt, shape: s.shape, pictures: s.pictures },
      });
      g.link("draw", "latents", "result", "latents");
      g.link("model", "vae", "result", "vae");
      return g;
    },
  },

  walk: {
    title: "Make her walk",
    makes: "A five-second clip that starts from a picture",
    action: "Make the clip",
    count: 1,
    media: "videos",
    needs: ["wanHigh", "wanLow", "wanVae", "wanText", "wanFastHigh", "wanFastLow"],
    prompt: "The woman, an adult in her early thirties, walks slowly forward with steady, confident steps. "
      + "Her long hair and cloth train move gently behind her. Her face, armour and weapon stay the same. The camera stays still.",
    build(s, m, board) {
      const { w, h } = clipSize(s.start.width, s.start.height, +s.size);
      const g = new Graph();
      g.add("model", "wan_model_loader", {
        model: field(m.wanHigh), transformer_low_noise_model: field(m.wanLow), vae_model: field(m.wanVae), wan_t5_encoder_model: field(m.wanText),
      });
      // The 4-step add-on, one half for each of the model's two halves.
      g.add("fast_high", "wan_lora_loader", { lora: field(m.wanFastHigh), weight: 1, target: "high" });
      g.add("fast_low", "wan_lora_loader", { lora: field(m.wanFastLow), weight: 1, target: "low" });
      g.link("model", "transformer", "fast_high", "transformer");
      g.link("fast_high", "transformer", "fast_low", "transformer");
      g.add("prompt", "wan_text_encoder", { prompt: s.prompt });
      g.link("model", "wan_t5_encoder", "prompt", "wan_t5_encoder");
      g.add("first", "wan_ref_image_encoder", { image: { image_name: s.start.name }, width: w, height: h, num_frames: CLIP_FRAMES });
      g.link("model", "vae", "first", "vae");
      g.add("draw", "wan_video_denoise", {
        width: w, height: h, num_frames: CLIP_FRAMES, steps: 4, guidance_scale: 1, guidance_scale_low_noise: 1, seed: 0,
      });
      g.link("fast_low", "transformer", "draw", "transformer");
      g.link("prompt", "conditioning", "draw", "positive_conditioning");
      g.link("first", "ref_image", "draw", "ref_image");
      g.save("wan_l2v", board, {
        generation_mode: "wan_i2v", positive_prompt: s.prompt, width: w, height: h, steps: 4, model: field(m.wanHigh),
        studio: { recipe: "walk", prompt: s.prompt, size: s.size, start: s.start },
      }, { fps: CLIP_FPS });
      g.link("draw", "latents", "result", "latents");
      g.link("model", "vae", "result", "vae");
      return g;
    },
  },
};

/** The body for enqueue_batch: one queue item per seed, so each result shows as soon as it's done. */
export function batchFor(recipe, settings, models, boardId, seeds) {
  const g = RECIPES[recipe].build(settings, models, boardId);
  return {
    prepend: false,
    batch: {
      origin: `studio:${recipe}`,
      destination: "studio",
      runs: 1,
      graph: { id: `studio-${recipe}`, nodes: g.nodes, edges: g.edges },
      data: [[
        { node_path: "draw", field_name: "seed", items: seeds },
        { node_path: "settings", field_name: "seed", items: seeds },
      ]],
    },
  };
}

/** One key for a model source, however InvokeAI writes it (a job's source object, or a string). */
export function sourceKey(source) {
  if (source && typeof source === "object") {
    if (source.type === "url") return source.url;
    if (source.type === "hf") return source.repo_id + (source.subfolder ? "::" + source.subfolder : "");
    return "";
  }
  return String(source || "");
}

/**
 * The installed record of a model, or undefined. Matches by source, or by name, base and type, or for
 * the big main models by file name, so one added by hand counts. Not for the small parts: their file
 * names are shared by different models, and a wrong VAE breaks a clip.
 */
export function findInstalled(spec, installed) {
  const file = (path) => String(path || "").split("/").pop();
  return installed.find((c) => c.source === spec.source)
    || installed.find((c) => c.name === spec.name && c.base === spec.base && c.type === spec.type)
    || (spec.type === "main" ? installed.find((c) => c.base === spec.base && c.type === "main" && file(c.path) === file(spec.source)) : undefined);
}
