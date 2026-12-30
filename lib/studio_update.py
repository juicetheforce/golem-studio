"""What a Golem Studio update brings, for `golem-studio update --check` (--json: the app's Updates page).

bin/golem-studio has already downloaded the new installer, checked it, and unpacked its versions, its
CHANGES.md and its InvokeAI package lock; this puts them together. Stdlib only; runs with the current
release's Python.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from update_preview import package_changes, read_versions  # noqa: E402


def number(version):
    return tuple(int(n) for n in re.findall(r"\d+", version))


def changes_since(text, current):
    """CHANGES.md's sections ("## 0.9.0", then "- " lines) newer than `current`, newest first."""
    out, section = [], None
    for line in text.splitlines():
        head = re.match(r"^##\s+(\d+(?:\.\d+)+)", line)
        if head:
            section = {"version": head.group(1), "items": []}
            if number(head.group(1)) > number(current):
                out.append(section)
        elif section and line.startswith("- "):
            section["items"].append(line[2:].strip())
        elif section and line.startswith("  ") and line.strip() and section["items"]:
            section["items"][-1] += " " + line.strip()
    out.sort(key=lambda s: number(s["version"]), reverse=True)
    return [s for s in out if s["items"]]


def as_text(p):
    engine = p["invoke"]
    lines = ["", "Golem Studio update available",
             f"  Golem Studio: {p['current']} → {p['latest']} (released {(p['published'] or '').split('T')[0]})",
             f"                {p['url']}",
             f"  InvokeAI:     {engine['current']} → {engine['new']}" if engine["changes"]
             else f"  InvokeAI:     stays at {engine['current']}",
             f"  Driver:       {p['driver']['text']}", "  What's new:"]
    for section in p["changes"]:
        lines += [f"    {section['version']}"] + [f"      - {item}" for item in section["items"]]
    if not p["changes"]:
        lines.append("    see the release page")
    if engine["changes"]:
        lines.append(f"  Packages:     {len(p['packages']['key']) + len(p['packages']['other'])} change, "
                     "all from InvokeAI's own list for that version")
    return "\n".join(lines + [""])


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    for name in ("current", "latest", "published", "url", "changes", "invoke-current", "invoke-new",
                 "old", "new", "python-old", "python-new", "driver-installed", "driver-needs"):
        ap.add_argument("--" + name, required=True)
    ap.add_argument("--invoke-ahead", default="null", help="JSON: a newer InvokeAI than the tested one")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    try:
        with open(args.changes, encoding="utf-8") as f:
            changes = changes_since(f.read(), args.current)
    except OSError:
        changes = []
    needs = int(args.driver_needs)
    have = number(args.driver_installed)
    ok = bool(have) and have[0] >= needs
    if ok:
        text = f"{args.driver_installed} installed; this version needs {needs} or newer. OK"
    elif have:
        text = f"{args.driver_installed} installed, but this version needs {needs} or newer. Update the NVIDIA driver first."
    else:
        text = "can't read the NVIDIA driver version (nvidia-smi failed)"
    packages = package_changes(read_versions(args.old), read_versions(args.new))
    out = {
        "update": True, "current": args.current, "latest": args.latest,
        "published": args.published, "url": args.url, "changes": changes,
        "invoke": {"current": args.invoke_current, "new": args.invoke_new,
                   "changes": bool(args.invoke_current != args.invoke_new or packages["key"] or packages["other"])},
        "python": {"old": args.python_old, "new": args.python_new},
        "driver": {"installed": args.driver_installed or None, "needs": needs, "ok": ok, "text": text},
        "packages": packages,
        "invoke_ahead": json.loads(args.invoke_ahead),
    }
    print(json.dumps(out, indent=2) if args.json else as_text(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
