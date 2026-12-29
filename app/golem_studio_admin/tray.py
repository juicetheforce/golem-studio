"""The tray icon (s18). Only the icon is ours: Plasma draws the menu, tooltip and notifications.

Icons are drawn from the app icon's own sparkle (desktop/golem-studio.svg) at startup: filled with the
icon's accent gradient when on, grey when off, dimmed accent with a spinner badge while starting or
stopping, grey with a warning badge after a crash. The tray exists only while
the app runs; nothing starts at login.
"""
from PySide6.QtCore import QByteArray, QObject, QRectF, Qt, Signal
from PySide6.QtGui import QAction, QColor, QFont, QIcon, QPainter, QPen, QPixmap
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QMenu, QSystemTrayIcon

ACCENT = QColor("#9184d9")
GREY = QColor("#b2b6ca")
WARNING = ""   # Phosphor "warning" (fill)


# The Phosphor sparkle (fill) in the app icon's 64-unit grid: the same path as desktop/golem-studio.svg
# (app/tests checks that they match).
SPARKLE_PATH = (
    "M43.88 35.12 C43.88 35.67 43.73 36.15 43.43 36.56 C43.13 36.98 42.75 37.28 42.28 37.47 L42.23 37.47 "
    "L34.19 40.44 L31.22 48.48 C31.04 48.970 30.74 49.37 30.33 49.67 C29.91 49.97 29.43 50.12 28.88 50.12 "
    "C28.35 50.12 27.88 49.97 27.45 49.67 C27.03 49.37 26.73 48.98 26.58 48.52 L26.53 48.48 L23.56 40.44 "
    "L15.52 37.47 C15.03 37.28 14.63 36.98 14.33 36.56 C14.03 36.15 13.88 35.67 13.88 35.12 C13.88 34.60 "
    "14.03 34.13 14.33 33.70 C14.63 33.26 15.02 32.97 15.48 32.81 L15.52 32.78 L23.56 29.81 L26.53 21.77 "
    "C26.72 21.27 27.02 20.87 27.44 20.57 C27.85 20.27 28.33 20.12 28.88 20.12 C29.40 20.12 29.87 20.27 "
    "30.30 20.57 C30.74 20.87 31.03 21.25 31.19 21.72 L31.22 21.77 L34.19 29.81 L42.23 32.78 C42.73 32.96 "
    "43.13 33.26 43.43 33.67 C43.73 34.09 43.88 34.56 43.88 35.08 Z M35.12 20.12 L37.62 20.12 L37.62 22.62 "
    "C37.62 22.96 37.75 23.25 38.00 23.50 C38.25 23.75 38.54 23.88 38.88 23.88 C39.22 23.88 39.51 23.75 "
    "39.76 23.50 C40.00 23.25 40.12 22.96 40.12 22.62 L40.12 20.12 L42.62 20.12 C42.97 20.12 43.26 20.00 "
    "43.51 19.75 C43.75 19.50 43.88 19.21 43.88 18.88 C43.88 18.53 43.75 18.24 43.51 17.99 C43.26 17.75 "
    "42.97 17.62 42.62 17.62 L40.12 17.62 L40.12 15.12 C40.12 14.78 40.00 14.49 39.76 14.24 C39.51 14.00 "
    "39.22 13.88 38.88 13.88 C38.54 13.88 38.25 14.00 38.00 14.24 C37.75 14.49 37.62 14.78 37.62 15.12 "
    "L37.62 17.62 L35.12 17.62 C34.79 17.62 34.50 17.75 34.25 17.99 C34.00 18.24 33.88 18.53 33.88 18.88 "
    "C33.88 19.21 34.00 19.50 34.25 19.75 C34.50 20.00 34.79 20.12 35.12 20.12 Z M48.88 25.12 L47.62 25.12 "
    "L47.62 23.88 C47.62 23.53 47.50 23.24 47.26 22.99 C47.01 22.75 46.72 22.62 46.38 22.62 C46.04 22.62 "
    "45.75 22.75 45.50 22.99 C45.25 23.24 45.12 23.53 45.12 23.88 L45.12 25.12 L43.88 25.12 C43.54 25.12 "
    "43.25 25.25 43.00 25.49 C42.75 25.74 42.62 26.03 42.62 26.38 C42.62 26.71 42.75 27.00 43.00 27.25 "
    "C43.25 27.50 43.54 27.62 43.88 27.62 L45.12 27.62 L45.12 28.88 C45.12 29.21 45.25 29.50 45.50 29.75 "
    "C45.750 30.00 46.04 30.12 46.38 30.12 C46.72 30.12 47.01 30.00 47.26 29.75 C47.50 29.50 47.62 29.21 "
    "47.62 28.88 L47.62 27.62 L48.88 27.62 C49.22 27.62 49.51 27.50 49.76 27.25 C50.00 27.00 50.12 26.71 "
    "50.12 26.38 C50.12 26.03 50.00 25.74 49.76 25.49 C49.51 25.25 49.22 25.12 48.88 25.12 Z")


