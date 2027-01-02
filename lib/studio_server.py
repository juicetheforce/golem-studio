"""Start InvokeAI with Golem Studio's own page added at /studio/.

The service and the smoke test run this with the current release's Python, in place of
`invokeai-web`, with the same arguments. InvokeAI itself is untouched: everything outside /studio
goes straight to it. The page (the web/ folder) is static files; it talks to InvokeAI's own API from
the browser, so there is one process, one port and one thing to stop. Only the 3D models that are brought
in are kept here, next to InvokeAI's pictures, because InvokeAI has no place for them.
"""
import asyncio
import hashlib
import json
import mimetypes
import os
import re
import sys
import tempfile
from urllib.parse import parse_qs

PREFIX = "/studio"
WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml"}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
       "img-src 'self' blob: data:; font-src 'self'; media-src 'self' blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")

GLB = "model/gltf-binary"
MOST = 512 * 1024 * 1024        # bytes of one 3D model


def page_file(path, web=WEB):
    """The file for a request path under /studio/, or None. Never one outside the web folder."""
    name = path[len(PREFIX) + 1:] or "index.html"
    root = os.path.realpath(web)
    file = os.path.realpath(os.path.join(root, name))
    return file if file.startswith(root + os.sep) and os.path.isfile(file) else None


def folder_size(folder, seen=None):
    """The bytes of every file in a folder. One that goes away meanwhile counts for nothing.

    seen: the files counted already. uv links the same file into its cache and into each release,
    and one folder can lie inside another; both take the space once."""
    seen = set() if seen is None else seen
    total = 0
    for base, _, names in os.walk(folder):
        for name in names:
            try:
                file = os.lstat(os.path.join(base, name))
            except OSError:
                continue
            if (file.st_dev, file.st_ino) not in seen:
                seen.add((file.st_dev, file.st_ino))
                total += file.st_size
    return total


def space(folders):
    """The bytes of each kind of folder: {kind: [folder, …]} → {kind: bytes}. No file counts twice."""
    seen = set()
    return {kind: sum(folder_size(f, seen) for f in some) for kind, some in folders.items()}


def folders():
    """Where everything is. The service names Golem Studio's own folders; without it only InvokeAI's are known."""
    from invokeai.app.services.config import get_config
    config = get_config()
    program = [os.environ[k] for k in ("GOLEM_STUDIO_HOME", "GOLEM_STUDIO_USER") if os.environ.get(k)]
    return {"pictures": [str(config.outputs_path)],
            "models": [os.environ.get("GOLEM_STUDIO_MODELS") or str(config.models_path)],
            **({"program": program} if program else {})}


def model_name(name, digest):
    """What a brought-in 3D model is called on disk: its own name, made safe, and part of its checksum.

    The same file brought in again is the same file here, and one is never written over by another."""
    plain = re.sub(r"[^a-z0-9]+", "-", re.sub(r"\.glb$", "", name.lower())).strip("-")[:60].strip("-")
    return f"{plain or 'model'}-{digest[:16]}.glb"


class Refused(Exception):
    """A 3D model that can't be taken: the status to answer with, and why, for the person."""

    def __init__(self, status, why):
        super().__init__(why)
        self.status = status


