import QtQuick

// The small uppercase label above a heading ("SERVICE", "UPDATE AVAILABLE").
Text {
    property bool dim: false
    font.family: Theme.ui
    font.pixelSize: 11
    font.letterSpacing: 1.1
    font.capitalization: Font.AllUppercase
    color: dim ? Theme.n500 : Theme.accent
}
