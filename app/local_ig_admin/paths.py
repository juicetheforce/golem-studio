"""Where the app finds local-ig and keeps its few files. Everything can be overridden through the
environment, like the CLI's paths, so tests run against a fake `local-ig` and a temporary $HOME."""
import os
from pathlib import Path

HOME = Path.home()
LIG_HOME = Path(os.environ.get("LOCAL_IG_HOME", HOME / "local-ig"))
# The engine. Only this program is ever run for anything that changes or reads local-ig.
CLI = Path(os.environ.get("LOCAL_IG_CLI", LIG_HOME / "bin" / "local-ig"))
RUN = Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp")
SOCKET = RUN / "local-ig-admin.sock"      # single instance: a second launch hands over here
PID_FILE = RUN / "local-ig-admin.pid"     # install.sh / uninstall.sh send SIGTERM to this pid
# Not ~/.config: CLAUDE.md keeps everything in the folders it lists.
SETTINGS = Path(os.environ.get("LOCAL_IG_ADMIN_SETTINGS", LIG_HOME / "config" / "admin.ini"))
APP_DIR = Path(__file__).resolve().parent.parent           # app/ (qml/, icons/)
# The app icon install.sh puts beside the launcher (from desktop/local-ig.svg).
ICON = Path(os.environ.get("LOCAL_IG_ADMIN_ICON", LIG_HOME / "share" / "local-ig.svg"))
FONTS = Path(os.environ.get("LOCAL_IG_ADMIN_FONTS", LIG_HOME / "admin" / "fonts"))
# Qt's caches (compiled QML, GPU pipelines) go inside the install, not ~/.cache (CLAUDE.md).
CACHE = Path(os.environ.get("LOCAL_IG_ADMIN_CACHE", LIG_HOME / "cache" / "app"))
