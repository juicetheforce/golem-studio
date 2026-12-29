"""One Golem Studio at a time. A second launch (the Stream Deck, the launcher) hands its Wayland
activation token to the running app over a local socket and exits; the running app uses the token
to bring its window forward. Without the token, KWin may only flag the window in the taskbar.
"""
import os

from PySide6.QtCore import QObject, Signal
from PySide6.QtNetwork import QLocalServer, QLocalSocket

from . import paths


def hand_over(argv):
    """True if another instance took the request (this process should exit)."""
    s = QLocalSocket()
    s.connectToServer(str(paths.SOCKET))
    if not s.waitForConnected(1000):
        return False
    token = os.environ.get("XDG_ACTIVATION_TOKEN", "")
    # --hidden (the installer restarting the app) must not pop the window up.
    msg = "noop" if "--hidden" in argv else "show"
    s.write(f"{msg} {token}\n".encode())
    s.flush()
    s.waitForBytesWritten(1000)
    s.disconnectFromServer()
    return True


class Instance(QObject):
    """The running app's end: listens on the socket and writes the pid file."""

    show_requested = Signal(str)   # activation token ("" if none)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.server = QLocalServer(self)
        # A socket left by a crashed instance: nobody answered hand_over(), so it's stale.
        QLocalServer.removeServer(str(paths.SOCKET))
        if not self.server.listen(str(paths.SOCKET)):
            raise RuntimeError(f"can't listen on {paths.SOCKET}: {self.server.errorString()}")
        self.server.newConnection.connect(self._accept)
        self.set_visible(False)

    def set_visible(self, visible):
        """The pid file: pid, then whether the window is showing, so an upgrade that restarts the
        app can bring it back the way it was (install.sh)."""
        paths.PID_FILE.write_text(f"{os.getpid()}\n{'shown' if visible else 'hidden'}\n")

    def _accept(self):
        conn = self.server.nextPendingConnection()
        buf = bytearray()

        def read():
            buf.extend(bytes(conn.readAll()))
            if b"\n" in buf:
                cmd, _, token = buf.decode(errors="replace").strip().partition(" ")
                if cmd == "show":
                    self.show_requested.emit(token)
                conn.disconnectFromServer()

        conn.readyRead.connect(read)
        conn.disconnected.connect(conn.deleteLater)

    def close(self):
        self.server.close()
        try:
            if paths.PID_FILE.read_text().split()[0] == str(os.getpid()):
                paths.PID_FILE.unlink()
        except OSError:
            pass
