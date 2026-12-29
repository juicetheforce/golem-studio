import QtQuick

// The status dot: on (accent with a glow), off (a neutral ring), half (accent ring, pulsing:
// starting or stopping).
Item {
    id: d
    property string kind: "off"    // on | off | half
    implicitWidth: 10; implicitHeight: 10
    Repeater {   // the glow: soft rings behind the dot
        model: d.kind === "off" ? 0 : 3
        Rectangle {
            anchors.centerIn: parent
            width: 10 + (index + 1) * 5; height: width; radius: width / 2
            color: Theme.tint(Theme.accent, d.kind === "on" ? 0.16 - index * 0.05 : 0.10 - index * 0.03)
        }
    }
    Rectangle {
        anchors.fill: parent
        radius: 5
        color: d.kind === "on" ? Theme.accent : "transparent"
        border.width: d.kind === "on" ? 0 : 2
        border.color: d.kind === "off" ? Theme.n500 : Theme.accent
        SequentialAnimation on opacity {
            running: d.kind === "half"; loops: Animation.Infinite
            NumberAnimation { to: 0.35; duration: 900; easing.type: Easing.InOutSine }
            NumberAnimation { to: 1; duration: 900; easing.type: Easing.InOutSine }
        }
    }
}
