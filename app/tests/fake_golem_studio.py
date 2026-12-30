#!/usr/bin/env python3
"""A stand-in `golem-studio` for the app's tests and for looking at every screen on the development machine.

Answers the commands the app runs from a scenario (JSON): what `status --json` and the other
queries print, and how jobs behave. GOLEM_STUDIO_CLI points the app at this file;
FAKE_GS_SCENARIO names the scenario file (see scenarios() below for the built-in ones:
`fake_golem_studio.py --write <dir>` writes them all). Every call is appended to <scenario>.calls.
"""
import copy
import json
import os
import sys
import time
from pathlib import Path

RUN = Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp") / "golem-studio" / "jobs"

GPU = {"name": "NVIDIA GeForce RTX 4090", "vram_used_mb": 9728, "vram_total_mb": 24564, "util": 2,
       "temp_c": 43, "invoke_vram_mb": 7676, "busy": False, "max_vram_mb": 8192, "max_util": 50}
BASE = {"state": "on", "operation": None, "stop_waiting": False, "since": int(time.time()) - 8040,
        "uptime_s": 8040, "port": 8188, "lan_ip": "192.0.2.10", "invoke_version": "6.14.2",
        "golem_studio_version": "0.3.0", "gpu": GPU,
        "queue": {"pending": 0, "in_progress": 0, "waiting": 0, "item_id": None, "started_at": None},
        "failure": None}
LOGS = [
    (8040, "systemd", "INFO", "Started golem-studio.service - golem-studio (InvokeAI)."),
    (8030, "InvokeAI", "INFO", "Invoke running on http://0.0.0.0:8188 (Press CTRL+C to quit)"),
    (260, "InvokeAI", "INFO", "Queue item 41 finished · 1024×1344 · 28 steps · 6.1 s"),
    (250, "ModelManagerService", "INFO", "Loaded model 'waiIllustriousSDXL_v150' (SDXL) onto cuda in 2.3s"),
]
INVOKE_PREVIEW = {
    "update": True, "current": "6.14.2", "latest": "6.14.3", "published": "2026-10-12T10:00:00Z",
    "url": "https://github.com/invoke-ai/InvokeAI/releases/tag/v6.14.3",
    "python": {"old": "3.12.14", "new": "3.12"},
    "driver": {"installed": "595.99", "cuda": "cu128", "needs": 525, "ok": True,
               "text": "595.99 installed; PyTorch cu128 needs >= 525. OK"},
    "packages": {"key": [{"name": "invokeai", "old": "6.14.2", "new": "6.14.3"}],
                 "other": [{"name": "diffusers", "old": "0.35.1", "new": "0.35.2"},
                           {"name": "safetensors", "old": "0.6.1", "new": "0.6.2"}],
                 "unchanged_key": {"torch": "2.7.1+cu128"}},
    "notes": {"sections": [
        {"title": "New Features", "kind": "feature", "items": ["You can now import custom fonts for the Canvas text tool"]},
        {"title": "Bug fixes", "kind": "fix", "items": [
            "Make room in VRAM for the quantized Qwen2.5-VL encoder", "Make I hotkey work in Canvas, Gallery and Viewer",
            "Reject path traversal in object-serializer names", "Accept epoch-changing token refreshes"]}]},
}
AHEAD = {"current": "6.14.2", "latest": "6.14.3", "tested": "6.14.2", "published": "2026-10-12T10:00:00Z",
         "url": INVOKE_PREVIEW["url"]}
