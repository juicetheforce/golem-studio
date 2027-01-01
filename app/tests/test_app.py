"""The app's own tests: stdlib unittest, Qt offscreen, a fake `golem-studio` (fake_golem_studio.py).

    scripts/test-app.sh            (development; builds the dev venv from lock/admin.txt if needed)

They check what the app asks golem-studio to do, not what golem-studio does (the bats tests cover that):
the close and quit rules, graceful stops, jobs, single-instance handover, and that every screen
loads without a QML warning.
"""
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
TMP = Path(tempfile.mkdtemp(prefix="gs-app-", dir=os.environ.get("XDG_RUNTIME_DIR") or None))
os.environ.update({
    "QT_QPA_PLATFORM": "offscreen",
    "GOLEM_STUDIO_CLI": str(HERE / "fake_golem_studio.py"),
    "GOLEM_STUDIO_ADMIN_SETTINGS": str(TMP / "admin.ini"),
    "GOLEM_STUDIO_ADMIN_FONTS": str(HERE.parent.parent / ".venv-admin" / "fonts"),
    "XDG_RUNTIME_DIR": str(TMP),
    "GOLEM_STUDIO_ADMIN_CACHE": str(TMP / "cache"),
})
sys.path[:0] = [str(HERE.parent), str(HERE)]
SCEN = TMP / "scenarios"
import fake_golem_studio  # noqa: E402

fake_golem_studio.main(["--write", str(SCEN)])

from PySide6.QtCore import (Q_ARG, QCoreApplication, QEventLoop, QMetaObject, QObject, QTimer, QUrl,  # noqa: E402
                            qInstallMessageHandler)
from PySide6.QtQml import QQmlApplicationEngine  # noqa: E402
from PySide6.QtQuickControls2 import QQuickStyle  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

QQuickStyle.setStyle("Basic")
APP = QApplication.instance() or QApplication(["test"])

from golem_studio_admin import instance, main as appmain, paths  # noqa: E402
from golem_studio_admin.cli import Cli  # noqa: E402
from golem_studio_admin.jobs import Job  # noqa: E402
from golem_studio_admin.state import AppState  # noqa: E402
from golem_studio_admin.tray import HeadImages, Tray  # noqa: E402

appmain.load_icon_fonts()


def spin(ms=300, until=None, limit=8000):
    """Run the event loop for ms, or until until() is true (at most limit ms)."""
    end = time.monotonic() + limit / 1000
    while True:
        loop = QEventLoop()
        QTimer.singleShot(min(ms, 100), loop.quit)
        loop.exec()
        if until is None:
            ms -= 100
            if ms <= 0:
                return
        elif until() or time.monotonic() > end:
            return


def use(scenario, **extra):
    """Point the fake at a scenario (a copy, so calls are logged per test); returns its calls file."""
    sc = json.loads((SCEN / f"{scenario}.json").read_text())
    sc.update(extra)
    f = TMP / f"{scenario}-{time.monotonic_ns()}.json"
    f.write_text(json.dumps(sc))
    os.environ["FAKE_GS_SCENARIO"] = str(f)
    return Path(str(f) + ".calls")


def calls(path):
    return path.read_text().splitlines() if path.exists() else []


class Harness:
    """The app's objects as main() wires them, without a window unless asked."""

    def __init__(self, scenario, window=False, **extra):
        self.calls = use(scenario, **extra)
        self.cli = Cli()
        self.state = AppState(self.cli)
        self.tray = Tray()
        self.notes = []
        self.tray.notify = lambda title, body, clicked=None: self.notes.append(title)
        from PySide6.QtCore import QSettings
        (TMP / "admin.ini").unlink(missing_ok=True)
        self.settings = QSettings(str(TMP / "admin.ini"), QSettings.IniFormat)
        self.quit_called = []

        class FakeApp:
            def quit(inner):
                self.quit_called.append(True)

        self.ctl = appmain.Controller(FakeApp(), self.state, self.tray, self.settings)
        self.ctl.tray_ok = True
        self.engine = None
        if window:
            self.engine = QQmlApplicationEngine()
            self.engine.addImportPath(str(paths.APP_DIR / "qml"))
            self.engine.addImageProvider("golem", HeadImages())
            ctx = self.engine.rootContext()
            ctx.setContextProperty("app", self.state)
            ctx.setContextProperty("ctl", self.ctl)
            ctx.setContextProperty("uiFont", "Noto Sans")
            ctx.setContextProperty("monoFont", "Noto Sans Mono")
            self.engine.load(QUrl.fromLocalFile(str(paths.APP_DIR / "qml" / "Main.qml")))
            self.window = self.engine.rootObjects()[0]
            self.ctl.attach(self.window)
        self.state.refresh()
        spin(until=lambda: bool(self.state.status))

    def close(self):
        self.state.shutdown()
        self.tray.icon.hide()
        if self.engine:
            self.window.hide()
            self.engine.deleteLater()
        spin(100)


