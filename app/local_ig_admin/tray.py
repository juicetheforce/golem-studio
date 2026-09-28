"""The tray icon (s18). Only the icon is ours: Plasma draws the menu, tooltip and notifications.

Icons are drawn from the Phosphor sparkle at startup: grey outline when off, accent outline with a
spinner badge while starting or stopping, filled accent when on, grey with a warning badge after a
crash. The tray exists only while the app runs; nothing starts at login.
"""
from PySide6.QtCore import QObject, QPointF, QRectF, Qt, Signal
from PySide6.QtGui import QAction, QColor, QFont, QIcon, QPainter, QPen, QPixmap
from PySide6.QtWidgets import QMenu, QSystemTrayIcon

ACCENT = QColor("#9184d9")
GREY = QColor("#b2b6ca")
SPARKLE = ""   # Phosphor "sparkle"; regular and fill share the codepoint
WARNING = ""   # Phosphor "warning" (fill)


def _draw(kind, size):
    pm = QPixmap(size, size)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    p.setRenderHint(QPainter.TextAntialiasing)
    filled = kind == "on"
    font = QFont("Phosphor-Fill" if filled else "Phosphor")
    font.setPixelSize(int(size * 0.92))
    p.setFont(font)
    p.setPen(ACCENT if kind in ("on", "busy") else GREY)
    p.drawText(QRectF(0, 0, size, size), Qt.AlignCenter, SPARKLE)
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
    open_invoke = Signal()
    start = Signal()
    stop = Signal()
    show_window = Signal()
    quit = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.icons = {k: make_icon(k) for k in ("off", "busy", "on", "error")}
        self.icon = QSystemTrayIcon(self.icons["off"], self)
        self.icon.setToolTip("Local IG")
        self.menu = QMenu()
        self.state_item = self.menu.addAction("…")
        self.state_item.setEnabled(False)
        self.menu.addSeparator()
        self.open_item = self.menu.addAction("Open Invoke", self.open_invoke.emit)
        self.startstop = QAction("Start Invoke", self.menu)
        self.startstop.triggered.connect(self._startstop)
        self.menu.addAction(self.startstop)
        self.menu.addAction("Show Local IG", self.show_window.emit)
        self.menu.addSeparator()
        self.menu.addAction("Quit Local IG…", self.quit.emit)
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

    def notify(self, title, body, clicked=None):
        self.icon.showMessage(title, body, self.icons["on"], 8000)
