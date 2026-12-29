"""The update preview as JSON, for `golem-studio update --check --json` (the app's Updates page).

bin/golem-studio has already fetched GitHub's latest-release JSON, built the new lock, compared package
versions and done the driver check; this only parses what needs parsing (the release JSON and its
Markdown notes) and prints one JSON object. Stdlib only; runs with the current release's Python.
"""
import argparse
import json
import re
import sys

KEY_PACKAGES = ("invokeai", "torch", "torchvision", "diffusers", "transformers")
SKIP_SECTIONS = re.compile(r"contributor|install|changelog|checksum|download", re.I)


def read_versions(path):
    """name==version lines (pkg_versions' output) → {name: version}."""
    out = {}
    with open(path) as f:
        for line in f:
            name, _, ver = line.strip().partition("==")
            if name:
                out[name] = ver
    return out


def package_changes(old, new):
    changes = []
    for name in sorted(set(old) | set(new)):
        o, n = old.get(name), new.get(name)
        if o != n:
            changes.append({"name": name, "old": o, "new": n})
    key = [c for c in changes if c["name"] in KEY_PACKAGES]
    key.sort(key=lambda c: KEY_PACKAGES.index(c["name"]))
    return {"key": key, "other": [c for c in changes if c["name"] not in KEY_PACKAGES],
            "unchanged_key": {k: new[k] for k in KEY_PACKAGES if k in new and old.get(k) == new[k]}}


def clean_item(text):
    """One release-note bullet as plain text: no "by @user in <PR>", links reduced to their text."""
    text = re.sub(r"\s+by @[\w-]+ in https?://\S+$", "", text)
    text = re.sub(r"\s*\((?:@[\w-]+(?:,\s*)?)+\)$", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"(?<![\w*])\*([^*]+)\*(?![\w*])", r"\1", text)
    text = text.strip()
    # A bullet that only introduces sub-bullets ("Performance improvements:") says nothing alone.
    return "" if text.endswith(":") else text


# Order on the Updates page: security first; GitHub's generated list of merged PRs last.
KIND_ORDER = ("security", "feature", "fix", "other", "prs")


def section_kind(title):
    low = title.lower()
    if "security" in low:
        return "security"
    if "what's changed" in low or "what’s changed" in low or "merged" in low:
        return "prs"
    if "fix" in low:
        return "fix"
    if "feature" in low or "new" in low:
        return "feature"
    return "other"


def parse_notes(body):
    """Invoke's Markdown release notes → [{title, kind, items}], or None if there's nothing usable."""
    if not body:
        return None
    sections, current = [], None
    for raw in body.splitlines():
        line = raw.rstrip()
        m = re.match(r"^#{2,3}\s+(.*)", line)
        if m:
            title = m.group(1).strip()
            current = None if SKIP_SECTIONS.search(title) else {"title": title, "items": []}
            if current is not None:
                current["kind"] = section_kind(title)
                sections.append(current)
            continue
        m = re.match(r"^\s{0,3}(?:[*-]|\d+\.)\s+(.*)", line)
        if m and current is not None:
            item = clean_item(m.group(1))
            if item:
                current["items"].append(item)
    sections = [s for s in sections if s["items"]]
    sections.sort(key=lambda s: KIND_ORDER.index(s["kind"]))  # stable: same kinds keep their order
    return {"sections": sections} if sections else None


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--api", required=True, help="GitHub's releases/latest JSON")
    ap.add_argument("--current", required=True)
    ap.add_argument("--old", required=True, help="current package versions (name==version)")
    ap.add_argument("--new", required=True, help="new package versions (name==version)")
    ap.add_argument("--python-old", default="")
    ap.add_argument("--python-new", default="")
    ap.add_argument("--driver-installed", default="")
    ap.add_argument("--cuda", default="")
    ap.add_argument("--driver-needs", default="")
    ap.add_argument("--driver-ok", type=int, required=True)
    ap.add_argument("--driver-text", default="")
    args = ap.parse_args()

    with open(args.api) as f:
        rel = json.load(f)
    tag = rel.get("tag_name") or ""
    try:
        notes = parse_notes(rel.get("body"))
    except Exception:  # notes are a nicety: an unparseable body just isn't shown
        notes = None
    out = {
        "update": True,
        "current": args.current,
        "latest": tag[1:] if tag.startswith("v") else tag,
        "published": rel.get("published_at"),
        "url": rel.get("html_url"),
        "python": {"old": args.python_old, "new": args.python_new},
        "driver": {
            "installed": args.driver_installed or None,
            "cuda": args.cuda or None,
            "needs": int(args.driver_needs) if args.driver_needs.isdigit() else None,
            "ok": bool(args.driver_ok),
            "text": args.driver_text,
        },
        "packages": package_changes(read_versions(args.old), read_versions(args.new)),
        "notes": notes,
    }
    json.dump(out, sys.stdout, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