class CloseAndQuit(unittest.TestCase):
    def test_x_hides_to_the_tray_and_says_so_once(self):
        h = Harness("running", window=True)
        h.ctl.show()
        h.ctl.windowClosing()
        self.assertFalse(h.window.isVisible())
        h.ctl.show()
        h.ctl.windowClosing()
        self.assertEqual(h.notes, ["Golem Studio is still in the tray"])
        self.assertEqual(h.quit_called, [])
        self.assertFalse(any(c.startswith(("stop", "job run stop")) for c in calls(h.calls)))
        h.close()

    def test_quit_when_off_quits_without_asking(self):
        h = Harness("off")
        asked = []
        h.ctl.quitAsked.connect(asked.append)
        h.ctl.show = lambda *a: None
        h.ctl.requestQuit()
        self.assertEqual((asked, h.quit_called), ([], [True]))
        h.close()

    def test_quit_while_running_asks_and_leave_running_never_stops(self):
        h = Harness("running")
        asked = []
        h.ctl.quitAsked.connect(asked.append)
        h.ctl.show = lambda *a: None
        h.ctl.requestQuit()
        self.assertEqual(asked, [True])
        self.assertEqual(h.quit_called, [])
        h.ctl.quitLeaveRunning()
        self.assertEqual(h.quit_called, [True])
        spin(300)
        self.assertFalse(any("stop" in c for c in calls(h.calls)), calls(h.calls))
        h.close()

    def test_stop_and_quit_runs_a_stop_job_then_quits(self):
        h = Harness("running")
        h.ctl.quitStopping()
        spin(until=lambda: h.quit_called)
        self.assertEqual(h.quit_called, [True])
        self.assertIn("job run stop", calls(h.calls))
        h.close()

    def test_stop_and_quit_while_generating_asks_first(self):
        h = Harness("generating")
        asked = []
        h.ctl.stopAsked.connect(asked.append)
        h.ctl.show = lambda *a: None
        h.ctl.quitStopping()
        self.assertEqual(asked[0]["in_progress"], 1)
        self.assertEqual(h.quit_called, [])
        h.ctl.stopChosen("cancel")
        spin(until=lambda: h.quit_called)
        self.assertIn("job run stop --cancel-queue", calls(h.calls))
        self.assertEqual(h.quit_called, [True])
        h.close()


class Starts(unittest.TestCase):
    def test_start_opens_the_studio_page_and_both_can_be_opened_again(self):
        h = Harness("off")
        h.state.start(False)
        spin(until=lambda: any(c.startswith("job run start") for c in calls(h.calls)))
        self.assertIn("job run start --open", calls(h.calls))
        h.close()
        h = Harness("running")
        h.state.openStudio()
        h.state.openInvoke()
        spin(until=lambda: "open invoke" in calls(h.calls) and "open studio" in calls(h.calls))
        self.assertIn("open studio", calls(h.calls))
        self.assertIn("open invoke", calls(h.calls))
        h.close()


