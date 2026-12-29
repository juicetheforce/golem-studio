# The commands underneath (internal reference)

The Local IG app runs these; you don't need them day to day. They're here for troubleshooting
from a terminal, e.g. over SSH from the laptop, and as the reference for what the app does. Back
to the [README](../README.md).

| Command | What it does |
|---|---|
| `local-ig app [--hidden]` | Opens the app (what the launcher and the Stream Deck run) |
| `local-ig status [--json]` | `on`/`off` (exit 0/1); `--json` is everything the Overview shows |
| `local-ig start [--open] [--force]` | Start, and wait until Invoke answers. Refuses while a game uses the GPU, unless `--force` |
| `local-ig stop [--when-idle \| --cancel-queue]` | Stop, and check the VRAM was freed; optionally wait for Invoke's queue, or cancel it first |
| `local-ig queue [--json]` | Invoke's queue |
| `local-ig update [--check]` | The update preview, and applying it (asks first in a terminal) |
| `local-ig rollback` · `local-ig releases --json` | Switch back to the previous InvokeAI · what's kept |
| `local-ig models sync` · `local-ig models last --json` | Register model files in place (exit 1 if any failed, including files Invoke can't identify) · the last sync's result |
| `local-ig models scan [--json] [<dir or file>…]` | What's waiting in `~/Downloads` (or the paths given): each file's type, suggested folder, duplicates, and what isn't offered and why |
| `local-ig models import [--copy] <file>=<folder>…` | Move (or copy) files into `~/local-ig-models/<folder>` with their previews, checking any copy before the original goes; then sync if Invoke is on |
| `local-ig models dismiss <file>…` | Don't offer these Downloads files again (the app's **Not these**) |
| `local-ig inspect [--json] <file>` | What a `.safetensors` or `.gguf` file is: type, base model, folder, v-pred marker |
| `local-ig verify [--json]` · `local-ig logs [-n N] [--follow] [--json]` | Self-check · the service journal |
| `local-ig open [invoke\|images\|models]` | Open Invoke in the browser, or a folder |
| `local-ig uninstall [--purge-models] [--purge-images] [--purge-user]` | Uninstall; each purge asks you to type a confirmation |
| `local-ig job run <command>` · `local-ig job list --json` | How the app runs changes detached (as transient user units) |

Most take `--json`, and long ones `--events` (progress as JSON lines), for the app.
`local-ig --help` lists every option. `journalctl --user -u local-ig -e` and `nvidia-smi` work as
usual.

Files the commands keep, besides those in the README's table:
- `~/local-ig/state/models-sync.json`: the last sync's result (`models last`).
- `~/local-ig/state/model-hashes`: SHA-256 hashes of model files, by path, size and date, so
  `models scan` doesn't hash your library again each time.
- `~/local-ig/state/models-dismissed`: the Downloads files you chose **Not these** for.
