"""Golem Studio: start-up, the window, the tray, and the rules for closing and quitting.

- The window's X hides to the tray; the app and the service carry on. The first time, a
  notification says so.
- Quit is only in the tray menu and the app menu (and Ctrl+Q). If Invoke is running it asks: stop
  Invoke and quit, quit and leave it running, or cancel.
- Quitting, a crash, or SIGTERM from the installer never stops the service: nothing here stops it
  except the owner's explicit choice, and that runs as a detached job.
"""
import os
import signal
import sys

from PySide6.QtCore import Property, QMetaObject, QObject, QSettings, QTimer, QUrl, Signal, Slot
from PySide6.QtGui import QFontDatabase, QGuiApplication, QIcon
from PySide6.QtQml import QQmlApplicationEngine
from PySide6.QtQuickControls2 import QQuickStyle
from PySide6.QtWidgets import QApplication

from . import instance, paths
from .cli import Cli
from .state import AppState
from .tray import HeadImages, Tray, make_icon

UI_FONTS = ("Google Sans Flex", "Noto Sans")
MONO_FONTS = ("Google Sans Code", "Noto Sans Mono")


def pick_font(candidates):
    families = set(QFontDatabase.families())
    for name in candidates:
        if name in families:
            return name
    return candidates[-1]


def load_icon_fonts():
    for name in ("Phosphor.ttf", "Phosphor-Fill.ttf"):
        f = paths.FONTS / name
        if f.exists():
            QFontDatabase.addApplicationFont(str(f))
        else:
            print(f"golem-studio-admin: icon font missing: {f}", file=sys.stderr)


