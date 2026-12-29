import QtQuick
import QtQuick.Shapes

// The design's own title bar, built the way Deckhand and Fleuron build theirs (ADMIN-PLAN.md §3):
// - the window is frameless; dragging the bar moves it through startSystemMove(), so KWin still
//   snaps and tiles it, and a double-click maximises or restores;
// - minimise, maximise and close on the right, in Breeze's order; maximise shows the restore mark
//   while maximised;
// - the brand and buttons recede to 30% while another window is active, since nothing outside the
//   app dims a window that draws its own frame.
// There's no right-click window menu: Qt has no call for it on Wayland. Alt+F3 still opens it.
Item {
    id: bar
    property bool menuOpen: false
    property bool dim: false            // the sparkle goes neutral when Invoke isn't running
    property bool frameless: true
    readonly property var win: Window.window
    readonly property bool focused: win ? win.active : true
    readonly property bool maximised: win ? win.visibility === Window.Maximized : false
    signal menuClicked()
    implicitHeight: 38

    // The bar itself moves the window; the brand and buttons sit above this.
    Item {
        anchors.fill: parent
        visible: bar.frameless
        DragHandler {
            target: null
            grabPermissions: PointerHandler.CanTakeOverFromAnything
            onActiveChanged: if (active && bar.win) bar.win.startSystemMove()
        }
        TapHandler {
            acceptedButtons: Qt.LeftButton
            onDoubleTapped: bar.toggleMaximised()
        }
    }

    function toggleMaximised() {
        if (!win) return
        if (maximised) win.showNormal(); else win.showMaximized()
    }

    Rectangle {
        id: brand
        x: 8; anchors.verticalCenter: parent.verticalCenter
        width: brandRow.implicitWidth + 16; height: 28
        radius: Theme.radiusMd
        opacity: bar.focused || area.containsMouse ? 1 : 0.3
        color: bar.menuOpen ? Theme.tint(Theme.text, 0.08) : area.containsMouse ? Theme.tint(Theme.text, 0.05) : "transparent"
        Row {
            id: brandRow
            anchors.centerIn: parent
            spacing: 8
            Icon { name: "sparkle"; size: 15; color: bar.dim ? Theme.n500 : Theme.accent; anchors.verticalCenter: parent.verticalCenter }
            Text { text: "Golem Studio"; font.family: Theme.ui; font.pixelSize: 13; font.weight: Font.Medium; color: Theme.text; anchors.verticalCenter: parent.verticalCenter }
            Icon { name: "caret-down"; size: 10; color: Theme.n500; anchors.verticalCenter: parent.verticalCenter }
        }
        MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: bar.menuClicked() }
    }

    Row {
        visible: bar.frameless
        anchors.right: parent.right; anchors.rightMargin: 6
        anchors.verticalCenter: parent.verticalCenter
        spacing: 2
        WindowButton { kind: "minimise"; label: "Minimise"; onClicked: bar.win.showMinimized() }
        WindowButton { kind: bar.maximised ? "restore" : "maximise"; label: bar.maximised ? "Restore" : "Maximise"; onClicked: bar.toggleMaximised() }
        WindowButton { kind: "close"; label: "Close"; onClicked: bar.win.close() }
    }

    // A button: 26×24, the mark on a 14px grid in the text colour (Deckhand's glyphs).
    component WindowButton: Rectangle {
        id: wb
        property string kind
        property string label
        signal clicked()
        width: 26; height: 24; radius: 7
        color: ma.containsMouse ? Theme.tint(Theme.text, ma.pressed ? 0.14 : 0.08) : "transparent"
        opacity: bar.focused || ma.containsMouse ? 1 : 0.3
        Shape {
            anchors.centerIn: parent
            width: 14; height: 14
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                strokeColor: ma.containsMouse ? Theme.text : Theme.tint(Theme.text, 0.6)
                strokeWidth: 1.4; fillColor: "transparent"
                capStyle: ShapePath.RoundCap; joinStyle: ShapePath.RoundJoin
                PathSvg {
                    path: wb.kind === "minimise" ? "M3 7.5 H11"
                        : wb.kind === "maximise" ? "M4.5 3 H9.5 A1.5 1.5 0 0 1 11 4.5 V9.5 A1.5 1.5 0 0 1 9.5 11 H4.5 A1.5 1.5 0 0 1 3 9.5 V4.5 A1.5 1.5 0 0 1 4.5 3 Z"
                        : wb.kind === "restore" ? "M4 4.5 H8 A1.5 1.5 0 0 1 9.5 6 V10 A1.5 1.5 0 0 1 8 11.5 H4 A1.5 1.5 0 0 1 2.5 10 V6 A1.5 1.5 0 0 1 4 4.5 Z M5 2.5 H10 A1.5 1.5 0 0 1 11.5 4 V9"
                        : "M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5"
                }
            }
        }
        MouseArea { id: ma; anchors.fill: parent; hoverEnabled: true; onClicked: wb.clicked() }
        Accessible.role: Accessible.Button
        Accessible.name: label
    }
}
