#!/usr/bin/env python3
"""Laptop only, run by release.sh: list known vulnerabilities in the packages the installer ships.

Reads the lock files, keeps what Linux x86_64 installs, and asks PyPI about each version; PyPI
passes on the OSV database's entries. It prints a report and never blocks a release by itself: read
it, and tell the owner about the findings that matter for how the tool is used.
Exit status: 0 the check ran (with or without findings), 1 a package couldn't be checked.
  scripts/audit.py [lock file…]        default: every file in lock/
"""
import concurrent.futures
import json
import os
import re
import sys
import urllib.request

LINE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==([^\s;\\]+)\s*(?:;\s*(.*?))?\s*\\?$")


def packages(path):
    """(name, version) for Linux x86_64, without local build tags such as +cu130."""
    found = set()
    with open(path, encoding="utf-8") as f:
        for line in f:
            m = LINE.match(line.rstrip("\n"))
            if not m:
                continue
            marker = m.group(3) or ""
            if marker and ("linux" not in marker or ("aarch64" in marker and "x86_64" not in marker)):
                continue
            found.add((m.group(1).lower(), m.group(2).split("+")[0]))
    return found


def vulnerabilities(package):
    name, version = package
    with urllib.request.urlopen(f"https://pypi.org/pypi/{name}/{version}/json", timeout=30) as r:
        return [v for v in json.load(r).get("vulnerabilities", []) if not v.get("withdrawn")]


def main():
    lock_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lock")
    files = sys.argv[1:] or [os.path.join(lock_dir, f) for f in sorted(os.listdir(lock_dir))]
    todo = sorted(set().union(*(packages(f) for f in files)))
    if not todo:
        print("no packages found to check", file=sys.stderr)
        return 1
    unchecked = affected = 0
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for (name, version), job in [(p, pool.submit(vulnerabilities, p)) for p in todo]:
            try:
                found = job.result()
            except (OSError, ValueError) as e:
                unchecked += 1
                print(f"{name} {version}: could not be checked ({e})")
                continue
            affected += bool(found)
            for v in found:
                ids = ", ".join([v["id"], *v.get("aliases", [])])
                text = " ".join((v.get("summary") or v.get("details") or "").split())[:200]
                print(f"{name} {version}: {ids}\n    fixed in: {', '.join(v.get('fixed_in') or []) or 'no fix yet'}\n    {text}")
    print(f"{len(todo)} packages checked, {affected} with known vulnerabilities, {unchecked} not checked")
    return 1 if unchecked else 0


if __name__ == "__main__":
    sys.exit(main())
