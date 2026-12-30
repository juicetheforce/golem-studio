"""What QML sees: golem-studio's status and the data behind each page, all read through `golem-studio`
commands, and the actions, all run as `golem-studio` jobs. No logic of golem-studio's own lives here: the
app decides only what to ask and how to show the answer.
"""
import time

from PySide6.QtCore import Property, QObject, QProcess, QTimer, Signal, Slot
from PySide6.QtGui import QGuiApplication

from . import paths
from .jobs import Jobs

POLL_VISIBLE_MS = 2000
POLL_HIDDEN_MS = 10000
LOG_KEEP = 600

JOB_TITLES = {
    "start": "Starting InvokeAI", "stop": "Stopping InvokeAI", "update": "Updating",
    "rollback": "Rolling back", "models": "Syncing models", "import": "Adding models",
    "uninstall": "Removing golem-studio",
}


def job_kind(command):
    """start, stop, …; `models import` is its own kind ("import"), apart from a sync."""
    words = command.split()
    return "import" if words[:2] == ["models", "import"] else (words[0] if words else "")


def _prop(name, kind="QVariant"):
    """A read-only QML property backed by self._<name>, with a <name>Changed signal."""
    sig = Signal()

    def getter(self):
        return getattr(self, "_" + name)

    return sig, Property(kind, getter, notify=sig)


