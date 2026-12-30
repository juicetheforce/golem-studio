import QtQuick
import QtQuick.Window

// The golem head from the app icon, without its dark tile: in its colours, or grey when `lit` is off.
// tray.py draws it, so the window, the tray and the launcher all show the same shapes.
Image {
    property bool lit: true
    property int size: 18
    width: size; height: size
    sourceSize: Qt.size(size * Screen.devicePixelRatio, size * Screen.devicePixelRatio)
    source: "image://golem/" + (lit ? "on" : "off")
    smooth: true
}
