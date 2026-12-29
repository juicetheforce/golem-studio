import QtQuick

// Nocturne's button: primary is an accent outline (never a fill), secondary a divider outline,
// ghost has no outline. Hover and press tint from the accent or the text colour.
Item {
    id: b
    property string text
    property string icon
    property string kind: "secondary"      // primary | secondary | ghost
    property color ghostColor: Theme.n400
    property int fontSize: 14
    property real padH: kind === "ghost" ? 6 : 10
    property real padV: 6
    property bool wide: false              // left-aligned content, for full-width choices
    signal clicked()

    readonly property color fg: kind === "primary" ? Theme.accent : kind === "ghost" ? ghostColor : Theme.text
    implicitWidth: row.implicitWidth + 2 * padH + 2
    implicitHeight: Math.max(row.implicitHeight, 17) + 2 * padV + 2
    opacity: enabled ? 1 : Theme.disabledOpacity
    activeFocusOnTab: true

    Rectangle {
        anchors.fill: parent
        radius: Theme.radiusMd
        border.width: b.kind === "ghost" ? 0 : 1
        border.color: b.kind === "primary" ? Theme.accent : Theme.divider
        color: !b.enabled ? "transparent"
             : area.pressed ? Theme.tint(b.kind === "secondary" ? Theme.text : Theme.accent, b.kind === "secondary" ? 0.14 : 0.2)
             : area.containsMouse ? Theme.tint(b.kind === "secondary" ? Theme.text : Theme.accent, b.kind === "secondary" ? 0.07 : 0.11)
             : "transparent"
    }
    Rectangle {   // keyboard focus: 2px accent ring, 2px out
        anchors.fill: parent; anchors.margins: -3
        radius: Theme.radiusMd + 3; color: "transparent"
        border.width: 2; border.color: Theme.accent
        visible: b.activeFocus && !area.pressed
    }
    Row {
        id: row
        spacing: 6
        x: b.wide ? b.padH + 1 : (b.width - implicitWidth) / 2
        anchors.verticalCenter: parent.verticalCenter
        Icon { name: b.icon; visible: b.icon !== ""; size: b.fontSize + 1; color: b.fg; anchors.verticalCenter: parent.verticalCenter }
        Text {
            text: b.text; visible: b.text !== ""
            font.family: Theme.ui; font.pixelSize: b.fontSize; font.weight: Font.Medium
            color: b.fg
            anchors.verticalCenter: parent.verticalCenter
        }
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        enabled: b.enabled
        cursorShape: Qt.PointingHandCursor
        onClicked: b.clicked()
    }
    Keys.onReturnPressed: if (enabled) clicked()
    Keys.onSpacePressed: if (enabled) clicked()
}