class Stops(unittest.TestCase):
    def test_stop_when_idle_goes_straight_to_a_plain_stop(self):
        h = Harness("running")
        h.state.requestStop()
        spin(until=lambda: "job run stop" in calls(h.calls))
        self.assertIn("job run stop", calls(h.calls))
        h.close()

    def test_stop_while_generating_asks_wait_or_cancel(self):
        h = Harness("generating")
        asked = []
        h.state.stopChoiceNeeded.connect(asked.append)
        h.state.requestStop()
        self.assertEqual(len(asked), 1)
        h.state.stop("idle")
        spin(until=lambda: "job run stop --when-idle" in calls(h.calls))
        self.assertIn("job run stop --when-idle", calls(h.calls))
        h.close()

    def test_cancel_while_a_stop_waits_is_a_request_not_a_new_job(self):
        h = Harness("waiting")
        h.state.stop("cancel")
        h.state.abortWait()
        spin(until=lambda: "stop --abort-wait" in calls(h.calls))
        c = calls(h.calls)
        self.assertIn("stop --cancel-queue", c)
        self.assertIn("stop --abort-wait", c)
        self.assertFalse(any(x.startswith("job run stop") for x in c), c)
        h.close()

    def test_update_and_rollback_stop_gracefully(self):
        h = Harness("running")
        h.state.applyUpdate()
        spin(until=lambda: any(c.startswith("job run update") for c in calls(h.calls)))
        self.assertIn("job run update --yes --when-idle", calls(h.calls))
        spin(1200)   # the fake job finishes
        h.state.rollback()
        spin(until=lambda: any(c.startswith("job run rollback") for c in calls(h.calls)))
        self.assertIn("job run rollback --when-idle", calls(h.calls))
        h.close()

    def test_uninstall_passes_the_typed_phrases(self):
        h = Harness("running")
        h.state.uninstall(["--purge-images"], ["delete images"])
        spin(until=lambda: any(c.startswith("job run uninstall") for c in calls(h.calls)))
        self.assertIn("job run uninstall --when-idle --purge-images --confirm delete images", calls(h.calls))
        h.close()


class Crash(unittest.TestCase):
    def test_a_crash_while_on_notifies(self):
        h = Harness("running")
        use("failed")
        h.state.refresh()
        spin(until=lambda: h.notes)
        self.assertEqual(h.notes, ["Invoke stopped unexpectedly"])
        h.close()


class Jobs(unittest.TestCase):
    def test_job_reads_events_as_they_arrive_and_finishes_on_done(self):
        f = TMP / "job.jsonl"
        f.write_text('{"event":"step","id":"lock","n":1,"of":5,"text":"x"}\n{"event":"li')
        j = Job("id", "update --yes", str(f))
        seen, done = [], []
        j.event.connect(seen.append)
        j.finished.connect(lambda c, m: done.append((c, m)))
        spin(400)
        self.assertEqual([e["event"] for e in seen], ["step"])
        with open(f, "a") as fh:
            fh.write('ne","text":"half a line, then the rest"}\n{"event":"done","exit":0,"message":""}\n')
        spin(until=lambda: done)
        self.assertEqual([e["event"] for e in seen], ["step", "line", "done"])
        self.assertEqual(seen[1]["text"], "half a line, then the rest")
        self.assertEqual(done, [(0, "")])

    def test_a_restarted_app_reattaches_to_a_running_job(self):
        ev = TMP / "running-job.jsonl"
        ev.write_text('{"event":"step","id":"build","n":2,"of":5,"text":"Building"}\n')
        h = Harness("running", job_list=[{"id": "x-update-1", "command": "update --yes --when-idle", "state": "running",
                                          "exit": None, "events": str(ev), "started": 1}])
        h.state.jobs.reattach()
        spin(until=lambda: (h.state.job or {}).get("step") == 2)
        self.assertEqual((h.state.job["kind"], h.state.job["step"]), ("update", 2))
        h.close()

    def test_an_app_opened_again_by_an_update_shows_how_it_went(self):
        ev = TMP / "ended-job.jsonl"
        ev.write_text('{"event":"step","id":"switch","n":5,"of":5,"text":"Switching"}\n{"event":"done","exit":0,"message":""}\n')
        job = {"id": "x-update-2", "command": "update --yes --when-idle", "state": "done", "exit": 0, "events": str(ev)}
        h = Harness("running", window=True, job_list=[dict(job, started=1, ended=int(time.time()) - 5)])
        h.state.jobs.reattach()
        spin(until=lambda: (h.state.job or {}).get("done"))
        self.assertEqual((h.state.job["exit"], h.window.property("page")), (0, "updates"))
        h.close()
        h = Harness("running", window=True, job_list=[dict(job, started=1, ended=int(time.time()) - 600)])
        h.state.jobs.reattach()
        spin(600)
        self.assertEqual((h.state.job, h.window.property("page")), ({"active": False}, "overview"))
        h.close()

    def test_updating_invokeai_alone_is_its_own_choice(self):
        h = Harness("ahead")
        h.state.loadPreview()
        spin(until=lambda: h.state.preview)
        self.assertFalse(h.state.updateInfo["update"])       # no badge for something untested
        self.assertEqual(h.state.preview["invoke_ahead"]["latest"], "6.14.3")
        h.state.loadInvokePreview()
        spin(until=lambda: h.state.invokePreview)
        self.assertEqual(h.state.invokePreview["latest"], "6.14.3")
        h.state.applyInvokeUpdate()
        spin(until=lambda: "job run update --invoke --yes --when-idle" in calls(h.calls))
        spin(until=lambda: (h.state.job or {}).get("kind"))
        self.assertTrue(h.state.job["alone"])
        h.close()


