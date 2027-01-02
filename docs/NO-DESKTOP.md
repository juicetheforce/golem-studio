# Without a desktop

Running Golem Studio on a computer that has no screen or no desktop, such as a server in a cupboard.
You install and manage it with commands, usually over SSH. You still make pictures and bodies on the
studio page, in the browser of another computer. Back to the [README](../README.md).

On a computer with a desktop, use the app. These commands work there too.

## Before you install

- Linux with systemd, a 24 GB NVIDIA graphics card, and its driver, 580 or newer. `nvidia-smi` shows the version.
- Two system libraries that every desktop has and a server often doesn't. The installer says if one is missing.
  - Fedora: `sudo dnf install mesa-libGL glib2`
  - Ubuntu and Debian: `sudo apt install libgl1 libglib2.0-0`
- Sign in as the user who will run it, directly or over SSH. It doesn't work through `su` or `sudo`.

**Use it on a home network only.** The studio page has no sign-in, so anyone who can reach its address can
use it. Never put it on a server that's open to the internet.

## Install

Copy the newest version number from the Releases page on GitHub, then:

```bash
v=0.17.1
curl -fLO https://github.com/juicetheforce/golem-studio/releases/download/v$v/golem-studio-install-$v.sh
bash golem-studio-install-$v.sh --no-app
```

`--no-app` leaves out the desktop app and its launcher. Updates remember that. Running the installer with
`--app` adds them later.

If the shell then says `golem-studio: command not found`, sign out and in again, or use
`~/.local/bin/golem-studio`.

## From installed to the first picture

1. `golem-studio config stay-on yes` keeps it running after you close the SSH connection.
2. `golem-studio start` starts it and prints the address for your browser.
3. `golem-studio models sign-in` signs in to Hugging Face. FLUX.3 needs that, and the command says where to
   accept its licence and make a token. What you paste stays hidden.
4. `golem-studio models download all` downloads what the page needs, about 111 GB. Ctrl+C or a lost
   connection leaves the downloads running.
5. Open the address on the other computer and make something: [STUDIO.md](STUDIO.md).
6. `golem-studio stop --when-idle` stops it once it has finished drawing, and frees the graphics card.

## Settings

`golem-studio config` lists them all, and `golem-studio config <setting> <value>` changes one.

| Setting | What it does |
|---|---|
| `port` | The page's port, 8188 at first. Stop it before you change this. |
| `gpu-max-vram-mb`, `gpu-max-util` | `start` refuses when other programs use the graphics card more than this. |
| `start-timeout` | How many seconds `start` waits for an answer. |
| `auto-sync-models` | Whether each start registers new model files. |
| `stay-on` | Keep running after you log out. Off at first. |
| `start-at-boot` | Start when the computer starts. Off at first, and it turns on `stay-on` too. |

- **`stay-on`** is systemd's lingering, for your whole account: anything else you run as a user service stays on as
  well. If it was already on before, Golem Studio leaves it on when you turn this off or uninstall.
- **`start-at-boot`** holds back like any start when something else is using the graphics card.
- Neither needs sudo on most systems. If yours refuses, the command says what its administrator can run.

## Everything else

| To… | Run |
|---|---|
| See whether it's on | `golem-studio status` |
| See what's installed and what's to download | `golem-studio models sets` |
| Remove a set of models | `golem-studio models remove <set>` |
| Add model files of your own | `golem-studio models scan <folder>`, then `golem-studio models import <file>=<folder>` |
| Update | `golem-studio update` |
| Go back to the version before | `golem-studio rollback` |
| Read the log | `golem-studio logs --follow` |
| Check the install | `golem-studio verify` |
| Uninstall, keeping models, pictures and settings | `golem-studio uninstall` |

With `stay-on`, an update or a rollback goes on when the SSH connection is lost. Without it, a lost
connection can stop one halfway; running the installer again repairs that. A rollback to a version before
0.17.0 turns `stay-on` and `start-at-boot` off and adds the app, because those versions don't know these options. Every command is in
[COMMANDS.md](COMMANDS.md).
