"""The page's Models window for the command line: `golem-studio models sets|download|remove|sign-in`.

The list of models and sets is web/model-list.js, the same file the page reads, and InvokeAI does the
downloading, as it does for the page. So a download started here shows on the page, and the other way around.
The Hugging Face token is typed without showing it, or read from standard input; it's never an argument,
which other users of the computer could see and the shell would keep in its history.

Runs with the current release's Python; standard library only.
Exit status: 0 ok, 1 something failed, 2 InvokeAI not reachable, 64 wrong use.
"""

import argparse
import getpass
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BUSY = ("waiting", "downloading", "downloads_done", "running")
TOKENS_PAGE = "https://huggingface.co/settings/tokens"


class Unreachable(Exception):
    pass


class Api:
    def __init__(self, port):
        self.base = f"http://127.0.0.1:{port}/api/v2/models"

    def __call__(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(http_reason(e)) from None
        except OSError as e:
            raise Unreachable(str(e)) from None
        return json.loads(raw) if raw else None


def http_reason(error):
    """InvokeAI's own words for a refused request, if it gave any."""
    try:
        detail = json.loads(error.read()).get("detail")
    except (ValueError, AttributeError, OSError):
        detail = None
    return detail if isinstance(detail, str) else f"InvokeAI answered {error.code}"


def read_list(path):
    """web/model-list.js: everything after `export default` is JSON."""
    with open(path, encoding="utf-8") as f:
        text = f.read()
    return json.loads(text.split("\nexport default ", 1)[1].rstrip().rstrip(";"))


def source_key(source):
    """Where a download comes from, the same way for our list and for InvokeAI's (sourceKey in web/recipes.js)."""
    if isinstance(source, dict):
        if source.get("type") == "url":
            return source.get("url") or ""
        if source.get("type") == "hf":
            sub = source.get("subfolder")
            return (source.get("repo_id") or "") + (f"::{sub}" if sub else "")
        return ""
    return str(source or "")


def find_installed(spec, installed):
    """InvokeAI's record of a model, or None: the same rules as findInstalled in web/recipes.js."""
    def first(test):
        return next((c for c in installed if test(c)), None)

    def file(path):
        return str(path or "").split("/")[-1]

    found = first(lambda c: c.get("source") == spec["source"]) or first(
        lambda c: all(c.get(k) == spec[k] for k in ("name", "base", "type")))
    if not found and spec["type"] == "main":
        found = first(lambda c: c.get("base") == spec["base"] and c.get("type") == "main"
                      and file(c.get("path")) == file(spec["source"]))
    return found


def why_failed(job):
    """The reason a download failed, in plain words (whyFailed in web/models.js)."""
    trace = (job.get("error_traceback") or "").strip().splitlines()
    last = (trace[-1] if trace else "") or job.get("error") or job.get("error_reason") or ""
    everything = " ".join(str(x or "") for x in (last, job.get("error"), job.get("error_reason")))
    if re.search(r"\b40[13]\b|gated|restricted|unauthori[sz]ed|forbidden|access token", everything, re.I):
        return "Hugging Face refused the download. Accept the licence and check your sign-in, then try again."
    if re.search(r"no space", last, re.I):
        return "The disk is full."
    if re.search(r"Max retries|resolve|timed out|connection", last, re.I):
        host = re.search(r"host='([^']+)'", last)
        return f"Couldn't reach {host[1] if host else 'the site it comes from'}. Check that this computer is online, then try again."
    return re.sub(r"^[\w.]+(Error|Exception):\s*", "", last) or "The download failed."


def gb(n):
    return f"{n:.0f} GB" if n >= 10 else f"{n:.1f} GB" if n >= 1 else f"{n * 1000:.0f} MB"


class Sets:
    def __init__(self, listing, api):
        self.models, self.sets, self.licence = listing["models"], listing["sets"], listing["licencePage"]
        self.api = api
        self.installed, self.jobs = [], []

    def look(self):
        self.installed = self.api("GET", "/")["models"]
        self.jobs = self.api("GET", "/install")

    def have(self, model):
        return find_installed(self.models[model], self.installed)

    def missing(self, models):
        return [m for m in models if not self.have(m)]

    def size(self, models):
        return sum(self.models[m]["gb"] for m in models)

    def job(self, model):
        """The newest download of this model, or None."""
        key = source_key(self.models[model]["source"])
        mine = [j for j in self.jobs if source_key(j.get("source")) == key]
        return max(mine, key=lambda j: j["id"], default=None)

    def busy(self, model):
        job = self.job(model)
        return bool(job) and job.get("status") in BUSY and not self.have(model)

    def only_in(self, name):
        """What removing a set deletes: its installed models that no other complete set uses."""
        others = {m for o, s in self.sets.items() if o != name and not self.missing(s["models"]) for m in s["models"]}
        return [m for m in self.sets[name]["models"] if self.have(m) and m not in others]

    def named(self, command):
        for name, s in self.sets.items():
            if s["command"] == command:
                return name
        names = ", ".join(s["command"] for s in self.sets.values())
        print(f'There is no set "{command}". The sets are: {names}.', file=sys.stderr)
        raise SystemExit(64)


def show_sets(sets, on):
    rows = []
    for s in sets.sets.values():
        left = sets.missing(s["models"]) if on else []
        if not on:
            state = gb(sets.size(s["models"]))
        elif not left:
            state = "installed"
        elif any(sets.busy(m) for m in left):
            state = f"downloading, {gb(sets.size(left))} left"
        else:
            state = f"{gb(sets.size(left))} to download"
        rows.append((s["command"], state, s["title"] + (" (optional)" if s.get("optional") else "")))
    wide = [max(len(r[i]) for r in rows) for i in (0, 1)]
    for command, state, title in rows:
        print(f"  {command:<{wide[0]}}  {state:<{wide[1]}}  {title}")
    print()
    if on:
        print("Download one with: golem-studio models download <set>, or all for everything but the optional ones.")
    else:
        print("InvokeAI is off or still starting, so this can't say what's installed. To start it: golem-studio start")
    return 0


def sign_in_help(licence):
    return ("FLUX.3 needs a Hugging Face sign-in first:\n"
            f"  1. Sign in at Hugging Face and accept the licence: {licence}\n"
            f'  2. Make a token with "Read" access: {TOKENS_PAGE}\n'
            "  3. golem-studio models sign-in")


def sign_in(sets):
    if sys.stdin.isatty():
        print(f'Make a token with "Read" access on {TOKENS_PAGE}\nand accept the FLUX.3 licence: {sets.licence}')
        token = getpass.getpass("Paste the token here (it stays hidden), then press Enter: ").strip()
    else:
        token = sys.stdin.readline().strip()
    if not token:
        print("No token given; nothing changed.", file=sys.stderr)
        return 1
    result = sets.api("POST", "/hf_login", {"token": token})
    if result == "valid":
        print("Signed in to Hugging Face.")
        return 0
    print("Hugging Face didn't accept that token." if result == "invalid" else
          "That token couldn't be confirmed. Check that you copied all of it, and that this computer is online.",
          file=sys.stderr)
    return 1


def start_downloads(sets, models):
    """Ask InvokeAI for each model that isn't there or on its way. Returns {model: why not}."""
    failed = {}
    for m in models:
        if sets.busy(m):
            continue
        job = sets.job(m)
        try:
            if job and job.get("status") == "paused":
                sets.api("POST", f"/install/{job['id']}/resume")
            else:
                query = urllib.parse.urlencode({"source": sets.models[m]["source"]})
                sets.api("POST", f"/install?{query}", {"name": sets.models[m]["name"]})
        except RuntimeError as e:
            failed[m] = str(e)
    return failed


def download(sets, names, poll):
    if "all" in names:
        picked = [n for n, s in sets.sets.items() if not s.get("optional")] + [sets.named(n) for n in names if n != "all"]
    else:
        picked = [sets.named(n) for n in names]
    models = sets.missing(list(dict.fromkeys(m for n in picked for m in sets.sets[n]["models"])))
    if not models:
        print("Everything is downloaded.")
        return 0
    if any(sets.models[m].get("gated") and not sets.busy(m) for m in models):
        # "unknown" is Hugging Face not answering; the download itself then says what's wrong.
        if sets.api("GET", "/hf_login") == "invalid":
            print(sign_in_help(sets.licence), file=sys.stderr)
            return 1

    print(f"Downloading {len(models)} model{'' if len(models) == 1 else 's'}, {gb(sets.size(models))}. "
          "Ctrl+C leaves it running; stopping InvokeAI pauses it.")
    failed = start_downloads(sets, models)
    for m, why in failed.items():
        print(f"  ! {sets.models[m]['name']}: {why}", file=sys.stderr)
    return follow(sets, [m for m in models if m not in failed], failed, poll)


def follow(sets, waiting, failed, poll):
    """Say how far the downloads are until the last one ends."""
    live = sys.stdout.isatty()
    total, done_gb, said, gone_since = sets.size(waiting), 0.0, -10, None

    def line(text):
        print(("\r\033[K" if live else "") + text, flush=True)

    while waiting:
        time.sleep(poll)
        try:
            sets.look()
            gone_since = None
        except Unreachable:
            gone_since = gone_since or time.monotonic()
            if time.monotonic() - gone_since > 10 * poll:
                line("InvokeAI stopped, and the downloads with it. Start it and run this again to carry on.")
                return 2
            continue
        now = 0.0
        for m in list(waiting):
            spec, job = sets.models[m], sets.job(m) or {}
            status = job.get("status")
            if sets.have(m):
                line(f"  + {spec['name']}")
            elif status in BUSY:
                size = job.get("total_bytes") or spec["gb"] * 1e9
                part = 0 if status == "waiting" else min((job.get("bytes") or 0) / size, 1)
                now += spec["gb"] * part
                continue
            elif status == "completed":
                continue          # the list of models is a moment behind
            elif status == "paused":
                line(f"  ! {spec['name']}: paused. Run this again to carry on.")
                failed[m] = "paused"
            else:
                failed[m] = why_failed(job) if status == "error" else "cancelled"
                line(f"  ! {spec['name']}: {failed[m]}")
            waiting.remove(m)
            if m in failed:
                total -= spec["gb"]
            else:
                done_gb += spec["gb"]
        percent = int(100 * (done_gb + now) / total) if total else 100
        if live and waiting:
            print(f"\r\033[K  {percent}%, {gb(done_gb + now)} of {gb(total)}", end="", flush=True)
        elif waiting and percent >= said + 10:
            said = percent
            line(f"  {percent}%, {gb(done_gb + now)} of {gb(total)}")
    if failed:
        print(f"{len(failed)} could not be downloaded.", file=sys.stderr)
        return 1
    print("Everything asked for is downloaded.")
    return 0


def remove(sets, command, yes):
    name = sets.named(command)
    gone = sets.only_in(name)
    if not gone:
        some = any(sets.have(m) for m in sets.sets[name]["models"])
        print("Nothing to remove: other sets use its models." if some else "Nothing to remove: it isn't installed.")
        return 0
    print(f"This removes {', '.join(sets.models[m]['name'] for m in gone)} and frees about {gb(sets.size(gone))}. "
          "Your pictures stay, and you can download it again. A file you added yourself stays on the disk.")
    if not yes:
        if not sys.stdin.isatty():
            print("Nothing removed: run this in a terminal to confirm, or add --yes.", file=sys.stderr)
            return 1
        if not input("Remove it? [y/N] ").strip().lower().startswith("y"):
            print("Nothing removed.")
            return 0
    for m in gone:
        sets.api("DELETE", "/i/" + urllib.parse.quote(sets.have(m)["key"], safe=""))
    print("Removed.")
    return 0


def main():
    ap = argparse.ArgumentParser(prog="golem-studio models", description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, required=True, help=argparse.SUPPRESS)
    ap.add_argument("--list", required=True, help=argparse.SUPPRESS)
    ap.add_argument("--off", action="store_true", help=argparse.SUPPRESS)
    sub = ap.add_subparsers(dest="what", required=True)
    sub.add_parser("sets")
    sub.add_parser("sign-in")
    sub.add_parser("download").add_argument("set", nargs="+")
    gone = sub.add_parser("remove")
    gone.add_argument("set")
    gone.add_argument("--yes", action="store_true")
    args = ap.parse_args()

    sets = Sets(read_list(args.list), Api(args.port))
    poll = float(os.environ.get("GOLEM_STUDIO_POLL_SECS") or 2)
    try:
        if args.what == "sets" and args.off:
            return show_sets(sets, False)
        if args.what == "sign-in":
            return sign_in(sets)
        sets.look()
        if args.what == "sets":
            return show_sets(sets, True)
        if args.what == "download":
            return download(sets, args.set, poll)
        return remove(sets, args.set, args.yes)
    except Unreachable as e:
        print(f"InvokeAI doesn't answer on port {args.port}: {e}", file=sys.stderr)
        return 2
    except RuntimeError as e:
        print(f"InvokeAI refused that: {e}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nLeft it there." + (" The downloads go on in InvokeAI." if args.what == "download" else ""))
        return 130


if __name__ == "__main__":
    sys.exit(main())
