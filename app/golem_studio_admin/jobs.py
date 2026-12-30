"""Detached `golem-studio` jobs: every change the app makes (start, stop, update, rollback, sync,
uninstall) runs through `golem-studio job run`, in its own transient user unit. The app only reads the
job's event file, so closing or crashing the app can't interrupt an update or a stop, and a
restarted app picks the job up again (`job list --json`).
"""
import json
import time

from PySide6.QtCore import QObject, QTimer, Signal

POLL_MS = 250
JUST_ENDED_S = 60


class Job(QObject):
    """One job's events, read from its JSON-lines file as they arrive."""

    event = Signal(dict)     # every event, in order
    finished = Signal(int, str)  # exit status, last error message

    def __init__(self, job_id, command, events_path, parent=None):
        super().__init__(parent)
        self.id = job_id
        self.command = command
        self.path = events_path
        self.done = False
        self.exit = None
        self._offset = 0
        self._partial = b""
        self._idle_polls = 0
        self._timer = QTimer(self)
        self._timer.setInterval(POLL_MS)
        self._timer.timeout.connect(self.poll)
        self._timer.start()
        self.lost_check = None   # set by Jobs: asks whether the job's unit is gone without a result

    def poll(self):
        try:
            with open(self.path, "rb") as f:
                f.seek(self._offset)
                data = f.read()
        except FileNotFoundError:
            data = b""
        if not data:
            self._idle_polls += 1
            # Quiet for a while: ask whether the unit died without a done event (SIGKILL, reboot).
            if self._idle_polls % 40 == 0 and self.lost_check:
                self.lost_check(self)
            return
        self._idle_polls = 0
        self._offset += len(data)
        lines = (self._partial + data).split(b"\n")
        self._partial = lines.pop()
        for raw in lines:
            if not raw.strip():
                continue
            try:
                ev = json.loads(raw)
            except ValueError:
                ev = {"event": "line", "text": raw.decode(errors="replace")}
            self.event.emit(ev)
            if ev.get("event") == "done":
                self._finish(int(ev.get("exit", 1)), ev.get("message") or "")
                return

    def mark_lost(self):
        self._finish(-1, "The job ended without reporting back (its process was killed).")

    def _finish(self, code, message):
        if self.done:
            return
        self.done, self.exit = True, code
        self._timer.stop()
        self.finished.emit(code, message)


class Jobs(QObject):
    """Starts jobs and keeps track of the one running (golem-studio's lock allows one change at a time)."""

    started = Signal(object)        # Job
    failed_to_start = Signal(str, str)  # command, error

    def __init__(self, cli, parent=None):
        super().__init__(parent)
        self.cli = cli
        self.current = None

    def start(self, args):
        command = " ".join(args)

        def done(ok, data, err):
            if not ok or not data:
                self.failed_to_start.emit(command, err or "golem-studio job run failed")
                return
            self._adopt(data["id"], command, data["events"])

        self.cli.query(["job", "run", *args], done)

    def reattach(self):
        """After a restart: follow a job that's still running, if there is one. An update or rollback
        closes the app and opens it again, so one that ended just now counts too: its page says how it went."""

        def current(j):
            just_ended = time.time() - (j.get("ended") or 0) < JUST_ENDED_S
            return j.get("state") == "running" or (
                j.get("state") == "done" and just_ended and j.get("command", "").split()[:1] in (["update"], ["rollback"]))

        def done(ok, data, err):
            if not ok or not data:
                return
            running = [j for j in data if current(j)]
            if running:
                j = max(running, key=lambda j: j.get("started") or 0)
                self._adopt(j["id"], j["command"], j["events"])

        self.cli.query(["job", "list", "--json"], done)

    def _adopt(self, job_id, command, events):
        job = Job(job_id, command, events, self)
        job.lost_check = self._check_lost
        self.current = job
        job.finished.connect(lambda *_: self._clear(job))
        self.started.emit(job)

    def _clear(self, job):
        if self.current is job:
            self.current = None

    def _check_lost(self, job):
        def done(ok, data, err):
            if ok and data:
                for j in data:
                    if j.get("id") == job.id and j.get("state") == "lost":
                        job.poll()   # read anything left first
                        if not job.done:
                            job.mark_lost()

        self.cli.query(["job", "list", "--json"], done)
