"""lib/studio_server.py's page server, on its own: no InvokeAI needed. Run by tests/studio.bats."""
import asyncio
import json
import os
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "lib"))
import studio_server  # noqa: E402


async def invoke(scope, receive, send):
    await send({"type": "http.response.start", "status": 299, "headers": []})
    await send({"type": "http.response.body", "body": b"InvokeAI"})


def ask(path, method="GET", web=studio_server.WEB, kind="http", folders=None):
    sent = []

    async def send(message):
        sent.append(message)

    asyncio.run(studio_server.Studio(invoke, web, folders)({"type": kind, "path": path, "method": method}, None, send))
    return sent[0]["status"], dict(sent[0]["headers"]), sent[1]["body"]


class StudioServer(unittest.TestCase):
    def test_the_page_and_its_files(self):
        status, headers, body = ask("/studio/")
        self.assertEqual(status, 200)
        self.assertIn(b"<title>Golem Studio</title>", body)
        self.assertEqual(headers[b"cache-control"], b"no-cache")
        for name, kind in (("studio.js", b"text/javascript"), ("recipes.js", b"text/javascript"),
                           ("studio.css", b"text/css"), ("icon.svg", b"image/svg+xml")):
            status, headers, body = ask("/studio/" + name)
            self.assertEqual(status, 200, name)
            self.assertTrue(headers[b"content-type"].startswith(kind), name)
            self.assertEqual(int(headers[b"content-length"]), len(body))

    def test_the_page_only_loads_its_own_files(self):
        page = ask("/studio/")[2].decode()
        self.assertNotIn("http://", page)
        self.assertNotIn("https://", page)
        self.assertNotIn("<style", page)

    def test_everything_else_goes_to_invoke(self):
        for path in ("/", "/api/v1/app/version", "/studios", "/studio.js", "/assets/studio/x"):
            self.assertEqual(ask(path)[0], 299, path)
        self.assertEqual(ask("/studio/", kind="websocket")[0], 299)

    def test_studio_without_the_slash_redirects(self):
        status, headers, _ = ask("/studio")
        self.assertEqual((status, headers[b"location"]), (307, b"/studio/"))

    def test_never_a_file_outside_the_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = os.path.join(tmp, "web")
            os.mkdir(web)
            for name in ("secret", "web-secret"):
                with open(os.path.join(tmp, name), "w") as f:
                    f.write("secret")
            os.symlink(os.path.join(tmp, "secret"), os.path.join(web, "link"))
            for path in ("../secret", "/" + tmp + "/secret", "../web-secret", "link", ".", "..", "missing", "x/../../secret"):
                self.assertEqual(ask("/studio/" + path, web=web)[0], 404, path)

    def test_how_much_space_it_takes(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.mkdir(os.path.join(tmp, "images"))
            for name, n in (("a", 10), ("images/b", 32)):
                with open(os.path.join(tmp, name), "w") as f:
                    f.write("x" * n)
            self.assertEqual(studio_server.folder_size(tmp), 42)
            kinds = {"pictures": [tmp + "/images"], "models": [tmp + "/missing"], "program": [tmp]}
            status, _, body = ask("/studio/size", folders=lambda: kinds)
            self.assertEqual((status, json.loads(body)), (200, {"pictures": 32, "models": 0, "program": 10}))
            os.link(os.path.join(tmp, "a"), os.path.join(tmp, "a-again"))
            self.assertEqual(studio_server.folder_size(tmp), 42)
        self.assertEqual(ask("/studio/size")[0], 404)

    def test_only_reading(self):
        self.assertEqual(ask("/studio/", "POST")[0], 405)
        self.assertEqual(ask("/studio/", "HEAD")[::2], (200, b""))


if __name__ == "__main__":
    unittest.main()
