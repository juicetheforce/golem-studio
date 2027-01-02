// What each action needs and does: its models, its sizes, and the InvokeAI graph it runs.
// No page code here, so the graphs can be checked against a real InvokeAI (tests/check-graphs.mjs).

import { direction } from "./variety.js";

const HF = "https://huggingface.co/";

// Names and sources are InvokeAI 7.0.2's own starter models, so ones installed there count too.
// The one that isn't (ours: true) is the 4K model, from its author's GitHub release.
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
  moss: {
    name: "MOSS-Image SFT (int8)", gb: 5.4, base: "moss-image", type: "main",
    source: HF + "Comfy-Org/MOSS-Image/resolve/2929efe3cdd506c0a430bcfca70a9a8d805cc095/diffusion_models/moss_image_sft_int8_convrot.safetensors",
  },
  mossText: {
    name: "Qwen3.5 9B Encoder (int8)", gb: 9.7, base: "any", type: "qwen3_5_encoder",
    source: HF + "Comfy-Org/MOSS-Image/resolve/2929efe3cdd506c0a430bcfca70a9a8d805cc095/text_encoders/qwen3.5_9b_int8_convrot.safetensors",
  },
  qwenEdit: {
    name: "Qwen Image Edit 2511 (Q6_K)", gb: 16.8, base: "qwen-image", type: "main",
    source: HF + "unsloth/Qwen-Image-Edit-2511-GGUF/resolve/main/qwen-image-edit-2511-Q6_K.gguf",
  },
  qwenEditFast: {
    name: "Qwen Image Edit Lightning (8-step, bf16)", gb: 0.85, base: "qwen-image", type: "lora",
    source: HF + "lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/main/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors",
  },
  qwenSight: {
    name: "Qwen2.5-VL Encoder (fp8 scaled)", gb: 9.4, base: "any", type: "qwen_vl_encoder",
    source: HF + "Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors",
  },
  bigger: {
    name: "4xNomos2_hq_dat2", gb: 0.14, base: "any", type: "spandrel_image_to_image", ours: true,
    source: "https://github.com/Phhofm/models/releases/download/4xNomos2_hq_dat2/4xNomos2_hq_dat2.pth",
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

// What can be added and removed on its own. Sets share models, and removing one keeps what the others use.
export const SETS = {
  change: {
    title: "Editing, turnaround, quick drafts", makes: "FLUX.3 and its request helper",
    models: ["flux", "fluxHelper", "fluxVae", "qwenText"],
  },
  best: { title: "New pictures", makes: "MOSS-Image", models: ["moss", "mossText", "fluxVae"] },
  faces: { title: "Faces", makes: "Qwen Image Edit", models: ["qwenEdit", "qwenEditFast", "qwenVae", "qwenSight"] },
  bigger: { title: "4K", makes: "4xNomos2 by Philip Hofmann (CC BY 4.0)", models: ["bigger"] },
  clip: { title: "Make it move", makes: "Wan 2.2", models: ["wanHigh", "wanLow", "wanVae", "wanText", "wanFastHigh", "wanFastLow"] },
  krea: {
    title: "Krea look", makes: "Krea 2: the other 3D animated look, and taking the style of a picture", optional: true,
    models: ["krea", "qwenVae", "qwenText"],
  },
};

// About one megapixel each, every side a multiple of 16.
export const SHAPES = {
  tall: { label: "Tall", w: 768, h: 1344 },
  portrait: { label: "Portrait", w: 896, h: 1152 },
  square: { label: "Square", w: 1024, h: 1024 },
  landscape: { label: "Landscape", w: 1152, h: 896 },
  wide: { label: "Wide", w: 1344, h: 768 },
};

// A style is its example picture and these starting words, which can be edited on the page.
export const STYLES = {
  "semi-realistic": {
    label: "Semi-realistic", note: "Anime proportions, realistic face",
    words: "Painterly concept art with exaggerated heroic anime proportions, very long legs and a realistic, finely painted adult face. "
      + "Loose broad brushwork, metal with real weight and wear, soft directional light.",
  },
  realistic: {
    label: "Realistic", note: "Like a photo or a film still",
    words: "Photograph of a real person in a practical film costume, 85mm lens, natural skin texture, true human proportions, "
      + "real metal with scratches and reflections, soft overcast light, shallow depth of field.",
  },
  anime: {
    label: "Anime", note: "Clean lines, flat shading, drawn faces",
    words: "Anime key art, clean confident line art, flat cel shading with two tones, crisp hair shapes, large expressive eyes, simple elegant colours.",
  },
  "3d-animated": {
    label: "3D animated", note: "Looks modelled and lit",
    words: "3D animated character render, sculpted stylised forms, clear readable silhouette, smooth surfaces with soft subsurface skin, "
      + "expressive face, studio lighting with a gentle rim light.",
  },
  cartoon: {
    label: "Cartoon", note: "Drawn by hand, bold and simple",
    words: "Hand-drawn 2D cartoon, bold uneven outlines, simple exaggerated shapes, flat bright colours, very little shading, strong silhouette.",
  },
  "comic-book": {
    label: "Comic book", note: "Heavy ink, strong shadows, printed colour",
    words: "Comic book panel, heavy black ink with confident brush lines, spotted blacks and deep shadows, hatching, limited printed colour with halftone dots.",
  },
};

// Up to 0.11.0 the page came with requests for one particular character. Someone who never changed them gets today's.
const OLD_NEW = "A bored war goddess, a tall adult woman in her thirties with long flowing pale hair and half-closed eyes. "
  + "Her left side is covered in huge pale gold mechanical armour: a towering winged shoulder, a heavy mechanical arm and an armoured leg. "
  + "A long skirt sweeps behind her and she carries an enormous crescent-bladed scythe. "
  + "Full body from head to feet, plain slate blue background.";
export const OLD_MOVE ="The woman, an adult in her early thirties, walks slowly forward with steady, confident steps. "
  + "Her long hair and cloth train move gently behind her. Her face, armour and weapon stay the same. The camera stays still.";
const oldAngle = (where, pose) => `The same woman and the same armour as in picture 1, seen from ${where}. She is an adult in her early thirties. Full body, standing upright${pose} `
  + "Same metal, colours, boots, cloth train and curved scythe as in picture 1. Same plain blue-grey sky, wet reflective ground and light. Clean, smooth finish.";
export const OLD_ANGLES = [
  oldAngle("directly behind", " and facing away from the camera, her face not visible. Her long platinum hair hangs down her back."),
  oldAngle("her left side, in full profile", ", her left arm and left leg nearest the camera."),
  oldAngle("her right side, in full profile", ", her right arm and right leg nearest the camera."),
  oldAngle("directly in front", " and facing the camera."),
];
/** What was typed, without the requests that came with an older version. */
export const withoutOld = (ask) => ({
  ...ask,
  new: [OLD_NEW, OLD_NEW.replace("she carries an", "she leans on an").replace("feet, plain", "feet, low camera angle, plain")].includes(ask.new) ? "" : ask.new,
  move: ask.move === OLD_MOVE ? MOVE_REQUEST : ask.move,
  angle: Object.fromEntries(Object.entries(ask.angle || {}).filter(([, v]) => !OLD_ANGLES.includes(v))),
});

// What "Copy closely" asks for, before what should be different.
const COPY = "Picture 1 again: the same composition, camera angle, pose, character, design, colours and painting style.";

// Goes with a request when the area is not drawn completely new.
const KEEP_SHAPE = " Keep its outline, pose and position exactly as they are.";

// In front of a request when the painted part is hidden from the model.
const FILL = "Picture 1 has an empty flat grey area. Fill that area completely, and continue everything around it without a seam. In it: ";

// What's asked for in that area when something is taken out. What was there isn't named: the model can't see it, and a word for it would bring it back.
const NOTHING = "only what is around it, carried on: the same background, the same surfaces, folds, colours, light and brushwork. "
  + "A shape that reaches into the area ends there the simplest, most natural way. No new object, no ornament and nothing that stands out.";

// What the "Erase the painted area" button asks for, and how its tries are recognised.
export const ERASE_REQUEST = "Remove what is in this area, as if it had never been there. Fill it by continuing what surrounds it: "
  + "the same surfaces, folds, background, colours, light and brushwork, with no visible seam. Add nothing new.";

// These go with any character, so they say nothing about how one looks: the picture does.
export const MOVE_REQUEST = "The character, an adult, walks slowly forward with steady, confident steps. "
  + "Anything loose moves gently with each step. The face, the outfit and anything carried stay the same. The camera stays still.";

const angle = (where, pose) => `The same character as in picture 1, seen from ${where}. The character is an adult. Full body, standing upright, ${pose} `
  + "The same face, hair, outfit, gear and colours as in picture 1, and the same background, light and painting style. Clean, smooth finish.";
// `seen` finds it in the first sentence of a request, also in one from before 0.12.0.
export const ANGLES = {
  behind: { label: "Behind", seen: /^[^.]*\bdirectly behind\b/, request: angle("directly behind", "facing away from the camera, the face not visible.") },
  left: { label: "Left side", seen: /^[^.]*\bleft side\b/, request: angle("the character's left side, in full profile", "facing the left edge of the picture, the left arm and left leg nearest the camera.") },
  right: { label: "Right side", seen: /^[^.]*\bright side\b/, request: angle("the character's right side, in full profile", "facing the right edge of the picture, the right arm and right leg nearest the camera.") },
  front: { label: "Front", seen: /^[^.]*\bdirectly in front\b/, request: angle("directly in front", "facing the camera.") },
};

/** How a side is asked for. Without the way it faces, both sides of a pair tend to come out facing the same way. */
export const PROFILE = {
  "Left side": "from the character's left side in full profile, the nose and the toes pointing to the LEFT edge of the picture",
  "Right side": "from the character's right side in full profile, the nose and the toes pointing to the RIGHT edge of the picture",
};

// Turnaround: one character from the front, the back and both sides, first dressed and then as a plain body. Each step
// is one picture that gets approved, drawn from the approved ones in `from` (picture 1 first). `views` is what it shows,
// from left to right. The words can be edited on the page; the pose, the plain background and "adult" always go with them.
// `own` is for when the person has a picture of that side too: its words, and whether their picture comes first.
// `stage`: the dressed ones are the stage Turnaround, the plain body is the stage Body reference.
export const VIEW_STEPS = [
  { id: "front", stage: "views", name: "Front view", about: "In the outfit, arms out", one: "front view", from: ["character"], w: 1024, h: 1536, views: ["Front"],
    words: "The same character as in picture 1, seen from directly in front, facing the camera. The same face, outfit, colours and proportions, and the same painted style. "
      + "No cape and no loose cloth, no weapon, nothing in the hands and nothing floating around the character." },
  { id: "back", stage: "views", name: "Back view", about: "The same outfit from behind", one: "back view", from: ["front"], w: 1024, h: 1536, views: ["Back"],
    words: "The same character as in picture 1 with exactly the same height, size and proportions, seen from directly behind, facing away from the camera, the face not visible. "
      + "The same outfit, each piece on the same side of the body, and the same painted style. No cape and no loose cloth.",
    own: { first: true, words: () => "The character from picture 2, seen from directly behind, facing away from the camera, the face not visible. Picture 1 shows the same character's back: "
      + "copy the outfit, every armour piece, its shape, size and place, and the colours from picture 1. Take the pose, the height and the size in the picture from picture 2. No cape and no loose cloth." } },
  { id: "sides", stage: "views", name: "Side views", about: "Left and right", one: "pair of side views", many: "pairs of side views", from: ["front", "back"], w: 1024, h: 1024, views: ["Left side", "Right side"],
    words: "The character from picture 1, whose back is picture 2, drawn two times next to each other, both exactly the same height, heads and feet on the same level. "
      + `On the left: seen ${PROFILE["Left side"]}. On the right: seen ${PROFILE["Right side"]}. The two figures stand back to back and face away from each other. `
      + "The same outfit, each piece on the same side of the body, and the same painted style. No cape and no loose cloth.",
    own: { words: (step, n) => `${step.words} ${n > 1 ? "Picture 3 and picture 4 show" : "Picture 3 shows"} the same character once more: copy from there how the outfit looks, but not the pose or the way it faces.` } },
  { id: "body", stage: "plain", name: "Plain body", about: "Without the outfit", one: "body", many: "bodies", from: ["front"], w: 1024, h: 1536, views: ["Front"],
    words: "The same character as in picture 1 in exactly the same place, pose, height and body proportions, seen from directly in front. The same face and the same painted style.",
    own: { words: (step) => `${step.words} Picture 2 shows the same character's body: take the build and the shape of the body from there.` } },
  { id: "bodies", stage: "plain", name: "Body turnaround", about: "Front, sides and back", one: "body turnaround", from: ["body"], w: 2048, h: 1024, views: ["Front", "Left side", "Back", "Right side"],
    words: "A character turnaround sheet: the same character as in picture 1 drawn four times next to each other in one row, all exactly the same height and the same body proportions, "
      + `heads and feet on the same level. From left to right: from the front; ${PROFILE["Left side"]}; from directly behind; ${PROFILE["Right side"]}. `
      + "Dressed exactly as in picture 1, in the same painted style.",
    own: { words: (step) => `${step.words} Picture 2 shows the same body from another side: take its shapes from there.` } },
];
/** The words of a step, with `n` pictures of the person's own to go by as well. */
export const viewWords = (step, n = 0) => (n && step.own ? step.own.words(step, n) : step.words);
const VIEW_ALWAYS = "The character is an adult and stands upright and relaxed in an A-pose for a character reference sheet: legs straight and slightly apart, "
  + "both arms straight and held away from the body, pointing down at 45 degrees, hands open and empty, fingers slightly spread. "
  + "Eye-level camera far away, no perspective, like a technical drawing. The whole body is visible from the top of the head to the soles of the feet, with empty space above and below. "
  + "Plain flat light grey background, soft even light, no floor, no shadow, no text.";
const BARE = "Both arms and both legs are ordinary human ones. The hair stays as it is in picture 1; only hair that covers the neck or the shoulders is tied back.";
const BUILD = "The build is exactly that of the character in picture 1, and the muscles show clearly. No clothing, no armour, no metal, no shoes.";
const SMOOTH = "plain and featureless at the chest and between the legs like a shop-window mannequin";
/** How the plain body is drawn. "own" takes the words from the person. Asking for a suit gives a suit, and hides the build. */
export const BODIES = {
  blank: { label: "Blank mannequin", words: "Drawn as a smooth, unpainted figure, the base body a 3D artist models before adding clothes: the whole body is one even, matte, medium grey surface like clay, "
    + `${SMOOTH}. This grey is the body itself and not a suit: no neckline, no collar, no cuffs, no seams, no folds. ${BUILD} ${BARE}` },
  skin: { label: "Mannequin in skin color", words: "Drawn as a smooth mannequin, the base body a 3D artist models before adding clothes: bare skin in the character's own colour all over, "
    + `${SMOOTH}. No suit, no collar, no cuffs, no seams. ${BUILD} ${BARE}` },
  underwear: { label: "Underwear", words: "The character wears only plain, seamless, matte grey sports underwear. No armour, no metal, no cloth, no shoes, bare feet flat on the ground. "
    + `The build is exactly that of the character in picture 1. ${BARE}` },
  own: { label: "Your own words", words: "" },
};
/**
 * Where the parts that are only on one side belong in each view. Without this they change sides, above all from behind.
 * `left` and `right`: what the person says is on the character's own left and right.
 */
export function viewSides(views, left = "", right = "") {
  const [l, r] = [left, right].map((t) => t.trim().replace(/[.\s]+$/, ""));
  if (!l && !r) return "";
  const both = (a, b) => [l && `${l} ${a}`, r && `${r} ${b}`].filter(Boolean).join(", and ");
  const where = {
    Front: () => `Because the character faces the camera, the character's left side is on the RIGHT side of this picture: ${both("on the right side of the picture", "on the left side of the picture")}.`,
    Back: () => `Because the character is seen from behind, the character's left side is on the LEFT side of this picture: ${both("on the left side of the picture", "on the right side of the picture")}.`,
    "Left side": () => (l ? `Where the character's left side is seen, this is nearest the camera: ${l}.` : ""),
    "Right side": () => (r ? `Where the character's right side is seen, this is nearest the camera: ${r}.` : ""),
  };
  return [l && `Only on the character's own left: ${l}.`, r && `Only on the character's own right: ${r}.`, ...views.map((v) => where[v]())].filter(Boolean).join(" ");
}
/** Everything a step asks for: its words, what the person said about the character, and what always goes with it. */
export const viewRequest = (words, more = "") => [words.trim(), more.trim(), VIEW_ALWAYS].filter(Boolean).join(" ");

export const MAX_REFS = 10;     // what FLUX.3 takes
export const MAX_TRIES = 16;
export const MAX_SEED = 2147483647;
export const BIG = 3840;        // 4K: the long side
const CLIP_FRAMES = 81;         // Wan's own clip length: 5 seconds at 16 pictures a second
const CLIP_FPS = 16;

const to16 = (n) => Math.max(16, Math.round(n / 16) * 16);
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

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

/** A picture's size with its long side at 4K. One that is already as big keeps its own. */
export function bigSize(w, h) {
  const k = Math.max(1, BIG / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/**
 * The part of a w × h picture to cut out and redraw for a painted area (left, top, right, bottom in
 * pixels), never narrower than 1:2, inside the picture. Three times its size, so the model sees what's around it. `close`:
 * with less around it, so that a tall or wide piece isn't drawn much smaller than it is and comes back soft.
 */
export function cutFor(area, w, h, close = false) {
  const [l, t, r, b] = area, floor = Math.min(512, w, h), room = 0.6 * Math.max(r - l, b - t);
  const wide = (size) => Math.max(close ? size + room : size * 3, floor);
  let bw = wide(r - l), bh = wide(b - t);
  bw = Math.min(w, Math.max(bw, bh / 2)); bh = Math.min(h, Math.max(bh, bw / 2));
  bw = Math.round(bw); bh = Math.round(bh);
  const x = Math.round(clamp((l + r - bw) / 2, 0, w - bw)), y = Math.round(clamp((t + b - bh) / 2, 0, h - bh));
  return { x_min: x, y_min: y, x_max: x + bw, y_max: y + bh };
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
const pic = (name) => ({ image_name: name });

class Graph {
  constructor() { this.nodes = {}; this.edges = []; }
  add(id, type, inputs = {}) {
    this.nodes[id] = { id, type, is_intermediate: true, use_cache: true, ...inputs };
    return id;
  }
  link(from, output, to, input) {
    this.edges.push({ source: { node_id: from, field: output }, destination: { node_id: to, field: input } });
  }
  /** Make `id` the node that saves the result: on the studio's board, with the settings that made it. */
  save(id, board, settings) {
    this.add("settings", "core_metadata", { seed: 0, ...settings });
    Object.assign(this.nodes[id], { is_intermediate: false, use_cache: false, board: { board_id: board } });
    this.link("settings", "metadata", id, "metadata");
    if (this.nodes.write) this.link("write", "value", "settings", "flux3_caption");
  }
}

/**
 * A start as FLUX.3 wants it. It counts in noise and spends most of its steps near full noise, so 0.35 there is not
 * the last 65% of the work but the last fifth: too little to change even a colour (seen on the host with 0.8.3). This
 * turns a share of the work into its number, with FLUX3_SCHEDULE_SHIFT from Invoke 7.0.2. Qwen counts in steps already.
 */
const fluxStart = (start) => (start ? 1 - (6.93 * (1 - start)) / (1 + 5.93 * (1 - start)) : 0);

/**
 * The models, one family each. Every one adds the nodes that draw a w × h picture and end in "new".
 * d.prompt: the request. d.pictures: [node, output] of each reference picture, picture 1 first.
 * d.inside: { cut, soft }, the nodes with the enlarged close-up and its mask, when only an area is redrawn.
 * d.start: 0 redraws completely, towards 1 keeps more of what is there.
 */
const ENGINES = {
  flux(g, m, d) {
    g.add("model", "flux3_model_loader", { model: field(m.flux), vae_model: field(m.fluxVae), qwen3_vl_encoder_model: field(m.qwenText) });
    const pictures = d.pictures || [];
    const words = namePictures(d.caption || d.prompt, pictures.length);
    g.add("words", "flux3_text_encoder", { prompt: words });
    g.link("model", "qwen3_vl_encoder", "words", "qwen3_vl_encoder");
    if (d.helper && !d.caption) {
      g.add("write", "flux3_prompt_upsampler", { prompt: words, upsampler_model: field(m.fluxHelper) });
      g.link("write", "value", "words", "prompt");
    }
    g.add("draw", "flux3_denoise", { width: d.w, height: d.h, steps: 16, cfg_scale: 1, seed: 0, denoising_start: fluxStart(d.start || 0) });
    g.link("model", "transformer", "draw", "transformer");
    g.link("model", "vae", "draw", "vae");
    g.link("words", "conditioning", "draw", "positive_conditioning");
    if (pictures.length) {
      g.add("pictures", "collect");
      pictures.forEach(([node, output], i) => {
        g.add(`picture_${i + 1}`, "flux_kontext");
        g.link(node, output, `picture_${i + 1}`, "image");
        g.link(`picture_${i + 1}`, "kontext_cond", "pictures", "item");
      });
      g.link("pictures", "collection", "draw", "kontext_conditioning");
      if (g.nodes.write) g.link("pictures", "collection", "write", "reference_images");
    }
    if (d.inside) {
      g.add("latents", "flux2_vae_encode");
      g.link(d.inside.cut, "image", "latents", "image");
      g.link("model", "vae", "latents", "vae");
    }
    g.add("new", "flux2_vae_decode");
  },

  qwen(g, m, d) {
    g.add("model", "qwen_image_model_loader", { model: field(m.qwenEdit), vae_model: field(m.qwenVae), qwen_vl_encoder_model: field(m.qwenSight) });
    if (!d.best) {
      g.add("fast", "qwen_image_lora_loader", { lora: field(m.qwenEditFast), weight: 1 });
      g.link("model", "transformer", "fast", "transformer");
    }
    g.add("seen", "collect");
    for (const [node, output] of d.pictures) g.link(node, output, "seen", "item");
    const encoder = (id, prompt) => {
      g.add(id, "qwen_image_text_encoder", { prompt });
      g.link("model", "qwen_vl_encoder", id, "qwen_vl_encoder");
      g.link("seen", "collection", id, "reference_images");
    };
    encoder("words", d.prompt);
    g.add("draw", "qwen_image_denoise", {
      width: d.w, height: d.h, seed: 0, denoising_start: d.start || 0, ...(d.best ? { steps: 40, cfg_scale: 4 } : { steps: 8, cfg_scale: 1, shift: 3 }),
    });
    g.link(d.best ? "model" : "fast", "transformer", "draw", "transformer");
    g.link("words", "conditioning", "draw", "positive_conditioning");
    if (d.best) {
      encoder("avoid", " ");
      g.link("avoid", "conditioning", "draw", "negative_conditioning");
    }
    g.add("latents", "qwen_image_i2l", { width: d.w, height: d.h });
    g.link(d.inside.cut, "image", "latents", "image");
    g.link("model", "vae", "latents", "vae");
    g.link("latents", "latents", "draw", "reference_latents");
    g.add("new", "qwen_image_l2i");
  },

  moss(g, m, d) {
    g.add("model", "moss_image_model_loader", { model: field(m.moss), vae_model: field(m.fluxVae), qwen3_5_encoder_model: field(m.mossText) });
    for (const [id, prompt, input] of [["words", d.prompt, "positive_conditioning"], ["avoid", "", "negative_conditioning"]]) {
      g.add(id, "moss_image_text_encoder", { prompt });
      g.link("model", "qwen3_5_encoder", id, "qwen3_5_encoder");
      if (!g.nodes.draw) g.add("draw", "moss_image_denoise", { width: d.w, height: d.h, steps: 50, cfg_scale: 3, seed: 0 });
      g.link(id, "conditioning", "draw", input);
    }
    g.link("model", "transformer", "draw", "transformer");
    g.link("model", "vae", "draw", "vae");
    g.add("new", "flux2_vae_decode");
  },

  krea(g, m, d) {
    g.add("model", "krea2_model_loader", { model: field(m.krea), vae_model: field(m.qwenVae), qwen3_vl_encoder_model: field(m.qwenText) });
    g.add("words", "krea2_text_encoder", { prompt: d.prompt });
    g.link("model", "qwen3_vl_encoder", "words", "qwen3_vl_encoder");
    g.add("draw", "krea2_denoise", { width: d.w, height: d.h, steps: 8, cfg_scale: 1, seed: 0 });
    g.link("model", "transformer", "draw", "transformer");
    g.link("words", "conditioning", "draw", "positive_conditioning");
    if (d.pictures?.length && d.strength > 0) {
      g.add("style", "krea2_style_reference", { style_strength: d.strength, width: d.w, height: d.h });
      g.link(...d.pictures[0], "style", "image");
      g.link("model", "vae", "style", "vae");
      g.link("style", "style_reference", "draw", "style_reference");
    }
    g.add("new", "qwen_image_l2i");
  },
};

function draw(g, engine, models, d) {
  ENGINES[engine](g, models, d);
  if (d.inside) {
    g.link("latents", "latents", "draw", "latents");
    g.link(d.inside.soft, "denoise_mask", "draw", "denoise_mask");
  }
  g.link("draw", "latents", "new", "latents");
  g.link("model", "vae", "new", "vae");
}

/** A stored picture without its transparency, which the models and the pasting don't expect. */
function plain(g, id, name) {
  return g.add(id, "img_conv", { image: pic(name), mode: "RGB" });
}

function resize(g, id, from, w, h) {
  g.add(id, "img_resize", { width: w, height: h, resample_mode: "lanczos" });
  g.link(from, "image", id, "image");
  return id;
}

function enlarge(g, id, from, model, w, h) {
  g.add(id + "_4x", "spandrel_image_to_image", { image_to_image_model: field(model), tile_size: 512 });
  g.link(from, "image", id + "_4x", "image");
  return resize(g, id, id + "_4x", w, h);
}

export const newEngine = (s) => (s.picture ? (s.take === "style" ? "krea" : "flux") : s.engine);

// s: the settings. m: installed models by the keys of `needs(s)`. board: where results go.
export const RECIPES = {
  change: {
    title: "Change a part",
    count: 4,           // the usual number; the page offers 1 to MAX_TRIES
    needs: (s) => [...(s.face ? SETS.faces.models.filter((id) => !s.best || id !== "qwenEditFast") : ["flux", "fluxVae", "qwenText", ...(s.helper && !s.caption ? ["fluxHelper"] : [])]), ...(s.bigger ? ["bigger"] : [])],
    // s.picture: { name, width, height }. s.mask: a picture of the cut-out, black where it's painted.
    // s.box: the cut-out, in pixels of the finished picture. s.size: that picture's size.
    // s.like: { name, width, height, box }, the area of another picture to go by; the models know it as picture 2.
    // s.also: one more of those, picture 3. s.clear: the same picture with the painted part emptied, for the model to look at
    // instead: when a whole figure is redrawn it otherwise copies the old one.
    // s.blank: the painted part is flat grey in what the model and the helper look at, for that same reason.
    build(s, m, board) {
      const g = new Graph(), { box, size } = s, bw = box.x_max - box.x_min, bh = box.y_max - box.y_min;
      const { w, h } = sameShape(bw, bh);
      let base = plain(g, "original", s.picture.name);
      if (s.bigger) base = enlarge(g, "bigger", base, m.bigger, size.w, size.h);
      g.add("cut", "crop_image_to_bounding_box", { bounding_box: box });
      g.link(base, "image", "cut", "image");
      if (s.clear) {
        g.add("clear_cut", "crop_image_to_bounding_box", { bounding_box: box });
        g.link(plain(g, "clear", s.clear), "image", "clear_cut", "image");
      }
      resize(g, "close_up", s.clear ? "clear_cut" : "cut", w, h);
      g.add("mask", "img_resize", { image: pic(s.mask), width: w, height: h, resample_mode: "bilinear" });
      g.add("soft", "create_gradient_mask", { edge_radius: 16 });
      g.link("mask", "image", "soft", "mask");
      if (s.blank) {
        g.add("grey", "blank_image", { width: w, height: h, mode: "RGB", color: { r: 128, g: 128, b: 128, a: 255 } });
        g.add("shown", "canvas_paste_back", { mask_blur: 4 });
        g.link("close_up", "image", "shown", "source_image");
        g.link("grey", "image", "shown", "target_image");
        g.link("mask", "image", "shown", "mask");
      }
      const like = [];
      for (const [id, other] of [["like", s.like], ["also", s.also]]) if (other) {
        const from = other.box, fit = sameShape(from.x_max - from.x_min, from.y_max - from.y_min);
        g.add(`${id}_cut`, "crop_image_to_bounding_box", { bounding_box: from });
        g.link(plain(g, id, other.name), "image", `${id}_cut`, "image");
        like.push([resize(g, `${id}_close_up`, `${id}_cut`, fit.w, fit.h), "image"]);
      }
      let prompt = s.prompt.trim();
      if (like.length && !/\bpicture\s+2\b/i.test(prompt)) prompt += " Go by picture 2 for how it should look.";
      if (s.blank) prompt = FILL + (s.prompt === ERASE_REQUEST ? NOTHING : prompt);
      if (s.amount < 1) prompt += KEEP_SHAPE;
      draw(g, s.face ? "qwen" : "flux", m, {
        prompt, caption: s.caption, helper: s.helper, best: s.best, w, h, start: 1 - s.amount,
        pictures: [[s.blank ? "shown" : "close_up", "image"], ...like], inside: { cut: "close_up", soft: "soft" },
      });
      // A big area is redrawn smaller than it is, so bring it back up with the 4K model instead of stretching it.
      if (s.bigger && bw > w * 1.4) enlarge(g, "fitted", "new", m.bigger, bw, bh); else resize(g, "fitted", "new", bw, bh);
      g.add("patch", "canvas_paste_back", { mask: pic(s.mask), mask_blur: Math.max(1, Math.round((8 * bw) / w)) });
      g.link("cut", "image", "patch", "source_image");
      g.link("fitted", "image", "patch", "target_image");
      g.add("pasted", "paste_image_into_bounding_box", { bounding_box: box });
      g.link(base, "image", "pasted", "target_image");
      g.link("patch", "image", "pasted", "source_image");
      g.add("result", "img_conv", { mode: "RGB" });
      g.link("pasted", "image", "result", "image");
      g.save("result", board, {
        generation_mode: s.face ? "qwen_image_inpaint" : "flux3_inpaint", positive_prompt: s.prompt, width: size.w, height: size.h,
        model: field(s.face ? m.qwenEdit : m.flux), ...(s.caption ? { flux3_caption: s.caption } : {}),
      });
      return g;
    },
  },

  new: {
    title: "New picture",
    count: 4,           // the usual number; the page offers 1 to MAX_TRIES
    needs: (s) => ({ moss: SETS.best.models, krea: SETS.krea.models, flux: ["flux", "fluxVae", "qwenText", ...(s.helper && !s.caption ? ["fluxHelper"] : [])] })[newEngine(s)],
    // s.words: the style's starting words. s.picture: a reference, and s.take: "close" (the same picture, but for what the
    // request changes; its own look and shape, so no style), "design" (the same character) or "style" (only its look).
    build(s, m, board) {
      const close = s.picture && s.take === "close", engine = newEngine(s), g = new Graph();
      const { w, h } = close ? sameShape(s.picture.width, s.picture.height) : SHAPES[s.shape];
      const pictures = s.picture ? [[plain(g, "like_1", s.picture.name), "image"]] : [];
      const asked = s.prompt.trim();
      let prompt = close ? `${COPY} ${asked ? `Change only this: ${asked}` : "Only small details differ."}` : `${s.words.trim()} ${asked}`.trim();
      if (!close && engine === "flux" && pictures.length && !/\bpicture\s+1\b/i.test(prompt)) prompt += " Same design and proportions as in picture 1.";
      draw(g, engine, m, { prompt, caption: s.caption, helper: s.helper, w, h, pictures, strength: s.strength });
      g.save("new", board, {
        generation_mode: { moss: "moss_image_txt2img", krea: "krea2_txt2img", flux: "flux3_txt2img" }[engine], positive_prompt: prompt, width: w, height: h,
        model: field(m[engine]), ...(engine === "flux" && s.caption ? { flux3_caption: s.caption } : {}),
      });
      return g;
    },
  },

  angle: {
    title: "Another angle",
    count: 4,           // the usual number; the page offers 1 to MAX_TRIES
    needs: (s) => ["flux", "fluxVae", "qwenText", ...(s.helper && !s.caption ? ["fluxHelper"] : [])],
    // s.pictures: the current picture first.
    build(s, m, board) {
      const { w, h } = s.shape === "same" ? sameShape(s.pictures[0].width, s.pictures[0].height) : SHAPES[s.shape], g = new Graph();
      const pictures = s.pictures.map((p, i) => [plain(g, `like_${i + 1}`, p.name), "image"]);
      draw(g, "flux", m, { prompt: s.prompt, caption: s.caption, helper: s.helper, w, h, pictures });
      g.save("new", board, {
        generation_mode: "flux3_img2img", positive_prompt: s.prompt, width: w, height: h, model: field(m.flux),
        ...(s.caption ? { flux3_caption: s.caption } : {}),
      });
      return g;
    },
  },

  views: {
    title: "Turnaround",
    count: 1,           // these should follow the pictures they're drawn from, so a second try is for when the first one isn't right
    needs: () => ["flux", "fluxVae", "qwenText"],
    // s.pictures: { name, width, height, box }, where box (in pixels) is the part to go by, or missing for all of it.
    build(s, m, board) {
      const g = new Graph(), { w, h } = s;
      const pictures = s.pictures.map((p, i) => {
        const whole = plain(g, `like_${i + 1}`, p.name);
        if (!p.box) return [whole, "image"];
        g.add(`cut_${i + 1}`, "crop_image_to_bounding_box", { bounding_box: p.box });
        g.link(whole, "image", `cut_${i + 1}`, "image");
        return [`cut_${i + 1}`, "image"];
      });
      draw(g, "flux", m, { prompt: s.prompt, w, h, pictures });
      g.save("new", board, { generation_mode: "flux3_img2img", positive_prompt: s.prompt, width: w, height: h, model: field(m.flux) });
      return g;
    },
  },

  big: {
    title: "4K",
    count: 1,
    needs: () => ["bigger"],
    build(s, m, board) {
      const { w, h } = bigSize(s.picture.width, s.picture.height), g = new Graph();
      enlarge(g, "result", plain(g, "original", s.picture.name), m.bigger, w, h);
      g.save("result", board, { generation_mode: "img2img", positive_prompt: s.prompt || "", width: w, height: h, model: field(m.bigger) });
      return g;
    },
  },

  move: {
    title: "Make it move",
    count: 1,
    video: true,
    needs: () => SETS.clip.models,
    build(s, m, board) {
      const { w, h } = clipSize(s.picture.width, s.picture.height, +s.size);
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
      g.add("first", "wan_ref_image_encoder", { width: w, height: h, num_frames: CLIP_FRAMES });
      g.link(plain(g, "original", s.picture.name), "image", "first", "image");
      g.link("model", "vae", "first", "vae");
      g.add("draw", "wan_video_denoise", {
        width: w, height: h, num_frames: CLIP_FRAMES, steps: 4, guidance_scale: 1, guidance_scale_low_noise: 1, seed: 0,
      });
      g.link("fast_low", "transformer", "draw", "transformer");
      g.link("prompt", "conditioning", "draw", "positive_conditioning");
      g.link("first", "ref_image", "draw", "ref_image");
      g.add("result", "wan_l2v", { fps: CLIP_FPS });
      g.link("draw", "latents", "result", "latents");
      g.link("model", "vae", "result", "vae");
      g.save("result", board, { generation_mode: "wan_i2v", positive_prompt: s.prompt, width: w, height: h, steps: 4, model: field(m.wanHigh) });
      return g;
    },
  },
};

/**
 * The body for enqueue_batch: one queue item per seed, so each result shows as soon as it's done.
 * settings.vary and settings.kind: how far the tries differ on purpose, and by which lists (variety.js).
 * `about` is what the page needs to know about the results later; it's saved with each of them.
 */
export function batchFor(recipe, settings, models, board, seeds, about = {}) {
  const g = RECIPES[recipe].build(settings, models, board);
  g.nodes.settings.studio = { recipe, ...about };
  const data = [{ node_path: "settings", field_name: "seed", items: seeds }];
  if (g.nodes.draw) data.push({ node_path: "draw", field_name: "seed", items: seeds });
  if (settings.vary && !settings.caption) {
    // The words go to the helper when there is one, and it works each try's direction into its description.
    const node = g.nodes.write ? "write" : "words", more = seeds.map((seed) => direction(settings.kind, settings.vary, seed));
    data.push({ node_path: node, field_name: "prompt", items: more.map((d) => g.nodes[node].prompt + d) });
    data.push({ node_path: "settings", field_name: "positive_prompt", items: more.map((d) => g.nodes.settings.positive_prompt + d) });
  }
  return {
    prepend: false,
    batch: {
      origin: `studio:${recipe}`,
      destination: "studio",
      runs: 1,
      graph: { id: `studio-${recipe}`, nodes: g.nodes, edges: g.edges },
      data: [data],
    },
  };
}

/** What "Pick a piece" downloads the first time: InvokeAI fetches it into its own cache when the step first runs. */
export const PICKER = { name: "Segment Anything 2.1", gb: 0.9, repo: "facebook/sam2.1-hiera-large" };

/**
 * Find a piece in the part `cut` of a picture: in `box`, or under the first of `points` ({ x, y, keep }; keep: false is a
 * spot that doesn't belong to it). All in pixels of that part. lib/studio_pick.py answers with three guesses in one
 * picture. It goes in front of whatever is waiting to be drawn.
 */
export function pickFor(name, cut, { box = null, points = [] }) {
  const g = new Graph();
  g.add("cut", "crop_image_to_bounding_box", { image: { image_name: name }, bounding_box: cut });
  g.add("find", "golem_studio_pick", { ...(box ? { box } : {}), points: points.map((p) => [p.x, p.y, p.keep]) });
  g.link("cut", "image", "find", "image");
  return { prepend: true, batch: { origin: "studio:pick", destination: "studio", runs: 1, graph: { id: "studio-pick", nodes: g.nodes, edges: g.edges }, data: [] } };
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
