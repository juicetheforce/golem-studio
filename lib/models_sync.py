"""Register model files under ~/golem-studio-models with InvokeAI, in place (`golem-studio models sync`).

Files are never copied, moved or deleted: each unregistered file is installed with `inplace=true`,
so Invoke records its path. SDXL checkpoints carrying the `v_pred` marker are registered with
Prediction Type v_prediction, because Invoke 6.x always probes SDXL checkpoints as epsilon.
Registrations whose file has gone missing are reported, not removed.
Invoke also registers files it can't identify, as type "unknown", and calls that completed. Those
can't be used, so they are reported as failed, at every sync while the file is there.

Runs with the current release's Python; standard library only.
Exit status: 0 ok, 1 some registrations failed, 2 InvokeAI not reachable.
"""

import argparse
import json
import os
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

MODEL_EXTS = {".safetensors", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".sft"}
DONE = {"completed", "error", "cancelled"}


def api(base, method, path, body=None, timeout=30):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)


def has_vpred_marker(path):
    """True if a .safetensors header has the `v_pred` key (the marker ComfyUI also uses)."""
    if not path.lower().endswith(".safetensors"):
        return False
    try:
        with open(path, "rb") as f:
            (n,) = struct.unpack("<Q", f.read(8))
            if not 1 < n < 100_000_000:
                return False
            return "v_pred" in json.loads(f.read(n))
    except (OSError, ValueError, struct.error):
        return False


def model_files(root, skip):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and os.path.join(dirpath, d) != skip)
        for name in sorted(filenames):
            if not name.startswith(".") and os.path.splitext(name)[1].lower() in MODEL_EXTS:
                yield os.path.realpath(os.path.join(dirpath, name))


UNKNOWN = "InvokeAI can't tell what this file is, so it can't use it (damaged, or newer than this InvokeAI)"


def job_error(job):
    """What went wrong. Invoke's error_reason is only the exception's name; its message is in the traceback."""
    reason = job.get("error_reason")
    for line in reversed((job.get("error_traceback") or "").splitlines()):
        name, _, message = line.partition(": ")
        if reason and message and name.rsplit(".", 1)[-1] == reason:
            return message
    return job.get("error_reason") or job.get("error") or job.get("status") or "unknown error"


