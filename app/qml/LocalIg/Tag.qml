import QtQuick

Rectangle {
    property alias text: label.text
    property bool accent: true
    implicitWidth: label.implicitWidth + 14
    implicitHeight: label.implicitHeight + 2
    radius: 6
    color: accent ? Theme.accent800 : Theme.n800
    Text {
        id: label
        anchors.centerIn: parent
        font.family: Theme.ui; font.pixelSize: 10
        color: parent.accent ? Theme.accent100 : Theme.n100
    }
}