class AppState(QObject):
    statusChanged, status = _prop("status")
    jobChanged, job = _prop("job")
    updateInfoChanged, updateInfo = _prop("updateInfo")
    previewChanged, preview = _prop("preview")          # what the Update button would bring
    invokePreviewChanged, invokePreview = _prop("invokePreview")   # InvokeAI alone, ahead of the tested set
    releasesChanged, releases = _prop("releases")
    verifyChanged, verify = _prop("verify")
    verifyTextChanged, verifyText = _prop("verifyText")
    modelsLastChanged, modelsLast = _prop("modelsLast")
    downloadsChanged, downloads = _prop("downloads")      # `models scan --json` of ~/Downloads
    importScanChanged, importScan = _prop("importScan")   # what the Add models dialog lists
    planChanged, plan = _prop("plan")
    logLinesChanged, logLines = _prop("logLines")
    busyChanged, busy = _prop("busy")   # {name: true} for queries in flight, for spinners
    errorChanged, error = _prop("error")  # the last thing that went wrong, shown in a banner

    # To the controller (main.py): things that need the window, the tray or a notification.
    stopChoiceNeeded = Signal("QVariant")   # the queue, when a stop would interrupt a generation
    notify = Signal(str, str)
    transition = Signal(str, str)           # old state, new state

    def __init__(self, cli, parent=None):
        super().__init__(parent)
        self.cli = cli
        self.jobs = Jobs(cli, self)
        self.jobs.started.connect(self._job_started)
        self.jobs.failed_to_start.connect(lambda cmd, err: self._set("error", f"Couldn't run {cmd}: {err}"))
        self._status = {}
        self._job = {"active": False}
        self._updateInfo = None
        self._preview = None
        self._invokePreview = None
        self._releases = None
        self._verify = None
        self._verifyText = ""
        self._modelsLast = None
        self._downloads = None
        self._importScan = None
        self._plan = None
        self._logLines = []
        self._busy = {}
        self._error = ""
        self._visible = True
        self._polling = False
        self._log_proc = None
        self._log_dirty = False
        self._after_stop = None          # e.g. quit once a stop job has started
        self._saw_queue_wait = False

        self._timer = QTimer(self)
        self._timer.timeout.connect(self.refresh)
        self._timer.start(POLL_VISIBLE_MS)
        self._log_flush = QTimer(self)
        self._log_flush.setInterval(300)
        self._log_flush.timeout.connect(self._flush_logs)
        self._log_flush.start()

    # --- plumbing -------------------------------------------------------------------

    def _set(self, name, value):
        setattr(self, "_" + name, value)
        getattr(self, name + "Changed").emit()

    def _busy_on(self, name, on):
        b = dict(self._busy)
        if on:
            b[name] = True
        else:
            b.pop(name, None)
        self._set("busy", b)

    def _query(self, name, args, done):
        """A read-only query; `name` shows as busy while it runs."""
        self._busy_on(name, True)

        def finish(ok, data, err):
            self._busy_on(name, False)
            done(ok, data, err)

        self.cli.query(args, finish)

    # --- status ------------------------------------------------------------------------

    @Slot()
    def refresh(self):
        if self._polling:
            return
        self._polling = True

        def done(ok, data, err):
            self._polling = False
            if not ok or not isinstance(data, dict):
                self._set("error", err or "golem-studio status failed")
                return
            old = self._status.get("state")
            self._set("status", data)
            if old and old != data.get("state"):
                self.transition.emit(old, data["state"])

        self.cli.query(["status", "--json"], done, timeout_ms=15000)

    @Slot(bool)
    def setWindowVisible(self, visible):
        self._visible = visible
        self._timer.setInterval(POLL_VISIBLE_MS if visible else POLL_HIDDEN_MS)
        if visible:
            self.refresh()

    @Slot()
    def clearError(self):
        self._set("error", "")

    # --- jobs ------------------------------------------------------------------------------

    def _start_job(self, args):
        if self.jobs.current and not self.jobs.current.done:
            self._set("error", "golem-studio is still busy with: " + self.jobs.current.command)
            return False
        self._set("error", "")
        self.jobs.start(args)
        return True

    def _job_started(self, job):
        kind = job_kind(job.command)
        self._saw_queue_wait = False
        self._set("job", {"active": True, "id": job.id, "command": job.command, "kind": kind,
                          "title": JOB_TITLES.get(kind, job.command), "steps": [], "step": 0, "of": 0,
                          "line": "", "lines": [], "waitLeft": -1, "seconds": 0, "done": False,
                          "exit": None, "message": "", "started": time.time(),
                          "progress": None, "results": [], "alone": "--invoke" in job.command.split()})
        job.event.connect(self._job_event)
        job.finished.connect(lambda code, msg: self._job_finished(job, code, msg))
        if self._after_stop and kind == "stop":
            action, self._after_stop = self._after_stop, None
            action()
        self.refresh()

    def _job_event(self, ev):
        j = dict(self._job)
        kind = ev.get("event")
        if kind == "step":
            steps = [s for s in j["steps"] if s["n"] != ev.get("n") or s["id"] == ev.get("id")]
            # A start inside an update or rollback restarts numbering at 1: keep the outer steps, show the inner line.
            if j["kind"] in ("update", "rollback") and ev.get("id") in ("gpu", "start", "wait"):
                j["line"] = ev.get("text", "")
            else:
                steps = [s for s in steps if s["n"] < ev["n"]] + [{"id": ev["id"], "n": ev["n"], "text": ev.get("text", "")}]
                j["steps"], j["step"], j["of"] = steps, ev["n"], ev.get("of", 0)
        elif kind == "line":
            j["line"] = ev.get("text", "")
            j["lines"] = (j["lines"] + [j["line"]])[-2000:]
        elif kind == "wait":
            if ev.get("what") == "queue":
                j["waitLeft"] = ev.get("left", 0)
                self._saw_queue_wait = True
            else:
                j["seconds"] = ev.get("seconds", 0)
        elif kind == "error":
            j["message"] = ev.get("text", "")
            j["lines"] = (j["lines"] + [ev.get("text", "")])[-2000:]
        elif kind == "gpu_busy":
            j["gpuBusy"] = ev
        elif kind == "progress":          # models import: MB copied or checked of the current file
            j["progress"] = ev
        elif kind == "result":            # models import: one file in, or why not
            j["results"] = j["results"] + [ev]
            j["progress"] = None
        self._set("job", j)

    def _job_finished(self, job, code, message):
        j = dict(self._job)
        j.update(active=False, done=True, exit=code, message=message or j.get("message", ""))
        self._set("job", j)
        kind = j.get("kind")
        if kind == "import" and code == 1:           # some files went in; each result says why not
            self._set("error", f"Not every model was added: {j['message']}")
        elif code not in (0, 3) and kind != "start":   # start exit 2 (game on the GPU) shows on Overview
            self._set("error", f"{j['title']} failed: {j['message'] or 'exit ' + str(code)}")
        if kind == "stop" and code == 0 and self._saw_queue_wait:
            self.notify.emit("Queue finished — stopping Invoke", "The last image is done; InvokeAI is off.")
        if kind in ("update", "rollback"):
            self.loadReleases()
            self._set("preview", None)
            self._set("invokePreview", None)
            self.checkUpdates()
        if kind in ("models", "import"):
            self.loadModelsLast()
        if kind == "import":
            self.scanDownloads()
        self.refresh()

    @Slot()
    def dismissJob(self):
        if not self._job.get("active"):
            self._set("job", {"active": False})

    # --- actions ------------------------------------------------------------------------------

    @Slot(bool)
    def start(self, force):
        self._start_job(["start", "--open"] + (["--force"] if force else []))

    def _queue_busy(self):
        q = self._status.get("queue") or {}
        return (q.get("pending") or 0) + (q.get("in_progress") or 0) + (q.get("waiting") or 0) > 0

    @Slot()
    def requestStop(self):
        """Stop, asking first if Invoke is generating (s6)."""
        if self._status.get("stop_waiting"):
            return
        if self._queue_busy():
            self.stopChoiceNeeded.emit(self._status.get("queue"))
        else:
            self.stop("now")

    @Slot(str)
    def stop(self, mode):
        """mode: now | idle (wait for the queue) | cancel (cancel the queue)."""
        if mode == "cancel" and self._status.get("stop_waiting"):
            self.cli.run(["stop", "--cancel-queue"])   # to the stop that's already waiting
            return
        opt = {"idle": ["--when-idle"], "cancel": ["--cancel-queue"]}.get(mode, [])
        self._start_job(["stop", *opt])

    def stop_then(self, mode, action):
        """Start a stop job and call action() once the job is running (Stop Invoke and quit)."""
        self._after_stop = action
        if not self._start_job(["stop", *({"idle": ["--when-idle"], "cancel": ["--cancel-queue"]}.get(mode, []))]):
            self._after_stop = None

    @Slot()
    def abortWait(self):
        self.cli.run(["stop", "--abort-wait"], lambda *a: self.refresh())

    @Slot()
    def openStudio(self):
        self.cli.run(["open", "studio"])

    @Slot()
    def openInvoke(self):
        self.cli.run(["open", "invoke"])

    @Slot(str)
    def openFolder(self, which):
        self.cli.run(["open", which])

    @Slot(str)
    def copy(self, text):
        QGuiApplication.clipboard().setText(text)

    # --- updates --------------------------------------------------------------------------------

    @Slot()
    def checkUpdates(self):
        """The quick check, for the rail badge: GitHub's API only."""
        self._query("quick", ["update", "--check", "--quick", "--json"],
                    lambda ok, data, err: ok and self._set("updateInfo", data))

    @Slot()
    def loadPreview(self):
        def done(ok, data, err):
            if ok and data:
                self._set("preview", data)
                self._set("updateInfo", {k: data.get(k) for k in ("update", "current", "latest", "published", "url")})
            else:
                self._set("preview", {"error": err or "The update check failed."})
        self._query("preview", ["update", "--check", "--json"], done)

    @Slot()
    def applyUpdate(self):
        # --when-idle: the switch waits for Invoke's queue; the Overview then offers to cancel it.
        self._start_job(["update", "--yes", "--when-idle"])

    @Slot()
    def loadInvokePreview(self):
        self._query("preview", ["update", "--invoke", "--check", "--json"], lambda ok, data, err: self._set(
            "invokePreview", data if ok and data else {"error": err or "The update check failed."}))

    @Slot()
    def applyInvokeUpdate(self):
        self._start_job(["update", "--invoke", "--yes", "--when-idle"])

    # --- rollback, verify, models, uninstall ------------------------------------------------------

    @Slot()
    def loadReleases(self):
        self._query("releases", ["releases", "--json"], lambda ok, data, err: ok and self._set("releases", data))

    @Slot()
    def rollback(self):
        self._start_job(["rollback", "--when-idle"])

    @Slot()
    def runVerify(self):
        self._query("verify", ["verify", "--json"], lambda ok, data, err: self._set(
            "verify", data if ok else {"error": err or "verify failed"}))

        def text_done(ok, out, err):
            self._set("verifyText", out)
        self.cli.run(["verify"], text_done, timeout_ms=120000)

    @Slot()
    def loadModelsLast(self):
        self._query("modelsLast", ["models", "last", "--json"],
                    lambda ok, data, err: ok and self._set("modelsLast", data))

    @Slot()
    def syncModels(self):
        self._start_job(["models", "sync"])

    # --- adding models (docs/IMPORT-PLAN.md) --------------------------------------------------------

    @Slot()
    def scanDownloads(self):
        """What's waiting in ~/Downloads, for the Overview's quiet card. Never pops anything up."""
        self._query("downloads", ["models", "scan", "--json"],
                    lambda ok, data, err: ok and self._set("downloads", data))

    @Slot()
    def scanForImport(self):
        """The Add models dialog from Downloads: a fresh look, so it lists what's there now."""
        self._set("importScan", None)

        def done(ok, data, err):
            if ok and data:
                self._set("downloads", data)
                self._set("importScan", data)
            else:
                self._set("importScan", {"error": err or "Couldn't look in Downloads."})
        self._query("importScan", ["models", "scan", "--json"], done)

    @Slot("QVariantList", bool)
    def scanFiles(self, paths, add):
        """Files chosen or dropped. add: join them to what the dialog already lists."""
        paths = [str(p) for p in paths if p]
        if not paths:
            return
        before = self._importScan if add and isinstance(self._importScan, dict) else None
        if not add:
            self._set("importScan", None)

        def done(ok, data, err):
            if not ok or not data:
                self._set("importScan", {"error": err or "Couldn't read those files."})
                return
            if before and "files" in before:
                seen = {f["path"] for f in before["files"]} | {f["path"] for f in before.get("skipped", [])}
                data = dict(before,
                            files=before["files"] + [f for f in data["files"] if f["path"] not in seen],
                            skipped=before.get("skipped", []) + [f for f in data["skipped"] if f["path"] not in seen])
            self._set("importScan", data)
        self._query("importScan", ["models", "scan", "--json", *paths], done)

    @Slot("QVariantList", bool)
    def importModels(self, choices, copy):
        """choices: [{path, folder}]. Runs as a job, so closing the dialog or the app doesn't stop it."""
        args = ["models", "import"] + (["--copy"] if copy else [])
        args += [f"{c['path']}={c['folder']}" for c in choices]
        self._start_job(args)

    @Slot("QVariantList")
    def dismissModels(self, paths):
        """Not these: those Downloads files aren't offered again (until they change)."""
        if paths:
            self.cli.run(["models", "dismiss", *[str(p) for p in paths]], lambda *a: self.scanDownloads())

    @Slot()
    def loadPlan(self):
        self._query("plan", ["uninstall", "--plan", "--json"], lambda ok, data, err: ok and self._set("plan", data))

    @Slot("QVariantList", "QVariantList")
    def uninstall(self, purges, phrases):
        args = ["uninstall", "--when-idle"]
        for p in purges:
            args.append(p)
        for ph in phrases:
            args += ["--confirm", ph]
        self._start_job(args)

    # --- logs ---------------------------------------------------------------------------------

    @Slot()
    def followLogs(self):
        """`golem-studio logs --follow --json`, kept running while the app is open (read-only)."""
        if self._log_proc:
            return
        p = QProcess(self)
        self._log_proc = p
        buf = bytearray()

        def read():
            buf.extend(bytes(p.readAllStandardOutput()))
            *lines, rest = bytes(buf).split(b"\n")
            buf[:] = rest
            import json
            for raw in lines:
                try:
                    self._logLines.append(json.loads(raw))
                except ValueError:
                    continue
            if len(self._logLines) > LOG_KEEP:
                del self._logLines[:-LOG_KEEP]
            self._log_dirty = True

        def finished(*_):
            self._log_proc = None
            QTimer.singleShot(5000, self.followLogs)   # journalctl ended (unlikely): follow again

        p.readyReadStandardOutput.connect(read)
        p.finished.connect(finished)
        p.start(str(paths.CLI), ["logs", "--follow", "--json", "-n", "300"])

    def _flush_logs(self):
        if self._log_dirty:
            self._log_dirty = False
            self._set("logLines", list(self._logLines))

    def shutdown(self):
        """Quit: stop reading. Nothing here touches the service or a running job."""
        self._timer.stop()
        if self._log_proc:
            self._log_proc.kill()