PREVIEW = {      # what the Update button would bring: a newer Golem Studio
    "update": True, "current": "0.9.0", "latest": "0.9.2", "published": "2026-10-14T10:00:00Z",
    "url": "https://github.com/juicetheforce/golem-studio/releases/tag/v0.9.2",
    "changes": [{"version": "0.9.2", "items": ["Turn a picture of a prop into a 3D model",
                                               "Send it to your computer as a GLB file, ready for Godot"]},
                {"version": "0.9.1", "items": ["Six example pictures, one for each style"]}],
    "invoke": {"current": "6.14.2", "new": "6.14.3", "changes": True},
    "python": {"old": "3.12.14", "new": "3.12.16"},
    "driver": {"installed": "595.99", "needs": 580, "ok": True, "text": "595.99 installed; this version needs 580 or newer. OK"},
    "packages": INVOKE_PREVIEW["packages"], "invoke_ahead": None,
}
RELEASES = {
    "studio": "0.9.2", "previous_studio": "0.9.0", "restores_db": True,
    "current": {"id": "invokeai-6.14.3-bbbb", "version": "6.14.3", "source": "update", "python": "3.12.14",
                "built": "2026-10-12T14:02:00+02:00", "size_mb": 7900, "db_copy_at": None},
    "previous": {"id": "invokeai-6.14.2-aaaa", "version": "6.14.2", "source": "installer", "python": "3.12.14",
                 "built": "2026-09-28T10:00:00+02:00", "size_mb": 7800, "db_copy_at": "2026-10-12T14:02:00+02:00"},
}
VERIFY = {"at": "2026-10-12T14:10:00+02:00", "checks": [
    {"id": "service", "status": "ok", "label": "Service installed, never starts on its own", "detail": "static · active"},
    {"id": "invoke", "status": "ok", "label": "InvokeAI 6.14.2 answers on port 8188", "detail": "local and 192.0.2.10"},
    {"id": "models", "status": "ok", "label": "Models registered with InvokeAI", "detail": "23"},
    {"id": "torch", "status": "ok", "label": "PyTorch sees the GPU", "detail": "2.7.1+cu128 · RTX 4090"},
    {"id": "driver", "status": "ok", "label": "NVIDIA driver", "detail": "595.99 · PyTorch cu128 needs >= 525"},
    {"id": "folders", "status": "ok", "label": "Folders present", "detail": "models, invoke/, user, images"},
    {"id": "disk", "status": "warn", "label": "Disk space: 18 GB free in ~/golem-studio", "detail": "updates need 20 GB"},
    {"id": "rollback", "status": "ok", "label": "Previous version kept for rollback", "detail": "6.14.1"}]}
MODELS = {"registered": [
    {"path": "/home/r/golem-studio-models/checkpoints/noobaiXLNAIXL_vPred10Version.safetensors",
     "name": "noobaiXLNAIXL_vPred10Version", "type": "main", "base": "sdxl", "vpred": True},
    {"path": "/home/r/golem-studio-models/loras/sdxl_detail_slider.safetensors", "name": "sdxl_detail_slider",
     "type": "lora", "base": "sdxl", "vpred": False}],
    "already_known": 21, "duplicates": [], "failed": [],
    "missing": [{"name": "old_test_lora", "path": "/home/r/golem-studio-models/loras/old_test_lora.safetensors"}],
    "total": 23, "by_type": {"main": 9, "lora": 12, "vae": 1, "embedding": 1}, "at": "2026-10-12T12:38:00+0200"}
FOLDERS = ["checkpoints", "clip_vision", "configs", "controlnet", "diffusion_models", "embeddings", "loras",
           "latent_upscale_models", "model_patches", "style_models", "text_encoders", "upscale_models", "vae", "vae_approx"]


def _file(name, size, kind, base, folder, vpred=False, dup=None, same_drive=True, companions=(), readable=True):
    label = {"checkpoint": "Checkpoint", "lora": "LoRA", "unknown": "Unknown"}[kind] + (" · " + base if base else "")
    return {"path": "/home/r/Downloads/" + name, "name": name, "size": size, "mtime": int(time.time()) - 600,
            "inspect": {"kind": kind, "base": base, "label": label, "folder": folder, "vpred": vpred, "ztsnr": vpred,
                        "trained": "", "readable": readable},
            "duplicate": dup, "same_drive": same_drive,
            "companions": [{"name": c, "size": 412000} for c in companions]}


SCAN = {"dir": "/home/r/Downloads", "models_dir": "/home/r/golem-studio-models", "free_mb": 38912, "folders": FOLDERS,
        "files": [_file("waiIllustriousSDXL_v160.safetensors", 6938040682, "checkpoint", "SDXL", "checkpoints",
                        companions=["waiIllustriousSDXL_v160.preview.png"]),
                  _file("add-detail-xl.safetensors", 228 * 1048576, "lora", "SDXL", "loras"),
                  _file("noobaiXL_vpred_merge.safetensors", 6938040000, "checkpoint", "SDXL", "checkpoints", vpred=True),
                  _file("mystery_model_final2.safetensors", 2254857830, "unknown", "", ""),
                  _file("sdxl_detail_slider.safetensors", 228 * 1048576, "lora", "SDXL", "loras",
                        dup={"how": "contents", "path": "loras/sdxl_detail_slider.safetensors"})],
        "skipped": [{"path": "/home/r/Downloads/old_model.ckpt", "name": "old_model.ckpt",
                     "reason": "a .ckpt file can run code when it's loaded; only .safetensors and .gguf are imported"},
                    {"path": "/home/r/Downloads/flux1-dev-Q8_0.gguf.part", "name": "flux1-dev-Q8_0.gguf.part",
                     "reason": "still downloading"}]}
