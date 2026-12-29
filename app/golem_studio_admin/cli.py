"""Short, read-only `golem-studio` queries (status --json, releases --json, …) without blocking the UI.

Anything that changes golem-studio runs as a detached job instead (jobs.py). So a query killed with the
app, as QProcess does on exit, never leaves anything half done.
"""
import json

from PySide6.QtCore import QObject, QProcess, QTimer

from . import paths


class Cli(QObject):
    def __init__(self, parent=None):
        super().__init__(parent)
        self._running = set()

    def query(self, args, done, timeout_ms=60000):
        """Run `golem-studio <args>`; call done(ok, data, error) with stdout parsed as JSON."""
        self._run(args, lambda ok, out, err: self._parse(ok, out, err, done), timeout_ms)

    def run(self, args, done=None, timeout_ms=60000):
        """Run `golem-studio <args>` for its effect (open, a stop request); done(ok, stdout, stderr)."""
        self._run(args, done or (lambda *a: None), timeout_ms)

    @staticmethod
    def _parse(ok, out, err, done):
        try:
            data = json.loads(out) if out.strip() else None
        except ValueError:
            return done(False, None, err or "golem-studio printed something that isn't JSON")
        done(ok, data, err)

    def _run(self, args, done, timeout_ms):
        p = QProcess(self)
        self._running.add(p)
        finished = []

        def on_finished(code=None, status=None):
            if finished:
                return
            finished.append(True)
            try:
                out = bytes(p.readAllStandardOutput()).decode(errors="replace")
                err = bytes(p.readAllStandardError()).decode(errors="replace").strip()
                ok = p.exitStatus() == QProcess.NormalExit and p.exitCode() == 0
            except RuntimeError:     # the app is quitting and Qt has already destroyed the process
                return
            self._running.discard(p)
            p.deleteLater()
            done(ok, out, err.splitlines()[-1] if err else "")

        def on_error(e):
            if e == QProcess.FailedToStart:
                on_finished()

        p.finished.connect(on_finished)
        p.errorOccurred.connect(on_error)
        p.start(str(paths.CLI), [str(a) for a in args])
        if timeout_ms:
            QTimer.singleShot(timeout_ms, p, lambda: p.state() != QProcess.NotRunning and p.kill())