class Studio:
    """ASGI: /studio and /studio/… from the web folder, everything else to InvokeAI.

    folders: gives the folders by kind (pictures, models, program). /studio/size says how much is in them, and the 3D models
    are in "3d" in the first folder of the pictures: POST /studio/3d?name=… keeps one, GET /studio/3d/<file> gives it back.
    Nothing here deletes one."""

    def __init__(self, app, web=WEB, folders=None):
        self.app = app
        self.web = web
        self.folders = folders

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] != "http" or not (path == PREFIX or path.startswith(PREFIX + "/")):
            await self.app(scope, receive, send)
            return
        if path == PREFIX:
            await self._answer(send, 307, [(b"location", PREFIX.encode() + b"/")])
            return
        if path == PREFIX + "/3d" and self.folders:
            await self._keep(scope, receive, send)
            return
        if scope["method"] not in ("GET", "HEAD"):
            await self._answer(send, 405, [(b"allow", b"GET, HEAD")])
            return
        if path == PREFIX + "/size" and self.folders:
            size = await asyncio.to_thread(space, self.folders())
            await self._answer(send, 200, [(b"content-type", b"application/json"), (b"cache-control", b"no-store")],
                               json.dumps(size).encode(), scope["method"] == "HEAD")
            return
        if path.startswith(PREFIX + "/3d/") and self.folders:
            await self._model(path[len(PREFIX) + 4:], send, scope["method"] == "HEAD")
            return
        file = page_file(path, self.web)
        if file is None:
            await self._answer(send, 404, [(b"content-type", b"text/plain")], b"Not found")
            return
        with open(file, "rb") as f:
            body = f.read()
        kind = TYPES.get(os.path.splitext(file)[1]) or mimetypes.guess_type(file)[0] or "application/octet-stream"
        # no-cache: the browser asks again each time, so an upgrade shows up straight away.
        headers = [(b"content-type", kind.encode()), (b"cache-control", b"no-cache"),
                   (b"content-security-policy", CSP.encode()), (b"x-content-type-options", b"nosniff")]
        await self._answer(send, 200, headers, body, scope["method"] == "HEAD")

    def _models(self):
        return os.path.join(self.folders()["pictures"][0], "3d")

    async def _keep(self, scope, receive, send):
        """Keep the 3D model that's being sent, and say what it's called from now on."""
        async def say(status, what, more=()):
            await self._answer(send, status, [(b"content-type", b"application/json"), (b"cache-control", b"no-store"), *more], json.dumps(what).encode())
        if scope["method"] != "POST":
            await say(405, {"detail": "Only for bringing in a model."}, [(b"allow", b"POST")])
            return
        headers = dict(scope.get("headers") or [])
        try:
            # A page from elsewhere can't send this type without asking first, and that question gets a 405.
            if headers.get(b"content-type", b"").split(b";")[0].strip().lower() != GLB.encode():
                raise Refused(415, "That isn't a GLB file.")
            name = parse_qs(scope.get("query_string", b"").decode("latin-1")).get("name", [""])[0]
            await say(200, {"file": await self._receive(name, receive)})
        except Refused as e:
            await say(e.status, {"detail": str(e)})
        except OSError:
            await say(507, {"detail": "The model couldn't be saved. The disk may be full."})

    async def _receive(self, name, receive):
        folder = self._models()
        os.makedirs(folder, exist_ok=True)
        digest, size, start = hashlib.sha256(), 0, b""
        fd, coming = tempfile.mkstemp(prefix=".coming-", dir=folder)
        try:
            with os.fdopen(fd, "wb") as f:
                more = True
                while more:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        raise Refused(400, "The model didn't arrive whole. Try again.")
                    part, more = message.get("body", b""), message.get("more_body", False)
                    size += len(part)
                    if size > MOST:
                        raise Refused(413, f"That file is bigger than {MOST // 1024 // 1024} MB.")
                    start = start if len(start) >= 12 else (start + part)[:12]
                    digest.update(part)
                    f.write(part)
            if len(start) < 12 or start[:4] != b"glTF" or int.from_bytes(start[4:8], "little") != 2:
                raise Refused(415, "That isn't a GLB file.")
            if int.from_bytes(start[8:12], "little") != size:
                raise Refused(400, "That GLB file isn't whole. Save it again and bring that one in.")
            kept = model_name(name, digest.hexdigest())
            os.chmod(coming, 0o644)
            os.replace(coming, os.path.join(folder, kept))
            return kept
        finally:
            if os.path.exists(coming):
                os.unlink(coming)

    async def _model(self, name, send, head):
        file = os.path.join(self._models(), name)
        if not re.fullmatch(r"[a-z0-9-]+\.glb", name) or not os.path.isfile(file):
            await self._answer(send, 404, [(b"content-type", b"application/json")], b'{"detail": "This 3D model is gone."}', head)
            return
        with open(file, "rb") as f:
            # A name belongs to one content for good, so the browser may keep it.
            await send({"type": "http.response.start", "status": 200, "headers": [
                (b"content-type", GLB.encode()), (b"cache-control", b"private, max-age=31536000, immutable"), (b"x-content-type-options", b"nosniff"),
                (b"content-length", str(os.fstat(f.fileno()).st_size).encode())]})
            while not head and (part := await asyncio.to_thread(f.read, 1024 * 1024)):
                await send({"type": "http.response.body", "body": part, "more_body": True})
        await send({"type": "http.response.body", "body": b""})

    @staticmethod
    async def _answer(send, status, headers, body=b"", head=False):
        headers = [*headers, (b"content-length", str(len(body)).encode())]
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": b"" if head else body})


def add_steps():
    """Register our own step for "Pick a piece". Without it everything else still works, so a failure is only logged."""
    import importlib.util
    import logging

    try:
        file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "studio_pick.py")
        spec = importlib.util.spec_from_file_location("golem_studio_pick", file)
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
    except Exception:
        logging.getLogger("InvokeAI").exception("Golem Studio's step for picking a piece didn't load")


def main():
    # InvokeAI builds its server with uvicorn.Config(app=…); wrap the app it passes.
    import uvicorn

    class Config(uvicorn.Config):
        def __init__(self, app, *args, **kwargs):
            super().__init__(Studio(app, folders=folders), *args, **kwargs)
            add_steps()          # by now InvokeAI has set itself up and loaded its own steps

    uvicorn.Config = Config

    from invokeai.app.run_app import run_app
    run_app()


if __name__ == "__main__":
    # The lib folder isn't a place for InvokeAI to import from.
    if sys.path and os.path.realpath(sys.path[0]) == os.path.dirname(os.path.realpath(__file__)):
        sys.path.pop(0)
    main()