class SingleInstance(unittest.TestCase):
    def test_a_second_launch_hands_over_its_activation_token(self):
        paths.SOCKET.unlink(missing_ok=True)
        first = instance.Instance()
        got = []
        first.show_requested.connect(got.append)
        os.environ["XDG_ACTIVATION_TOKEN"] = "tok-123"
        self.assertTrue(instance.hand_over(["golem-studio-admin"]))
        spin(until=lambda: got)
        self.assertEqual(got, ["tok-123"])
        self.assertEqual(paths.PID_FILE.read_text().split(), [str(os.getpid()), "hidden"])
        self.assertTrue(instance.hand_over(["golem-studio-admin", "--hidden"]))   # the installer's relaunch
        spin(300)
        self.assertEqual(got, ["tok-123"])
        first.close()
        self.assertFalse(paths.PID_FILE.exists())
        self.assertFalse(instance.hand_over(["golem-studio-admin"]))


def qml_call(obj, name, *args):
    QMetaObject.invokeMethod(obj, name, *[Q_ARG("QVariant", a) for a in args])


class Import(unittest.TestCase):
    """Adding models (IMPORT-PLAN.md): the app asks `models scan`, then runs `models import` as a job."""

    DL = "/home/r/Downloads/"

    def dialog(self, h):
        dlg = h.window.findChild(QObject, "importDialog")
        qml_call(dlg, "openDownloads")
        spin(until=lambda: (h.state.importScan or {}).get("files"))
        spin(200)
        return dlg

    def test_downloads_are_scanned_once_and_offered_quietly(self):
        h = Harness("downloads", window=True)
        h.ctl.show()
        h.state.scanDownloads()
        spin(until=lambda: h.state.downloads)
        self.assertEqual(len(h.state.downloads["files"]), 5)
        self.assertIn("models scan --json", calls(h.calls))
        self.assertFalse(h.window.findChild(QObject, "importDialog").property("visible"))   # nothing pops up
        h.close()

    def test_not_these_dismisses_what_the_card_offers(self):
        h = Harness("downloads")
        h.state.dismissModels([self.DL + "a.safetensors", self.DL + "b.safetensors"])
        spin(until=lambda: any(c.startswith("models dismiss") for c in calls(h.calls)))
        self.assertIn(f"models dismiss {self.DL}a.safetensors {self.DL}b.safetensors", calls(h.calls))
        h.close()

    def test_an_unknown_file_blocks_until_it_has_a_folder_and_duplicates_are_left_out(self):
        h = Harness("downloads", window=True)
        h.ctl.show()
        dlg = self.dialog(h)
        self.assertTrue(dlg.property("blocked"))
        self.assertEqual(len(dlg.property("chosen").toVariant()), 4)          # the duplicate can't be ticked
        qml_call(dlg, "setChoice", self.DL + "mystery_model_final2.safetensors", "folder", "diffusion_models")
        qml_call(dlg, "setChoice", self.DL + "add-detail-xl.safetensors", "on", False)
        spin(100)
        self.assertFalse(dlg.property("blocked"))
        qml_call(dlg, "startImport")
        spin(until=lambda: any(c.startswith("job run models import") for c in calls(h.calls)))
        self.assertIn("job run models import"
                      f" {self.DL}waiIllustriousSDXL_v160.safetensors=checkpoints"
                      f" {self.DL}noobaiXL_vpred_merge.safetensors=checkpoints"
                      f" {self.DL}mystery_model_final2.safetensors=diffusion_models", calls(h.calls))
        h.close()

    def test_copy_and_the_jobs_progress_and_results(self):
        h = Harness("downloads", window=True)
        h.ctl.show()
        dlg = self.dialog(h)
        qml_call(dlg, "setChoice", self.DL + "mystery_model_final2.safetensors", "on", False)
        dlg.setProperty("copyMode", True)
        qml_call(dlg, "startImport")
        spin(until=lambda: (h.state.job or {}).get("progress"))
        self.assertEqual(h.state.job["kind"], "import")
        self.assertEqual(h.state.job["title"], "Adding models")
        self.assertEqual(h.state.job["progress"]["phase"], "copying")
        spin(until=lambda: (h.state.job or {}).get("done"))
        self.assertTrue(any(c.startswith("job run models import --copy ") for c in calls(h.calls)))
        self.assertEqual([r["status"] for r in h.state.job["results"]], ["imported", "failed"])
        self.assertIn("already in loras/", h.state.error)
        spin(until=lambda: calls(h.calls).count("models scan --json") >= 2)   # Downloads looked at again
        self.assertIn("models last --json", calls(h.calls))
        h.close()

    def test_chosen_files_are_scanned_and_added_to_the_list(self):
        h = Harness("downloads")
        h.state.scanFiles([self.DL + "add-detail-xl.safetensors"], False)
        spin(until=lambda: (h.state.importScan or {}).get("files"))
        h.state.scanFiles([self.DL + "old_model.ckpt", self.DL + "add-detail-xl.safetensors"], True)
        spin(until=lambda: (h.state.importScan or {}).get("skipped"))
        self.assertEqual([f["name"] for f in h.state.importScan["files"]], ["add-detail-xl.safetensors"])
        self.assertEqual([f["name"] for f in h.state.importScan["skipped"]], ["old_model.ckpt"])
        h.close()