class Controller(QObject):
    """What the QML window calls for anything that isn't golem-studio itself."""

    quitAsked = Signal(bool)          # the quit dialog: True when Invoke is running
    stopAsked = Signal("QVariant")    # the stop-while-generating dialog, with the queue
    showPage = Signal(str)
    framelessChanged = Signal()

    def __init__(self, app, state, tray, settings):
        super().__init__()
        self.app, self.state, self.tray, self.settings = app, state, tray, settings
        self.window = None
        self.instance = None
        self.quitting = False
        self._quit_after_choice = False
        self._geometry_timer = QTimer(self)
        self._geometry_timer.setSingleShot(True)
        self._geometry_timer.setInterval(350)
        self._geometry_timer.timeout.connect(self._save_geometry)
        state.stopChoiceNeeded.connect(self._stop_choice)
        state.notify.connect(tray.notify)
        state.transition.connect(self._transition)
        state.statusChanged.connect(self._status_to_tray)

    # --- the window -------------------------------------------------------------------------

    def attach(self, window):
        self.window = window
        w = int(self.settings.value("window/width", 860))
        h = int(self.settings.value("window/height", 560))
        screen = QGuiApplication.primaryScreen()
        if screen:
            biggest = max(QGuiApplication.screens(), key=lambda s: s.availableSize().width() * s.availableSize().height())
            w = min(w, biggest.availableSize().width())
            h = min(h, biggest.availableSize().height())
        window.resize(max(w, 760), max(h, 520))
        window.widthChanged.connect(lambda *_: self._geometry_timer.start())
        window.heightChanged.connect(lambda *_: self._geometry_timer.start())
        window.visibilityChanged.connect(lambda *_: self._geometry_timer.start())
        window.visibleChanged.connect(self._visible_changed)

    def _visible_changed(self, *_):
        visible = self.window.isVisible()
        self.state.setWindowVisible(visible)
        if self.instance:
            self.instance.set_visible(visible)

    def _save_geometry(self):
        """Size and maximised, never position: Wayland places windows. Written once it settles."""
        from PySide6.QtGui import QWindow
        try:
            if not self.window or not self.window.isVisible():
                return
        except RuntimeError:   # the window is already gone (quitting)
            return
        maximised = self.window.visibility() == QWindow.Maximized
        self.settings.setValue("window/maximised", maximised)
        if not maximised:
            self.settings.setValue("window/width", self.window.width())
            self.settings.setValue("window/height", self.window.height())
        self.settings.sync()

    def show(self, token=""):
        if not self.window:
            return
        if token:
            # Qt's Wayland backend activates with the launch's XDG activation token.
            os.environ["XDG_ACTIVATION_TOKEN"] = token
        if self.settings.value("window/maximised", False) in (True, "true"):
            self.window.showMaximized()
        else:
            self.window.show()
        self.window.raise_()
        self.window.requestActivate()

    @Slot()
    def toggleWindow(self):
        if self.window.isVisible() and self.window.isActive():
            self.window.hide()
        else:
            self.show()

    @Property(bool, notify=framelessChanged)
    def frameless(self):
        # The design's own title bar (ADMIN-PLAN.md §3); GOLEM_STUDIO_NATIVE_FRAME=1 falls back to KWin's.
        return os.environ.get("GOLEM_STUDIO_NATIVE_FRAME", "0") != "1"

    @Property(bool, notify=framelessChanged)
    def outline(self):
        # KWin draws no shadow around a frameless Qt window, so the window gets a 1px edge instead.
        return os.environ.get("GOLEM_STUDIO_OUTLINE", "1") != "0"

    @Slot()
    def windowClosing(self):
        """The X: hide to the tray (the QML onClosing handler refuses the close)."""
        if not self.tray_ok:
            self.window.showMinimized()
            return
        self.window.hide()
        if self.settings.value("notice/tray", "") != "shown":
            self.settings.setValue("notice/tray", "shown")
            self.settings.sync()
            self.tray.notify("Golem Studio is still in the tray",
                             "Closing the window doesn't quit the app or stop Invoke. "
                             "Quit from the tray icon's menu.")

    @Slot(str)
    def saveLog(self, text):
        """Logs → Save: a plain text file in ~/Downloads."""
        import time
        from pathlib import Path
        d = Path.home() / "Downloads"
        d.mkdir(exist_ok=True)
        f = d / time.strftime("golem-studio-log-%Y%m%d-%H%M%S.txt")
        f.write_text(text + "\n")
        self.tray.notify("Log saved", str(f))

    # --- quitting --------------------------------------------------------------------------------

    @Slot()
    def requestQuit(self):
        s = self.state.status or {}
        running = s.get("state") in ("on", "starting", "stopping")
        if not running:
            return self._quit()
        self.show()
        self.quitAsked.emit(True)

    @Slot()
    def quitLeaveRunning(self):
        self._quit()

    @Slot()
    def quitStopping(self):
        """Stop Invoke and quit: graceful, and asks first if Invoke is generating."""
        if self.state._queue_busy():
            self._quit_after_choice = True
            self.stopAsked.emit(self.state.status.get("queue"))
            return
        self.state.stop_then("now", self._quit)

    @Slot(str)
    def stopChosen(self, mode):
        """The owner's answer to the stop-while-generating dialog (idle or cancel)."""
        if self._quit_after_choice:
            self._quit_after_choice = False
            self.state.stop_then(mode, self._quit)
        else:
            self.state.stop(mode)

    @Slot()
    def stopDialogCancelled(self):
        self._quit_after_choice = False

    def _stop_choice(self, queue):
        self.show()
        self.stopAsked.emit(queue)

    def _quit(self):
        self.quitting = True
        self._save_geometry()
        self.state.shutdown()
        self.app.quit()

    # --- status to tray and notifications -----------------------------------------------------------

    def _status_to_tray(self):
        s = self.state.status or {}
        st = s.get("state", "off")
        g = s.get("gpu") or {}
        used, total = g.get("vram_used_mb"), g.get("vram_total_mb")
        vram = f"{used / 1024:.1f} of {round(total / 1024)} GB VRAM" if used is not None and total else ""
        q = s.get("queue") or {}
        left = (q.get("pending") or 0) + (q.get("in_progress") or 0) + (q.get("waiting") or 0)
        words = {"on": "Running", "off": "Off", "starting": "Starting…", "stopping": "Stopping…",
                 "failed": "Stopped unexpectedly"}
        line = words.get(st, st)
        if st == "on" and s.get("uptime_s") is not None:
            m = s["uptime_s"] // 60
            line += f" · up {m // 60} h {m % 60} min" if m >= 60 else f" · up {m} min"
        tip = "Golem Studio — " + " · ".join(x for x in (words.get(st, st), vram, f"{left} in the queue" if left else "") if x)
        self.tray.update(st, line, tip, bool(g.get("busy")))

    def _transition(self, old, new):
        if new == "failed" and old in ("on", "starting"):
            f = (self.state.status or {}).get("failure") or {}
            why = f.get("last_error") or f"It exited with code {f.get('exit_code')}."
            self.tray.notify("Invoke stopped unexpectedly", f"{why} It stays off until you start it.")


