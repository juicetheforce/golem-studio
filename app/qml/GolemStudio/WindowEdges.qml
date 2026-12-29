import QtQuick

// Resize handles for the frameless window: 6px along every edge and corner, each handing the
// resize to KWin with startSystemResize() (a frameless Qt window has no resize border of its
// own). Off while maximised.
Item {
    id: root
    property int grip: 6
    readonly property var win: Window.window
    anchors.fill: parent
    z: 1000
    visible: win && win.visibility !== Window.Maximized && win.visibility !== Window.FullScreen

    component Grip: MouseArea {
        property int edges: 0
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton
        onPressed: if (root.win) root.win.startSystemResize(edges)
    }

    Grip { edges: Qt.TopEdge; cursorShape: Qt.SizeVerCursor; x: grip; width: parent.width - 2 * grip; height: grip }
    Grip { edges: Qt.BottomEdge; cursorShape: Qt.SizeVerCursor; x: grip; y: parent.height - grip; width: parent.width - 2 * grip; height: grip }
    Grip { edges: Qt.LeftEdge; cursorShape: Qt.SizeHorCursor; y: grip; width: grip; height: parent.height - 2 * grip }
    Grip { edges: Qt.RightEdge; cursorShape: Qt.SizeHorCursor; x: parent.width - grip; y: grip; width: grip; height: parent.height - 2 * grip }
    Grip { edges: Qt.TopEdge | Qt.LeftEdge; cursorShape: Qt.SizeFDiagCursor; width: grip * 2; height: grip * 2 }
    Grip { edges: Qt.TopEdge | Qt.RightEdge; cursorShape: Qt.SizeBDiagCursor; x: parent.width - grip * 2; width: grip * 2; height: grip * 2 }
    Grip { edges: Qt.BottomEdge | Qt.LeftEdge; cursorShape: Qt.SizeBDiagCursor; y: parent.height - grip * 2; width: grip * 2; height: grip * 2 }
    Grip { edges: Qt.BottomEdge | Qt.RightEdge; cursorShape: Qt.SizeFDiagCursor; x: parent.width - grip * 2; y: parent.height - grip * 2; width: grip * 2; height: grip * 2 }
}
