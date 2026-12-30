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
# that they match), without the pupils and the inner ear, which only blur at tray sizes. Top, front, jaw, side.
HEAD = (
    ("M776 827 1015 696 1291 798 1218 838 1041 772 949 823 1040 858 1065 845 1031 832 1075 808 "
     "1194 852 1053 931Z"),
    ("M696 874 717 862 846 910 887 971 910 980 956 950 1080 994 1099 1019V1182L1078 1191 948 1143 "
     "908 1084 887 1076 843 1105 714 1058 696 1035ZM769 922 822 941 856 986V1039L827 1058 762 1035 "
     "736 1000V942ZM975 997 1028 1016 1061 1061V1114L1032 1133 967 1110 941 1074V1018Z"),
    ("M736 1114 785 1132V1165L826 1180V1149L977 1207V1239L1013 1253V1222L1062 1240V1353L736 1223Z"),
    ("M1145 936 1323 838C1339 829 1351 839 1351 854V1163C1351 1180 1340 1201 1324 1210L1131 "
     "1317V1222L1145 1217V1140L1219 1118C1247 1108 1269 1066 1269 1030C1269 998 1249 982 1220 "
     "992L1145 1021Z"),
)
COLOURS = {"on": ("#c4f4ee", "#45c4c6", "#45c4c6", "#5b62c9"), "off": ("#d5d9e6", "#b2b6ca", "#b2b6ca", "#7f859c")}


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
