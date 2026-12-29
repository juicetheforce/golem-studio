import QtQuick

// A step of a long operation (1f): done, failed, current (with the live line on the right) or pending.
Item {
    id: row
    property string text
    property string phase: "pending"   // done | failed | current | pending
    property string detail
    width: parent ? parent.width : 400
    implicitHeight: 24
    Icon {
        id: ic
        name: parent.phase === "done" ? "check-circle" : parent.phase === "failed" ? "warning-circle"
            : parent.phase === "current" ? "circle-notch" : "circle"
        size: 18
        color: parent.phase === "pending" ? Theme.n600 : Theme.accent
        anchors.verticalCenter: parent.verticalCenter
        RotationAnimation on rotation { running: row.phase === "current"; loops: Animation.Infinite; from: 0; to: 360; duration: 1200 }
        // A stopped animation leaves the icon at its last angle; the finished icon stands upright.
        Connections { target: row; function onPhaseChanged() { if (row.phase !== "current") ic.rotation = 0 } }
    }
    Text {
        x: 30; anchors.verticalCenter: parent.verticalCenter
        width: parent.width - 30 - (det.visible ? det.implicitWidth + 16 : 0)
        elide: Text.ElideRight
        text: parent.text
        font.family: Theme.ui; font.pixelSize: 14
        color: parent.phase === "done" || parent.phase === "failed" ? Theme.n500 : parent.phase === "current" ? Theme.text : Theme.n600
    }
    Text {
        id: det
        visible: text !== ""
        text: parent.detail
        anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, parent.width * 0.45); elide: Text.ElideLeft
        font.family: Theme.mono; font.pixelSize: 12; color: Theme.n500
    }
}
