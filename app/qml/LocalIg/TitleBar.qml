import QtQuick

// The top bar: the brand, which opens the app menu (s9). The design's window buttons, dragging
// and resizing (a frameless window) wait for the owner's OK on ADMIN-PLAN.md §3; until then
// KWin's own frame sits above this bar.
Item {
    id: bar
    property bool menuOpen: false
    property bool dim: false
    signal menuClicked()
    implicitHeight: 38

    Rectangle {
        id: brand
        x: 8; anchors.verticalCenter: parent.verticalCenter
        width: brandRow.implicitWidth + 16; height: 28
        radius: Theme.radiusMd
        color: bar.menuOpen ? Theme.tint(Theme.text, 0.08) : area.containsMouse ? Theme.tint(Theme.text, 0.05) : "transparent"
        Row {
            id: brandRow
            anchors.centerIn: parent
            spacing: 8
            Icon { name: "sparkle"; size: 15; color: bar.dim ? Theme.n500 : Theme.accent; anchors.verticalCenter: parent.verticalCenter }
            Text { text: "Local IG"; font.family: Theme.ui; font.pixelSize: 13; font.weight: Font.Medium; color: Theme.text; anchors.verticalCenter: parent.verticalCenter }
            Icon { name: "caret-down"; size: 10; color: Theme.n500; anchors.verticalCenter: parent.verticalCenter }
        }
        MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: bar.menuClicked() }
    }
}
