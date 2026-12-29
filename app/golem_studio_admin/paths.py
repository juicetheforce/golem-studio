"""Where the app finds golem-studio and keeps its few files. Everything can be overridden through the
environment, like the CLI's paths, so tests run against a fake `golem-studio` and a temporary $HOME."""
import os
from pathlib import Path

HOME = Path.home()
GS_HOME = Path(os.environ.get("GOLEM_STUDIO_HOME", HOME / "golem-studio"))
# The engine. Only this program is ever run for anything that changes or reads golem-studio.
CLI = Path(os.environ.get("GOLEM_STUDIO_CLI", GS_HOME / "bin" / "golem-studio"))
RUN = Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp")
SOCKET = RUN / "golem-studio-admin.sock"      # single instance: a second launch hands over here
PID_FILE = RUN / "golem-studio-admin.pid"     # install.sh / uninstall.sh send SIGTERM to this pid
# Not ~/.config: CLAUDE.md keeps everything in the folders it lists.
SETTINGS = Path(os.environ.get("GOLEM_STUDIO_ADMIN_SETTINGS", GS_HOME / "config" / "admin.ini"))
APP_DIR = Path(__file__).resolve().parent.parent           # app/ (qml/, icons/)
# The app icon install.sh puts beside the launcher (from desktop/golem-studio.svg).
ICON = Path(os.environ.get("GOLEM_STUDIO_ADMIN_ICON", GS_HOME / "share" / "golem-studio.svg"))
FONTS = Path(os.environ.get("GOLEM_STUDIO_ADMIN_FONTS", GS_HOME / "admin" / "fonts"))
# Qt's caches (compiled QML, GPU pipelines) go inside the install, not ~/.cache (CLAUDE.md).
CACHE = Path(os.environ.get("GOLEM_STUDIO_ADMIN_CACHE", GS_HOME / "cache" / "app"))
