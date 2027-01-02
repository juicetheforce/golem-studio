# The commands underneath (internal reference)

The Golem Studio app runs these; with the app you don't need them day to day. They're here for
a computer without a desktop ([NO-DESKTOP.md](NO-DESKTOP.md)), for troubleshooting from a terminal, and as the reference
for what the app does. Back
to the [README](../README.md).

| Command | What it does |
|---|---|
| `golem-studio app [--hidden]` | Opens the app (what the launcher runs) |
| `golem-studio status [--json]` | `on`/`off` (exit 0/1); `--json` is everything the Overview shows |
| `golem-studio start [--open] [--force]` | Start, and wait until Invoke answers; prints the studio page's address; `--open` opens it then. Refuses while a game uses the GPU, unless `--force` |
| `golem-studio stop [--when-idle \| --cancel-queue]` | Stop, and check the VRAM was freed; optionally wait for Invoke's queue, or cancel it first |
| `golem-studio queue [--json]` | Invoke's queue |
| `golem-studio update [--check]` | To the newest Golem Studio release, with the InvokeAI it was tested with: the preview, and applying it (asks first in a terminal) |
| `golem-studio update --invoke [--check]` | InvokeAI alone, to its newest release, tested with Golem Studio or not |
| `golem-studio rollback` · `golem-studio releases --json` | Back to the version before the last update · what's kept |
| `golem-studio models sync` · `golem-studio models last --json` | Register model files in place (exit 1 if any failed, including files Invoke can't identify) · the last sync's result |
| `golem-studio models scan [--json] [<dir or file>…]` | What's waiting in `~/Downloads` (or the paths given): each file's type, suggested folder, duplicates, and what isn't offered and why |
| `golem-studio models import [--copy] <file>=<folder>…` | Move (or copy) files into `~/golem-studio-models/<folder>` with their previews, checking any copy before the original goes; then sync if Invoke is on |
| `golem-studio models dismiss <file>…` | Don't offer these Downloads files again (the app's **Not these**) |
| `golem-studio models sets` | The sets of models the studio page uses: installed, downloading or how much there is to download |
| `golem-studio models download <set>… \| all` | Download them through InvokeAI and show how far it is; `all` leaves out the optional set. Ending the command leaves the downloads running |
| `golem-studio models remove <set> [--yes]` | Remove a set's models after asking, except those another complete set uses |
| `golem-studio models sign-in` | Sign in to Hugging Face, which FLUX.3 needs. Asks for the token without showing it, or reads it from standard input |
| `golem-studio config [<setting> [<value>]]` | Every setting, or one, or change one: see [NO-DESKTOP.md](NO-DESKTOP.md#settings) |
| `golem-studio inspect [--json] <file>` | What a `.safetensors` or `.gguf` file is: type, base model, folder, v-pred marker |
| `golem-studio verify [--json]` · `golem-studio logs [-n N] [--follow] [--json]` | Self-check · the service journal |
| `golem-studio open [studio\|invoke\|images\|models]` | Open the studio page (the default) or Invoke in the browser, or a folder, and print where it is |
| `golem-studio uninstall [--purge-models] [--purge-images] [--purge-user]` | Uninstall; each purge asks you to type a confirmation |
| `golem-studio job run <command>` · `golem-studio job list --json` | How the app runs changes detached (as transient user units) |

Most take `--json`, and long ones `--events` (progress as JSON lines), for the app.
`golem-studio --help` lists every option. `journalctl --user -u golem-studio -e` and `nvidia-smi` work as
usual.

Over SSH, with `stay-on`, `update` and `rollback` run as a job and the terminal only follows it, so a lost connection doesn't
interrupt them.

Files the commands keep, besides those in the README's table:
- `~/golem-studio/state/models-sync.json`: the last sync's result (`models last`).
- `~/golem-studio/state/model-hashes`: SHA-256 hashes of model files, by path, size and date, so
  `models scan` doesn't hash your library again each time.
- `~/golem-studio/state/models-dismissed`: the Downloads files you chose **Not these** for.
- `~/golem-studio/state/no-app`: installed without the desktop app, so updates leave it out too.
- `~/golem-studio/state/stay-on`: `stay-on` was turned on by Golem Studio, so turning it off and uninstalling undo it.