class Icon(unittest.TestCase):
    def test_the_tray_draws_the_app_icons_head_in_every_state(self):
        import re
        from golem_studio_admin import tray
        svg = (HERE.parent.parent / "desktop" / "golem-studio.svg").read_text()
        shapes = re.findall(r'<path d="([^"]+)" fill="#\w+"', svg)[1:]      # without the ground
        self.assertEqual(tuple(shapes[:5]), tray.HEAD)
        for kind in ("on", "off", "busy", "error"):
            for size in (16, 22):
                img = tray._draw(kind, size).toImage()
                lit = sum(img.pixelColor(x, y).alpha() > 0 for x in range(size) for y in range(size))
                self.assertGreater(lit, size * size // 8, (kind, size))

    def test_the_window_shows_the_head_too_and_no_sparkle(self):
        qml = HERE.parent / "qml"
        for f in qml.rglob("*.qml"):
            self.assertNotIn('"sparkle"', f.read_text(), f.name)
        self.assertIn("Head {", (qml / "GolemStudio" / "TitleBar.qml").read_text())


class Screens(unittest.TestCase):
    """Every page in every scenario loads without a QML warning or error."""

    def test_every_screen_loads_cleanly(self):
        problems = []

        def handler(mode, ctx, msg):
            if "qml" in (ctx.file or "") or ".qml" in msg:
                problems.append(msg)

        old = qInstallMessageHandler(handler)
        try:
            for scenario in ("running", "generating", "waiting", "off", "busy", "starting", "stopping",
                             "failed", "driver-old", "up-to-date", "ahead", "no-notes", "downloads", "downloads-off"):
                h = Harness(scenario, window=True)
                h.ctl.show()
                for page in ("overview", "logs", "updates", "verify", "models", "rollback", "uninstall"):
                    h.window.setProperty("page", page)
                    spin(250)
                if scenario.startswith("downloads"):       # the import dialog: choosing, importing, results
                    h.state.scanDownloads()
                    dlg = Import.dialog(None, h)
                    qml_call(dlg, "setChoice", Import.DL + "mystery_model_final2.safetensors", "on", False)
                    qml_call(dlg, "startImport")
                    spin(until=lambda: (h.state.job or {}).get("done"))
                    spin(300)
                h.close()
        finally:
            qInstallMessageHandler(old)
        self.assertEqual(problems, [])


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
