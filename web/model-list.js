// The models Golem Studio uses, and the sets they come in. The page (recipes.js) and the command line
// (lib/model_sets.py) both read this file, so after "export default" it has to stay plain JSON: double quotes,
// no comments, no trailing commas. tests/models.bats checks that.
//
// models: names and sources are InvokeAI 7.0.2's own starter models, so ones installed there count too.
//   The one that isn't ("ours") is the 4K model, from its author's GitHub release. "gated" ones need a
//   Hugging Face sign-in and an accepted licence. Their sources are repo::file, not web links: InvokeAI
//   sends the saved sign-in only for those.
// sets: what can be added and removed on its own. "command" is the set's name on the command line. Sets share
//   models, and removing one keeps what the others use.
export default {
  "licencePage": "https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy",
  "models": {
    "krea": {
      "name": "Krea-2 Turbo (int8)", "gb": 13.5, "base": "krea-2", "type": "main",
      "source": "https://huggingface.co/Comfy-Org/Krea-2/resolve/1171f4dc7e325bf3734586942e737872506c73e1/diffusion_models/krea2_turbo_int8_convrot.safetensors"
    },
    "qwenVae": {
      "name": "Qwen Image VAE", "gb": 0.25, "base": "qwen-image", "type": "vae",
      "source": "Qwen/Qwen-Image-Edit-2511::vae/diffusion_pytorch_model.safetensors"
    },
    "qwenText": {
      "name": "Qwen3-VL 4B Encoder (Diffusers)", "gb": 8.9, "base": "any", "type": "qwen3_vl_encoder",
      "source": "Qwen/Qwen3-VL-4B-Instruct"
    },
    "flux": {
      "name": "FLUX.3 Klein (int8)", "gb": 5.8, "base": "flux3", "type": "main", "gated": true,
      "source": "black-forest-labs/flux-3-image-klein-comfy::diffusion_models/flux3-image-klein-int8-convrot.safetensors"
    },
    "fluxHelper": {
      "name": "FLUX.3 Prompt Upsampler (int8)", "gb": 9.7, "base": "any", "type": "text_llm", "gated": true,
      "source": "black-forest-labs/flux-3-image-klein-comfy::text_encoders/qwen3.5_9b_flux3_prompt_upsampler_int8_convrot.safetensors"
    },
    "fluxVae": {
      "name": "FLUX.2 VAE", "gb": 0.35, "base": "flux2", "type": "vae",
      "source": "black-forest-labs/FLUX.2-klein-4B::vae"
    },
    "moss": {
      "name": "MOSS-Image SFT (int8)", "gb": 5.4, "base": "moss-image", "type": "main",
      "source": "https://huggingface.co/Comfy-Org/MOSS-Image/resolve/2929efe3cdd506c0a430bcfca70a9a8d805cc095/diffusion_models/moss_image_sft_int8_convrot.safetensors"
    },
    "mossText": {
      "name": "Qwen3.5 9B Encoder (int8)", "gb": 9.7, "base": "any", "type": "qwen3_5_encoder",
      "source": "https://huggingface.co/Comfy-Org/MOSS-Image/resolve/2929efe3cdd506c0a430bcfca70a9a8d805cc095/text_encoders/qwen3.5_9b_int8_convrot.safetensors"
    },
    "qwenEdit": {
      "name": "Qwen Image Edit 2511 (Q6_K)", "gb": 16.8, "base": "qwen-image", "type": "main",
      "source": "https://huggingface.co/unsloth/Qwen-Image-Edit-2511-GGUF/resolve/main/qwen-image-edit-2511-Q6_K.gguf"
    },
    "qwenEditFast": {
      "name": "Qwen Image Edit Lightning (8-step, bf16)", "gb": 0.85, "base": "qwen-image", "type": "lora",
      "source": "https://huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/main/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors"
    },
    "qwenSight": {
      "name": "Qwen2.5-VL Encoder (fp8 scaled)", "gb": 9.4, "base": "any", "type": "qwen_vl_encoder",
      "source": "https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors"
    },
    "bigger": {
      "name": "4xNomos2_hq_dat2", "gb": 0.14, "base": "any", "type": "spandrel_image_to_image", "ours": true,
      "source": "https://github.com/Phhofm/models/releases/download/4xNomos2_hq_dat2/4xNomos2_hq_dat2.pth"
    },
    "wanHigh": {
      "name": "Wan 2.2 I2V A14B High Noise (Q8_0)", "gb": 15.4, "base": "wan", "type": "main",
      "source": "https://huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF/resolve/main/HighNoise/Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf"
    },
    "wanLow": {
      "name": "Wan 2.2 I2V A14B Low Noise (Q8_0)", "gb": 15.4, "base": "wan", "type": "main",
      "source": "https://huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF/resolve/main/LowNoise/Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf"
    },
    "wanVae": {
      "name": "Wan 2.2 A14B VAE", "gb": 0.25, "base": "wan", "type": "vae",
      "source": "Wan-AI/Wan2.2-T2V-A14B-Diffusers::vae/diffusion_pytorch_model.safetensors"
    },
    "wanText": {
      "name": "Wan T5 Encoder (UMT5-XXL)", "gb": 11.4, "base": "any", "type": "wan_t5_encoder",
      "source": "Wan-AI/Wan2.2-T2V-A14B-Diffusers::text_encoder+tokenizer"
    },
    "wanFastHigh": {
      "name": "Wan 2.2 I2V Lightning High Noise (4-step, V1)", "gb": 0.6, "base": "wan", "type": "lora",
      "source": "https://huggingface.co/lightx2v/Wan2.2-Lightning/resolve/main/Wan2.2-I2V-A14B-4steps-lora-rank64-Seko-V1/high_noise_model.safetensors"
    },
    "wanFastLow": {
      "name": "Wan 2.2 I2V Lightning Low Noise (4-step, V1)", "gb": 0.6, "base": "wan", "type": "lora",
      "source": "https://huggingface.co/lightx2v/Wan2.2-Lightning/resolve/main/Wan2.2-I2V-A14B-4steps-lora-rank64-Seko-V1/low_noise_model.safetensors"
    }
  },
  "sets": {
    "change": {
      "command": "editing", "title": "Editing, turnaround, quick drafts", "makes": "FLUX.3 and its request helper",
      "models": ["flux", "fluxHelper", "fluxVae", "qwenText"]
    },
    "best": { "command": "pictures", "title": "New pictures", "makes": "MOSS-Image", "models": ["moss", "mossText", "fluxVae"] },
    "faces": {
      "command": "faces", "title": "Faces", "makes": "Qwen Image Edit",
      "models": ["qwenEdit", "qwenEditFast", "qwenVae", "qwenSight"]
    },
    "bigger": { "command": "4k", "title": "4K", "makes": "4xNomos2 by Philip Hofmann (CC BY 4.0)", "models": ["bigger"] },
    "clip": {
      "command": "clips", "title": "Make it move", "makes": "Wan 2.2",
      "models": ["wanHigh", "wanLow", "wanVae", "wanText", "wanFastHigh", "wanFastLow"]
    },
    "krea": {
      "command": "krea", "title": "Krea look", "makes": "Krea 2: the other 3D animated look, and taking the style of a picture",
      "optional": true, "models": ["krea", "qwenVae", "qwenText"]
    }
  }
};
