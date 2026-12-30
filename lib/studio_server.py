"""Start InvokeAI with Golem Studio's own page added at /studio/.

The service and the smoke test run this with the current release's Python, in place of
`invokeai-web`, with the same arguments. InvokeAI itself is untouched: everything outside /studio
goes straight to it. The page (the web/ folder) is static files; it talks to InvokeAI's own API from
the browser, so there is one process, one port and one thing to stop.
"""
import asyncio
import json
import mimetypes
import os
import sys

PREFIX = "/studio"
WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml"}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
       "img-src 'self' blob: data:; font-src 'self'; media-src 'self' blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")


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


class Studio:
    """ASGI: /studio and /studio/… from the web folder, everything else to InvokeAI.

    folders: gives the folders by kind (pictures, models, program). /studio/size says how much is in them."""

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
        if scope["method"] not in ("GET", "HEAD"):
            await self._answer(send, 405, [(b"allow", b"GET, HEAD")])
            return
        if path == PREFIX + "/size" and self.folders:
            size = await asyncio.to_thread(space, self.folders())
            await self._answer(send, 200, [(b"content-type", b"application/json"), (b"cache-control", b"no-store")],
                               json.dumps(size).encode(), scope["method"] == "HEAD")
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
