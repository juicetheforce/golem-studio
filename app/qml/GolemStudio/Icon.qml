import QtQuick
import "Ph.js" as Ph

// A Phosphor icon, drawn as a glyph of the icon font (regular, or fill).
Text {
    property string name
    property bool fill: false
    property int size: 16
    text: Ph.glyph(name)
    font.family: fill ? "Phosphor-Fill" : "Phosphor"
    font.pixelSize: size
    color: Theme.text
    verticalAlignment: Text.AlignVCenter
    horizontalAlignment: Text.AlignHCenter
    renderType: Text.QtRendering
}
