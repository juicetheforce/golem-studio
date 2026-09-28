import QtQuick

// Accent text that acts like a link or a quiet button.
Text {
    signal clicked()
    font.family: Theme.ui
    font.pixelSize: 12
    color: area.containsMouse ? Theme.accent300 : Theme.accent
    MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: parent.clicked() }
}