def use_own_cache():
    """Before Qt starts: its caches go to ~/golem-studio/cache/app (paths.CACHE)."""
    os.environ["XDG_CACHE_HOME"] = str(paths.CACHE)


def self_check():
    """--self-check (for `golem-studio verify`): load the QML components offscreen and report the fonts
    and plugins as one JSON line. Starts no window, no tray and no second instance."""
    import json
    use_own_cache()
    os.environ["QT_QPA_PLATFORM"] = "offscreen"
    QQuickStyle.setStyle("Basic")
    app = QGuiApplication(["golem-studio-admin"])
    load_icon_fonts()
    fams = set(QFontDatabase.families())
    engine = QQmlApplicationEngine()
    engine.addImportPath(str(paths.APP_DIR / "qml"))
    engine.addImageProvider("golem", HeadImages())
    errors = []
    engine.warnings.connect(lambda ws: errors.extend(w.toString() for w in ws))
    engine.load(QUrl.fromLocalFile(str(paths.APP_DIR / "qml" / "SelfCheck.qml")))
    out = {"qml": bool(engine.rootObjects()) and not errors, "errors": errors[:3],
           "ui_font": pick_font(UI_FONTS), "mono_font": pick_font(MONO_FONTS),
           "preferred_fonts": UI_FONTS[0] in fams and MONO_FONTS[0] in fams,
           "phosphor": "Phosphor" in fams and "Phosphor-Fill" in fams}
    print(json.dumps(out))
    del engine, app
    return 0 if out["qml"] and out["phosphor"] else 1


