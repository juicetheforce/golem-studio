"""A tiny stand-in for InvokeAI's model-manager API, for `local-ig models sync` tests.

State dir: models.json (the registered models) and installs.jsonl (every install request).
A source containing "bad" fails; one containing "dup" fails as an already-installed duplicate.
Prints the port it listens on, then serves until killed.
"""
import json
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

state = sys.argv[1]
jobs = {}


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
        if url.path.startswith("/api/v2/models/install/"):
            return self.send(jobs[int(url.path.rsplit("/", 1)[1])])
        self.send({"detail": "not found"}, 404)

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        if url.path != "/api/v2/models/install":
            return self.send({"detail": "not found"}, 404)
        q = urllib.parse.parse_qs(url.query)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        source = q["source"][0]
        with open(os.path.join(state, "installs.jsonl"), "a") as f:
            f.write(json.dumps({"source": source, "inplace": q.get("inplace", [""])[0], "body": body}) + "\n")
        jid = len(jobs) + 1
        name = os.path.splitext(os.path.basename(source))[0]
        if "bad" in source:
            job = {"id": jid, "status": "error", "error_reason": "Unable to determine model type"}
        elif "dup" in source:
            job = {"id": jid, "status": "error", "error": "DuplicateModelException",
                   "error_reason": "A model with this hash is already installed"}
        else:
            job = {"id": jid, "status": "completed",
                   "config_out": {"name": name, "type": "main", "base": "sdxl", "path": source}}
        jobs[jid] = job
        self.send({"id": jid, "status": "waiting"})


server = HTTPServer(("127.0.0.1", 0), Handler)
print(server.server_address[1], flush=True)
server.serve_forever()
