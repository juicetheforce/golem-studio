"""A tiny stand-in for InvokeAI's API: the model manager (for `models sync`) and the session
queue (for `status --json`, `queue` and the graceful stops).

State dir:
- models.json (the registered models) and installs.jsonl (every install request). A source
  containing "bad" fails; one containing "dup" fails as an already-installed duplicate; one
  containing "mystery" completes as type "unknown", as Invoke does with files it can't identify.
- queue.json: {"left": <images not finished>, "polls_per_item": <status reads per image>}. The
  first image is in progress, the rest pending; one finishes every polls_per_item status reads
  (0: never). Cancels are logged to cancels.jsonl.
- downloads.json, for `models sets|download|remove`: {"polls": <looks at the list of downloads until one is
  done>, "fail": {<part of a source>: <last line of its traceback>}}. A finished one joins models.json.
  hf_login holds what the Hugging Face check answers, tokens.jsonl what was sent to sign in, and removed.jsonl
  the keys of removed models.
Prints the port it listens on, then serves until killed.
"""
import json
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

state = sys.argv[1]
jobs = {}
polls = [0]
downloads = {}


def read(name, otherwise):
    try:
        with open(os.path.join(state, name)) as f:
            return json.load(f)
    except FileNotFoundError:
        return otherwise


def write(name, value):
    with open(os.path.join(state, name), "w") as f:
        json.dump(value, f)


def note(name, value):
    with open(os.path.join(state, name), "a") as f:
        f.write(json.dumps(value) + "\n")


def look_at_downloads():
    """One look at the list: each download moves on by one."""
    plan = read("downloads.json", {})
    for job in downloads.values():
        if job["status"] != "downloading":
            continue
        job["looks"] += 1
        job["bytes"] = job["total_bytes"] * job["looks"] // max(plan.get("polls", 1), 1)
        why = next((w for part, w in plan.get("fail", {}).items() if part in job["source"]["url"]), None)
        if why:
            job.update(status="error", error_reason="Exception", error_traceback="Traceback\n" + why)
        elif job["looks"] >= plan.get("polls", 1):
            job["status"] = "completed"
            models = read("models.json", [])
            models.append({"key": f"k{job['id']}", "name": job["name"], "source": job["source"]["url"], "type": "main", "base": "x"})
            write("models.json", models)
    return list(downloads.values())


def queue_state():
    try:
        with open(os.path.join(state, "queue.json")) as f:
            return json.load(f)
    except FileNotFoundError:
        return {"left": 0, "polls_per_item": 0}


def save_queue(q):
    with open(os.path.join(state, "queue.json"), "w") as f:
        json.dump(q, f)


def log_cancel(what):
    with open(os.path.join(state, "cancels.jsonl"), "a") as f:
        f.write(json.dumps({"cancel": what}) + "\n")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/api/v1/app/version":
            return self.send({"version": "fake"})
        if url.path == "/api/v2/models/":
            with open(os.path.join(state, "models.json")) as f:
                return self.send({"models": json.load(f)})
        if url.path == "/api/v2/models/install":
            return self.send(look_at_downloads())
        if url.path == "/api/v2/models/hf_login":
            return self.send(read("hf_login", "valid"))
        if url.path.startswith("/api/v2/models/install/"):
            return self.send(jobs[int(url.path.rsplit("/", 1)[1])])
        if url.path == "/api/v1/queue/default/status":
            q = queue_state()
            k = q.get("polls_per_item", 0)
            if q["left"] > 0 and k:
                polls[0] += 1
                if polls[0] % k == 0:
                    q["left"] -= 1
                    save_queue(q)
            left = q["left"]
            return self.send({"queue": {"queue_id": "default", "item_id": q.get("current_id", 7) if left else None,
                                        "batch_id": "b" if left else None, "session_id": None,
                                        "pending": max(left - 1, 0), "in_progress": 1 if left else 0,
                                        "waiting": 0, "completed": 3, "failed": 0, "canceled": 0,
                                        "total": left + 3, "user_pending": 99, "user_in_progress": 99},
                              "processor": {"is_started": True, "is_processing": bool(left)}})
        if url.path == "/api/v1/queue/default/current":
            q = queue_state()
            if not q["left"]:
                return self.send(None)
            return self.send({"item_id": q.get("current_id", 7), "status": "in_progress",
                              "started_at": "2026-09-28 12:52:09.123"})
        self.send({"detail": "not found"}, 404)

    def do_PUT(self):
        url = urllib.parse.urlparse(self.path)
        q = queue_state()
        if url.path == "/api/v1/queue/default/cancel_all_except_current":
            log_cancel("all_except_current")
            canceled = max(q["left"] - 1, 0)
            q["left"] = min(q["left"], 1)
            save_queue(q)
            return self.send({"canceled": canceled})
        if url.path.startswith("/api/v1/queue/default/i/") and url.path.endswith("/cancel"):
            log_cancel(url.path.split("/")[-2])
            q["left"] = max(q["left"] - 1, 0)
            save_queue(q)
            return self.send({"item_id": int(url.path.split("/")[-2]), "status": "canceled"})
        self.send({"detail": "not found"}, 404)

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(url.query)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        if url.path == "/api/v2/models/hf_login":
            note("tokens.jsonl", body)
            return self.send("valid" if body["token"] == "hf_good" else "invalid")
        if url.path.startswith("/api/v2/models/install/") and url.path.endswith("/resume"):
            downloads[int(url.path.split("/")[-2])]["status"] = "downloading"
            return self.send({})
        if url.path != "/api/v2/models/install":
            return self.send({"detail": "not found"}, 404)
        source = q["source"][0]
        if os.path.exists(os.path.join(state, "downloads.json")):
            jid = len(downloads) + 1
            downloads[jid] = {"id": jid, "status": "downloading", "source": {"type": "url", "url": source}, "looks": 0,
                              "bytes": 0, "total_bytes": 1000, "name": body.get("name")}
            note("installs.jsonl", {"source": source, "body": body})
            return self.send(downloads[jid])
        with open(os.path.join(state, "installs.jsonl"), "a") as f:
            f.write(json.dumps({"source": source, "inplace": q.get("inplace", [""])[0], "body": body}) + "\n")
        jid = len(jobs) + 1
        name = os.path.splitext(os.path.basename(source))[0]
        if "bad" in source:
            job = {"id": jid, "status": "error", "error_reason": "ValueError",
                   "error_traceback": "Traceback (most recent call last):\nValueError: Unable to determine model type\n"}
        elif "dup" in source:
            job = {"id": jid, "status": "error", "error_reason": "DuplicateModelException",
                   "error_traceback": "Traceback (most recent call last):\ninvokeai.x.DuplicateModelException: "
                                      f"A model with path '{source}' is already installed\n"}
        else:
            job = {"id": jid, "status": "completed",
                   "config_out": {"name": name, "type": "main", "base": "sdxl", "path": source}}
            if "mystery" in source:
                job["config_out"].update(type="unknown", base="unknown")
        jobs[jid] = job
        self.send({"id": jid, "status": "waiting"})

    def do_DELETE(self):
        key = urllib.parse.urlparse(self.path).path.rsplit("/", 1)[1]
        write("models.json", [m for m in read("models.json", []) if m["key"] != key])
        note("removed.jsonl", key)
        self.send_response(204)
        self.end_headers()


server = HTTPServer(("127.0.0.1", 0), Handler)
print(server.server_address[1], flush=True)
server.serve_forever()