EMPTY_SCAN = dict(SCAN, files=[], skipped=[])
IMPORT_JOB = [
    {"event": "step", "id": "file", "n": 1, "of": 3, "text": "waiIllustriousSDXL_v160.safetensors"},
    {"event": "progress", "file": "waiIllustriousSDXL_v160.safetensors", "phase": "copying", "done_mb": 2210, "total_mb": 6617},
    {"event": "progress", "file": "waiIllustriousSDXL_v160.safetensors", "phase": "verifying", "done_mb": 5100, "total_mb": 6617},
    {"event": "result", "file": "waiIllustriousSDXL_v160.safetensors", "folder": "checkpoints", "status": "imported", "reason": ""},
    {"event": "step", "id": "file", "n": 2, "of": 3, "text": "add-detail-xl.safetensors"},
    {"event": "result", "file": "add-detail-xl.safetensors", "folder": "loras", "status": "failed",
     "reason": "already in loras/ as add-detail-xl.safetensors"},
    {"event": "step", "id": "sync", "n": 3, "of": 3, "text": "Registering with InvokeAI"},
    {"event": "line", "text": "Registered 1 new model(s) in place; 23 already known to InvokeAI."},
    {"event": "done", "exit": 1, "message": "add-detail-xl.safetensors: already in loras/ as add-detail-xl.safetensors"}]
PLAN = {"remove": [{"path": "/home/r/golem-studio", "exists": True, "size_mb": 8100, "purge": None, "phrase": None}],
        "keep": [{"path": "/home/r/golem-studio-models", "exists": True, "size_mb": 62464, "purge": "--purge-models", "phrase": "delete models"},
                 {"path": "/home/r/Pictures/golem-studio", "exists": True, "size_mb": 4300, "purge": "--purge-images", "phrase": "delete images"},
                 {"path": "/home/r/golem-studio-user", "exists": True, "size_mb": 210, "purge": "--purge-user", "phrase": "delete settings"}]}


def status(**over):
    s = copy.deepcopy(BASE)
    for k, v in over.items():
        if k == "gpu":
            s["gpu"].update(v)
        else:
            s[k] = v
    return s


def scenarios():
    off_gpu = {"vram_used_mb": 1766, "util": 1, "temp_c": 38, "invoke_vram_mb": 0}
    return {
        "running": {"status": status()},
        "generating": {"status": status(queue={"pending": 2, "in_progress": 1, "waiting": 0, "item_id": 7,
                                               "started_at": "2026-09-28 12:52:09"},
                                        gpu={"util": 97, "temp_c": 66, "vram_used_mb": 11366, "invoke_vram_mb": 9318})},
        "waiting": {"status": status(stop_waiting=True, operation="stop",
                                     queue={"pending": 1, "in_progress": 1, "waiting": 0, "item_id": 7, "started_at": None},
                                     gpu={"util": 97, "temp_c": 66})},
        "off": {"status": status(state="off", uptime_s=None, queue=None, gpu=off_gpu)},
        "busy": {"status": status(state="off", uptime_s=None, queue=None,
                                  gpu={"vram_used_mb": 19046, "util": 94, "temp_c": 71, "invoke_vram_mb": 0, "busy": True})},
        "starting": {"status": status(state="starting", operation="start", uptime_s=None, queue=None,
                                      gpu={"vram_used_mb": 4403, "util": 9, "temp_c": 41, "invoke_vram_mb": 2662})},
        "stopping": {"status": status(state="stopping", operation="stop", uptime_s=None, queue=None,
                                      gpu={"vram_used_mb": 5324, "util": 1, "temp_c": 42})},
        "failed": {"status": status(state="failed", uptime_s=None, queue=None, gpu=off_gpu,
                                    failure={"exit_code": 1, "at": int(time.time()) - 600,
                                             "last_error": "torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 3.50 GiB. GPU 0 has a total capacity of 23.52 GiB of which 1.21 GiB is free"})},
        "driver-old": {"status": status(), "preview": dict(PREVIEW,
                       python={"old": "3.12.14", "new": "3.13"},
                       driver={"installed": "575.64", "cuda": "cu130", "needs": 580, "ok": False,
                               "text": "575.64 installed, but PyTorch cu130 needs >= 580. Update the NVIDIA driver first."},
                       packages={"key": [{"name": "invokeai", "old": "6.14.2", "new": "6.15.0"},
                                         {"name": "torch", "old": "2.7.1+cu128", "new": "2.9.1+cu130"}],
                                 "other": [{"name": "x%d" % i, "old": "1", "new": "2"} for i in range(31)],
                                 "unchanged_key": {}})},
        "up-to-date": {"status": status(), "preview": {"update": False, "current": "0.9.0", "latest": "0.9.0", "invoke_ahead": None}},
        "ahead": {"status": status(), "preview": {"update": False, "current": "0.9.0", "latest": "0.9.0", "invoke_ahead": AHEAD}},
        "no-notes": {"status": status(), "invoke_preview": dict(INVOKE_PREVIEW, notes=None)},
        "downloads": {"status": status(), "scan": SCAN, "jobs": {"models": IMPORT_JOB}},
        "downloads-off": {"status": status(state="off", uptime_s=None, queue=None, gpu=off_gpu),
                          "scan": dict(SCAN, files=[dict(f, same_drive=False) for f in SCAN["files"]])},
    }