def main(argv=None):
    argv = list(sys.argv if argv is None else argv)
    if "--self-check" in argv:
        return self_check()
    use_own_cache()
    QQuickStyle.setStyle("Basic")
    app = QApplication(argv)
    app.setApplicationName("Golem Studio")
    app.setOrganizationName("golem-studio")
    app.setDesktopFileName("golem-studio")
    app.setQuitOnLastWindowClosed(False)

    if instance.hand_over(argv):
        return 0
    inst = instance.Instance()

    # SIGTERM (install.sh / uninstall.sh) and Ctrl+C: quit quietly; the service is left alone.
    # Queued, not called: a quit() before app.exec() has started is ignored, and the installer can
    # send SIGTERM while the app is still loading.
    signal.signal(signal.SIGTERM, lambda *_: QTimer.singleShot(0, app.quit))
    signal.signal(signal.SIGINT, lambda *_: QTimer.singleShot(0, app.quit))
    tick = QTimer()
    tick.start(250)          # lets Python run its signal handlers while Qt's loop is busy
    tick.timeout.connect(lambda: None)

    load_icon_fonts()
    # The launcher's SVG, so the task switcher shows the same icon; the tray's head if it's missing.
    app.setWindowIcon(QIcon(str(paths.ICON)) if paths.ICON.exists() else make_icon("on"))
    paths.SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    settings = QSettings(str(paths.SETTINGS), QSettings.IniFormat)

    cli = Cli()
    state = AppState(cli)
    tray = Tray()
    ctl = Controller(app, state, tray, settings)
    ctl.tray_ok = Tray.available()
    tray.toggle_window.connect(ctl.toggleWindow)
    tray.show_window.connect(ctl.show)
    tray.open_studio.connect(state.openStudio)
    tray.open_invoke.connect(state.openInvoke)
    tray.start.connect(lambda: _tray_start(ctl, state))
    tray.stop.connect(lambda: (ctl.show(), state.requestStop()))
    tray.quit.connect(ctl.requestQuit)
    tray.icon.messageClicked.connect(ctl.show)
    inst.show_requested.connect(ctl.show)
    ctl.instance = inst

    engine = QQmlApplicationEngine()
    engine.addImportPath(str(paths.APP_DIR / "qml"))
    engine.addImageProvider("golem", HeadImages())
    ctx = engine.rootContext()
    ctx.setContextProperty("app", state)
    ctx.setContextProperty("ctl", ctl)
    ctx.setContextProperty("uiFont", pick_font(UI_FONTS))
    ctx.setContextProperty("monoFont", pick_font(MONO_FONTS))
    engine.load(QUrl.fromLocalFile(str(paths.APP_DIR / "qml" / "Main.qml")))
    if not engine.rootObjects():
        inst.close()
        return 1
    ctl.attach(engine.rootObjects()[0])

    state.refresh()
    state.scanDownloads()         # model files waiting in ~/Downloads: a quiet card, nothing pops up
    state.jobs.reattach()
    state.checkUpdates()          # once per start, for the badge only; nothing is ever applied here
    state.followLogs()
    if "--hidden" not in argv:
        ctl.show(os.environ.pop("XDG_ACTIVATION_TOKEN", ""))
    shot = os.environ.get("GOLEM_STUDIO_ADMIN_SHOT")
    if shot:
        _screenshot(app, ctl, engine.rootObjects()[0], shot)

    code = app.exec()
    state.shutdown()
    inst.close()
    return code


def _screenshot(app, ctl, window, spec):
    """Tests and design checks: GOLEM_STUDIO_ADMIN_SHOT=<png>[,<page>[,<dialog>]] renders one screen
    (dialog: quit, stop, menu, import or import-run), saves it and quits. Works offscreen (QT_QPA_PLATFORM=offscreen)."""
    out, page, dialog = (spec.split(",") + ["", ""])[:3]
    if page:
        window.setProperty("page", page)
    def open_dialog():
        if dialog == "quit":
            ctl.quitAsked.emit(True)
        elif dialog == "stop":
            ctl.stopAsked.emit((ctl.state.status or {}).get("queue") or {})
        elif dialog == "menu":
            window.findChild(QObject, "appMenu").setProperty("visible", True)
        elif dialog.startswith("call:"):          # a state slot, e.g. call:applyUpdate
            getattr(ctl.state, dialog[5:])()
        elif dialog.startswith("import"):         # import, or import-run: pressed Import after a second
            dlg = window.findChild(QObject, "importDialog")
            QMetaObject.invokeMethod(dlg, "openDownloads")
            if dialog == "import-run":
                QTimer.singleShot(1000, lambda: QMetaObject.invokeMethod(dlg, "startImport"))
        elif dialog:
            window.setProperty("shotDialog", dialog)
    def save():
        window.grabWindow().save(out)
        ctl.quitting = True
        app.quit()
    QTimer.singleShot(1500, open_dialog)
    QTimer.singleShot(int(os.environ.get("GOLEM_STUDIO_ADMIN_SHOT_MS", "2500")), save)


def _tray_start(ctl, state):
    s = state.status or {}
    if (s.get("gpu") or {}).get("busy"):
        ctl.show()            # "Start Invoke anyway…" opens the window first, where it's explained
        ctl.showPage.emit("overview")
    else:
        state.start(False)