def notify(summary, body, urgency="normal"):
    try:
        subprocess.run(["notify-send", "--app-name=golem-studio", f"--urgency={urgency}", summary, body],
                       check=False, timeout=10, capture_output=True)
    except (OSError, subprocess.SubprocessError):
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--models-dir", required=True, help="your model folders (~/golem-studio-models)")
    ap.add_argument("--invoke-models-dir", required=True, help="Invoke's own folder, skipped")
    ap.add_argument("--json", action="store_true", help="machine-readable summary")
    ap.add_argument("--notify", action="store_true", help="desktop notification if anything changed")
    ap.add_argument("--timeout", type=float, default=1800, help="seconds to wait for registrations")
    ap.add_argument("--save", help="also write the summary (JSON, with a timestamp) to this file")
    args = ap.parse_args()

    base = f"http://127.0.0.1:{args.port}"
    root = os.path.realpath(args.models_dir)
    invoke_dir = os.path.realpath(args.invoke_models_dir)

    try:
        models = api(base, "GET", "/api/v2/models/").get("models", [])
    except (urllib.error.URLError, OSError, ValueError) as e:
        print(f"InvokeAI is not reachable on port {args.port}: {e}", file=sys.stderr)
        return 2

    known = {}
    missing = []
    unreadable = []   # registered earlier, but Invoke couldn't identify them
    for m in models:
        p = m.get("path") or ""
        full = os.path.realpath(p if os.path.isabs(p) else os.path.join(invoke_dir, p))
        known[full] = m
        if full.startswith(root + os.sep) and not full.startswith(invoke_dir + os.sep) and not os.path.exists(full):
            missing.append({"name": m.get("name"), "path": full})
        elif full.startswith(root + os.sep) and m.get("type") == "unknown":
            unreadable.append({"path": full, "error": UNKNOWN})

    jobs = []
    for path in model_files(root, invoke_dir):
        if path in known:
            continue
        vpred = has_vpred_marker(path)
        config = {"prediction_type": "v_prediction"} if vpred else {}
        query = urllib.parse.urlencode({"source": path, "inplace": "true"})
        try:
            job = api(base, "POST", f"/api/v2/models/install?{query}", body=config)
            jobs.append({"id": job["id"], "path": path, "vpred": vpred, "status": job.get("status", "waiting")})
        except (urllib.error.URLError, OSError, ValueError, KeyError) as e:
            jobs.append({"id": None, "path": path, "vpred": vpred, "status": "error", "error": str(e)})

    deadline = time.monotonic() + args.timeout
    pending = [j for j in jobs if j["id"] is not None]
    unreachable_since = None
    while pending and time.monotonic() < deadline:
        time.sleep(1)
        for j in list(pending):
            try:
                job = api(base, "GET", f"/api/v2/models/install/{j['id']}")
                unreachable_since = None
            except (urllib.error.URLError, OSError, ValueError):
                # InvokeAI was stopped mid-sync: give up quietly; the next start picks up where this left off.
                unreachable_since = unreachable_since or time.monotonic()
                if time.monotonic() - unreachable_since > 20:
                    print("InvokeAI stopped during the sync; unfinished files are registered at the next start.",
                          file=sys.stderr)
                    return 2
                continue
            j["status"] = job.get("status", j["status"])
            if j["status"] in DONE:
                cfg = job.get("config_out") or {}
                j["name"], j["type"], j["base"] = cfg.get("name"), cfg.get("type"), cfg.get("base")
                if j["status"] != "completed":
                    j["error"] = job_error(job)
                elif j["type"] == "unknown":
                    j["status"], j["error"] = "error", UNKNOWN
                pending.remove(j)
    for j in pending:
        j["status"], j["error"] = "error", "timed out waiting for InvokeAI"

    registered = [j for j in jobs if j["status"] == "completed"]
    duplicates = [j for j in jobs if j["status"] != "completed" and "already" in (j.get("error") or "").lower()]
    failed = [j for j in jobs if j["status"] != "completed" and j not in duplicates]
    summary = {
        "registered": [{k: j.get(k) for k in ("path", "name", "type", "base", "vpred")} for j in registered],
        "already_known": len(known) - len(unreadable),
        "duplicates": [{"path": j["path"], "error": j.get("error")} for j in duplicates],
        "failed": [{"path": j["path"], "error": j.get("error")} for j in failed + unreadable],
        "missing": missing,
        "total": len(models) + len(registered),
        # Everything Invoke knows, by type (main, lora, vae, embedding, …), for the Models page.
        "by_type": dict(Counter([m.get("type") or "other" for m in models]
                                + [j.get("type") or "other" for j in registered])),
    }
    if args.save:
        # The app's Models page shows the last sync, including the one run in the background after a start.
        saved = dict(summary, at=time.strftime("%Y-%m-%dT%H:%M:%S%z"))
        os.makedirs(os.path.dirname(args.save), exist_ok=True)
        with open(args.save + ".part", "w") as f:
            json.dump(saved, f, indent=2)
        os.replace(args.save + ".part", args.save)

    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        print(f"Registered {len(registered)} new model(s) in place; {summary['already_known']} already known to InvokeAI.")
        for j in registered:
            what = " ".join(x for x in (j.get("base"), j.get("type")) if x)
            vp = ", v-prediction" if j["vpred"] else ""
            print(f"  + {j.get('name') or os.path.basename(j['path'])} ({what}{vp})  {j['path']}")
        for j in duplicates:
            print(f"  = already registered from another path: {j['path']}")
        for j in summary["failed"]:
            print(f"  ! failed: {j['path']}: {j.get('error')}")
        for m in missing:
            print(f"  ? registered but the file is missing: {m['name']}  {m['path']}")

    # Only what this sync found: a file already known to be unreadable doesn't notify at every start.
    if args.notify and (registered or failed or missing):
        parts = []
        if registered:
            parts.append(f"{len(registered)} new model(s) registered: "
                         + ", ".join((j.get("name") or os.path.basename(j["path"])) for j in registered[:5]))
        if failed:
            parts.append(f"{len(failed)} could not be registered (golem-studio models sync shows why)")
        if missing:
            parts.append(f"{len(missing)} registered model file(s) missing")
        notify("InvokeAI models", "\n".join(parts), "critical" if failed else "normal")

    return 1 if summary["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