def _sparkle_svg(kind):
    """The sparkle alone, cropped to its bounds and always filled (an outline muddles the small
    marks at 16 px): the icon's gradient when on, the accent dimmed while busy, grey otherwise."""
    paint = {"on": 'fill="url(#g)"', "busy": f'fill="{ACCENT.name()}" fill-opacity=".6"'}.get(
        kind, f'fill="{GREY.name()}" fill-opacity=".8"')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="12 12 40 40"><defs>'
            '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d2cefd"/>'
            '<stop offset="1" stop-color="#9184d9"/></linearGradient></defs>'
            f'<path {paint} d="{SPARKLE_PATH}"/></svg>')


def _draw(kind, size):
    pm = QPixmap(size, size)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    p.setRenderHint(QPainter.TextAntialiasing)
    QSvgRenderer(QByteArray(_sparkle_svg(kind).encode())).render(p, QRectF(0, 0, size, size))
    b = size * 0.42
    badge = QRectF(size - b, size - b, b, b)
    if kind == "busy":
        pen = QPen(ACCENT, max(1.5, size / 14))
        pen.setCapStyle(Qt.RoundCap)
        p.setPen(pen)
        p.drawArc(badge.adjusted(pen.widthF(), pen.widthF(), -pen.widthF(), -pen.widthF()), 90 * 16, -270 * 16)
    elif kind == "error":
        f = QFont("Phosphor-Fill")
        f.setPixelSize(int(b))
        p.setFont(f)
        p.setPen(QColor("#e9e9ed"))
        p.drawText(badge, Qt.AlignCenter, WARNING)
    p.end()
    return pm


def make_icon(kind):
    icon = QIcon()
    for size in (16, 22, 24, 32, 44, 48, 64):
        icon.addPixmap(_draw(kind, size))
    return icon


class Tray(QObject):
    toggle_window = Signal()
    open_studio = Signal()
    open_invoke = Signal()
    start = Signal()
    stop = Signal()
    show_window = Signal()
    quit = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.icons = {k: make_icon(k) for k in ("off", "busy", "on", "error")}
        self.icon = QSystemTrayIcon(self.icons["off"], self)
        self.icon.setToolTip("Golem Studio")
        self.menu = QMenu()
        self.state_item = self.menu.addAction("…")
        self.state_item.setEnabled(False)
        self.menu.addSeparator()
        self.open_item = self.menu.addAction("Open the studio page", self.open_studio.emit)
        self.engine_item = self.menu.addAction("Open the engine (Invoke)", self.open_invoke.emit)
        self.startstop = QAction("Start Invoke", self.menu)
        self.startstop.triggered.connect(self._startstop)
        self.menu.addAction(self.startstop)
        self.menu.addAction("Show Golem Studio", self.show_window.emit)
        self.menu.addSeparator()
        self.menu.addAction("Quit Golem Studio…", self.quit.emit)
        self.icon.setContextMenu(self.menu)
        self.icon.activated.connect(self._activated)
        self._running = False
        self.icon.show()

    @staticmethod
    def available():
        return QSystemTrayIcon.isSystemTrayAvailable()

    def _activated(self, reason):
        if reason == QSystemTrayIcon.Trigger:        # left click; middle click does nothing
            self.toggle_window.emit()

    def _startstop(self):
        (self.stop if self._running else self.start).emit()

    def update(self, state, line, tooltip, gpu_busy):
        kind = {"on": "on", "starting": "busy", "stopping": "busy", "failed": "error"}.get(state, "off")
        self.icon.setIcon(self.icons[kind])
        self.icon.setToolTip(tooltip)
        self.state_item.setText(line)
        self._running = state in ("on", "starting")
        busy = state in ("starting", "stopping")
        self.startstop.setText("Stop Invoke" if self._running else
                               "Start Invoke anyway…" if gpu_busy else "Start Invoke")
        self.startstop.setEnabled(not busy)
        self.open_item.setEnabled(state == "on")
        self.engine_item.setEnabled(state == "on")

    def notify(self, title, body, clicked=None):
        self.icon.showMessage(title, body, self.icons["on"], 8000)
