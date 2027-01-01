"""The tray icon (s18). Only the icon is ours: Plasma draws the menu, tooltip and notifications.

Icons are drawn from the app icon's own golem head (desktop/golem-studio.svg) at startup: in its
colours when on, grey when off, dimmed with a spinner badge while starting or
stopping, grey with a warning badge after a crash. The tray exists only while
the app runs; nothing starts at login.
"""
from PySide6.QtCore import QByteArray, QObject, QRectF, Qt, Signal
from PySide6.QtGui import QAction, QColor, QFont, QIcon, QPainter, QPen, QPixmap
from PySide6.QtQuick import QQuickImageProvider
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QMenu, QSystemTrayIcon

ACCENT = QColor("#45c4c6")
WARNING = ""   # Phosphor "warning" (fill)


# The golem head in the app icon's own units: the same shapes as desktop/golem-studio.svg (app/tests checks
# that they match), without the pupils, which only blur at tray sizes. Top, front, jaw, side, arm of the glasses.
HEAD = (
    ("M776 827 1015 696 1291 798 1218 838 1041 772 949 823 1040 858 1065 845 1031 832 1075 808 "
     "1194 852 1053 931Z"),
    ("M694 877 720 863 847 908 887 968 912 977 960 949 1102 1001V1175L1075 1190 948 1143 908 "
     "1086V1043L886 1036V1076L842 1106 718 1062 694 1033ZM736.7 939.3 764.3 922.7 826.7 943.3 "
     "852.3 977.7V1040.7L824 1057.7 761.7 1035 736.7 997.7ZM941.7 1014.3 969.3 997.7 1031.7 1018.3 "
     "1057.3 1052.7V1115.7L1029 1132.7 966.7 1110 941.7 1072.7Z"),
    ("M736 1114 785 1132V1165L826 1180V1149L977 1207V1239L1013 1253V1222L1062 1240V1353L736 1223Z"),
    ("M1129 943 1351 819.3 1351 955.3 1285 992.1 1285 928.1 1203 973.8 1203 973.8 1129 1015ZM1129 "
     "1105 1203 1063.8 1203 1063.8 1351 981.3 1351 1192.3 1129 1316 1129 1204 1129 1204 1229 "
     "1148.3 1229 1188.3 1279 1160.5 1279 1094.5 1129 1178Z"),
    ("M1101 1052.6 1262 962.9 1262 1008.9 1101 1098.6Z"),
)
COLOURS = {"on": ("#c4f4ee", "#45c4c6", "#45c4c6", "#5b62c9", "#45c4c6"), "off": ("#d5d9e6", "#b2b6ca", "#b2b6ca", "#7f859c", "#b2b6ca")}


def _head_svg(kind):
    """The head alone, cropped to its bounds: in the icon's colours when on, dimmed while busy, grey otherwise."""
    colours = COLOURS["on" if kind in ("on", "busy") else "off"]
    opacity = {"on": 1, "busy": .6}.get(kind, .85)
    shapes = "".join(f'<path d="{d}" fill="{c}" fill-rule="evenodd"/>' for d, c in zip(HEAD, colours))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="683 684 680 680"><g opacity="{opacity}">{shapes}</g></svg>'


def _draw(kind, size):
    pm = QPixmap(size, size)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    p.setRenderHint(QPainter.TextAntialiasing)
    QSvgRenderer(QByteArray(_head_svg(kind).encode())).render(p, QRectF(0, 0, size, size))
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


class HeadImages(QQuickImageProvider):
    """The same head for the app's own window: image://golem/on and image://golem/off (Head.qml)."""

    def __init__(self):
        super().__init__(QQuickImageProvider.ImageType.Pixmap)

    def requestPixmap(self, kind, size, wanted):
        side = wanted.width() if wanted.width() > 0 else 64
        size.setWidth(side)
        size.setHeight(side)
        return _draw(kind, side)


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
