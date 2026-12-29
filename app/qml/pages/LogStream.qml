import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// 1b's quiet log stream: the newest lines, the oldest faded, under a fading rule.
Item {
    property int lines: 4
    readonly property var tail: {
        var all = app.logLines || []
        return all.slice(Math.max(0, all.length - lines)).reverse()
    }
    implicitHeight: col.implicitHeight + 16
    FadeRule { width: parent.width }
    Column {
        id: col
        y: 16; width: parent.width; spacing: 6
        Repeater {
            model: parent.parent.tail
            Row {
                spacing: 14
                opacity: index === parent.parent.tail.length - 1 && index > 0 ? 0.6 : 1
                Text { text: Fmt.clockSecs(modelData.t); font.family: Theme.mono; font.pixelSize: 12; color: Theme.n600 }
                Text {
                    width: col.width - 90; elide: Text.ElideRight
                    text: modelData.msg; font.family: Theme.mono; font.pixelSize: 12
                    color: index === 0 ? Theme.n300 : Theme.n500
                }
            }
        }
    }
}
