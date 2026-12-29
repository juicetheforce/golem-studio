import QtQuick

// An item in the side rail. Selected: accent at 12% behind accent text. A sub-item (inside
// Maintenance) is indented and shows selection by colour alone.
Item {
    id: r
    property string icon
    property string text
    property bool selected: false
    property bool sub: false
    property bool dim: false
    property bool parentItem: false
    property int badge: 0
    signal clicked()
    implicitHeight: sub ? 28 : 34
    width: parent ? parent.width : 148

    Rectangle {
        anchors.fill: parent
        radius: Theme.radiusMd
        color: r.selected && !r.sub ? Theme.tint(Theme.accent, 0.12)
             : area.containsMouse ? Theme.tint(Theme.text, 0.05) : "transparent"
    }
    Row {
        x: r.sub ? 34 : 10
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10
        Icon {
            name: r.icon; visible: r.icon !== ""; size: 13
            color: r.selected || r.parentItem ? Theme.accent : Theme.n400
            anchors.verticalCenter: parent.verticalCenter
        }
        Text {
            text: r.text
            font.family: Theme.ui; font.pixelSize: r.sub ? 12 : 13
            color: r.selected ? Theme.accent : r.parentItem ? Theme.text : r.dim ? Theme.n500 : Theme.n400
            anchors.verticalCenter: parent.verticalCenter
        }
    }
    Tag {
        visible: r.badge > 0
        text: String(r.badge)
        anchors.right: parent.right; anchors.rightMargin: 8
        anchors.verticalCenter: parent.verticalCenter
    }
    MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: r.clicked() }
}
