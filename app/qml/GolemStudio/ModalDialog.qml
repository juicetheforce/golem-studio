import QtQuick

// A dialog over the window's content: neutral-900 scrim at 55%, the surface at the top elevation.
Item {
    id: m
    default property alias content: col.data
    property string title
    property string icon
    property bool head: false           // the golem instead of an icon
    property int dialogWidth: 460
    signal dismissed()
    anchors.fill: parent
    visible: false
    z: 100
    function open() { visible = true; box.forceActiveFocus() }
    function close() { visible = false }

    Rectangle { anchors.fill: parent; color: Theme.scrim }
    MouseArea { anchors.fill: parent; hoverEnabled: true; onWheel: (w) => { w.accepted = true } }
    Rectangle {
        id: box
        anchors.centerIn: parent
        width: m.dialogWidth
        height: col.implicitHeight + 44
        radius: Theme.radiusLg
        color: Theme.surface
        border.width: 1; border.color: Theme.n500
        focus: true
        Keys.onEscapePressed: { m.close(); m.dismissed() }
        Column {
            id: col
            x: 24; y: 22
            width: parent.width - 48
            spacing: 14
            Row {
                spacing: 10
                visible: m.title !== ""
                Icon { name: m.icon; visible: m.icon !== ""; size: 18; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Head { visible: m.head; size: 28; anchors.verticalCenter: parent.verticalCenter }
                Text { text: m.title; font.family: Theme.ui; font.pixelSize: 20; font.weight: Font.Medium; color: Theme.text }
            }
        }
    }
}