def load():
    path = os.environ.get("FAKE_GS_SCENARIO")
    sc = json.loads(Path(path).read_text()) if path else scenarios()["running"]
    return sc, path


def job_run(sc, args):
    RUN.mkdir(parents=True, exist_ok=True)
    jid = f"{time.strftime('%Y%m%d-%H%M%S')}-{args[0]}-{os.getpid()}"
    (RUN / f"{jid}.cmd").write_text(" ".join(args) + "\n")
    events = RUN / f"{jid}.jsonl"
    script = sc.get("jobs", {}).get(args[0], [{"event": "done", "exit": 0, "message": ""}])
    pid = os.fork()
    if pid == 0:        # the "unit": write the events slowly, detached from the app
        os.setsid()
        with open(events, "a") as f:
            for ev in script:
                time.sleep(float(ev.pop("delay", 0.3)) if isinstance(ev, dict) else 0.3)
                f.write(json.dumps(ev) + "\n")
                f.flush()
                if ev.get("event") == "done":
                    (RUN / f"{jid}.exit").write_text(f"{ev.get('exit', 0)}\n")
        os._exit(0)
    print(json.dumps({"id": jid, "events": str(events)}))


def main(argv):
    if argv[:1] == ["--write"]:
        out = Path(argv[1])
        out.mkdir(parents=True, exist_ok=True)
        for name, sc in scenarios().items():
            (out / f"{name}.json").write_text(json.dumps(sc, indent=1))
        return 0
    sc, path = load()
    if path:
        with open(path + ".calls", "a") as f:
            f.write(" ".join(argv) + "\n")
    cmd = argv[:3]
    if argv[:2] == ["status", "--json"]:
        print(json.dumps(sc.get("status", status())))
    elif argv[:1] == ["update"] and "--quick" in argv:
        p = sc.get("preview", PREVIEW)
        print(json.dumps({k: p.get(k) for k in ("update", "current", "latest", "published", "url")}))
    elif argv[:1] == ["update"] and "--invoke" in argv:
        print(json.dumps(sc.get("invoke_preview", INVOKE_PREVIEW)))
    elif argv[:1] == ["update"]:
        print(json.dumps(sc.get("preview", PREVIEW)))
    elif argv[:2] == ["releases", "--json"]:
        print(json.dumps(sc.get("releases", RELEASES)))
    elif argv[:2] == ["verify", "--json"]:
        print(json.dumps(sc.get("verify", VERIFY)))
    elif argv[:1] == ["verify"]:
        print("== golem-studio verify (fake)\nunit:      static / active\nport:      8188")
    elif cmd == ["models", "last", "--json"]:
        print(json.dumps(sc.get("models_last", MODELS)))
    elif argv[:3] == ["models", "scan", "--json"]:
        scan = sc.get("scan", EMPTY_SCAN)
        paths = argv[3:]
        if paths:       # chosen or dropped files: the scenario's entries for those names
            names = {os.path.basename(p) for p in paths}
            scan = dict(scan, dir=None, files=[f for f in scan["files"] if f["name"] in names],
                        skipped=[f for f in scan["skipped"] if f["name"] in names])
        print(json.dumps(scan))
    elif argv[:2] == ["models", "dismiss"]:
        pass
    elif argv[:3] == ["uninstall", "--plan", "--json"]:
        print(json.dumps(sc.get("plan", PLAN)))
    elif argv[:1] == ["logs"]:
        now = time.time()
        for age, src, lvl, msg in sc.get("logs", LOGS):
            print(json.dumps({"t": now - age, "level": lvl, "source": src, "msg": msg}), flush=True)
        if "--follow" in argv:
            time.sleep(3600)
    elif argv[:2] == ["job", "run"]:
        job_run(sc, argv[2:])
    elif argv[:2] == ["job", "list"]:
        print(json.dumps(sc.get("job_list", [])))
    elif argv[:1] in (["open"], ["stop"]):
        pass
    else:
        print(f"fake golem-studio: unhandled {argv}", file=sys.stderr)
        return 64
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
