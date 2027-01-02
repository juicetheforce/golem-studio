"""Show a detached job in the terminal as it runs (`golem-studio update` over SSH).

Reads the job's JSON events as they're written and prints them as text, until its last one; then exits
with the job's own status. Ending this, or losing the connection, leaves the job running.

Runs with the current release's Python; standard library only. It's read whole at the start, so the
update can replace this file meanwhile.
"""

import json
import sys
import time


def show(event):
    kind, text = event.get("event"), event.get("text") or ""
    if kind == "line":
        print(text, flush=True)
    elif kind == "step":
        print(f"[{event.get('n')}/{event.get('of')}] {text}", flush=True)
    elif kind == "error":
        print(f"golem-studio: {text}", file=sys.stderr, flush=True)


def main():
    path = sys.argv[1]
    rest = ""
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            while True:
                part = f.readline()
                if not part:
                    time.sleep(0.2)
                    continue
                rest += part
                if not rest.endswith("\n"):
                    continue
                line, rest = rest, ""
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                if event.get("event") == "done":
                    return event.get("exit") or 0
                show(event)
    except KeyboardInterrupt:
        print("\nIt goes on by itself. See how it went with: golem-studio job list --json")
        return 130


if __name__ == "__main__":
    sys.exit(main())
