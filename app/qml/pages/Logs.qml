import QtQuick
import QtQuick.Controls.Basic
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Logs (1k): InvokeAI's journal, followed live, with a level filter, text filter, Follow, Copy
// and Save. The status stays in the strip at the top.
Item {
    id: page
    readonly property var s: app.status || ({})
    readonly property var g: s.gpu || ({})
    property string level: "all"
    property string filter: ""
    property bool follow: true
    readonly property var shown: (app.logLines || []).filter(function (l) {
        if (page.level === "warn" && ["WARNING", "ERROR", "CRITICAL"].indexOf(l.level) < 0) return false
        if (page.level === "error" && ["ERROR", "CRITICAL"].indexOf(l.level) < 0) return false
        return !page.filter || l.msg.toLowerCase().indexOf(page.filter.toLowerCase()) >= 0
    })
    function asText() { return shown.map(function (l) { return Fmt.clockSecs(l.t) + " " + l.level + " " + l.msg }).join("\n") }

    Item {
        id: strip
        width: parent.width; height: 52
        Row {
            x: 20; anchors.verticalCenter: parent.verticalCenter; spacing: 12
            StatusDot { kind: page.s.state === "on" ? "on" : (page.s.state === "starting" || page.s.state === "stopping") ? "half" : "off"; width: 8; height: 8; anchors.verticalCenter: parent.verticalCenter }
            Text { text: ({on: "Running", off: "Off", starting: "Starting…", stopping: "Stopping…", failed: "Stopped unexpectedly"})[page.s.state] || ""; font.family: Theme.ui; font.pixelSize: 13; font.weight: Font.Medium; color: Theme.text }
            Text { text: "VRAM " + Fmt.gb(page.g.vram_used_mb) + " / " + Fmt.gbWhole(page.g.vram_total_mb) + " GB · GPU " + (page.g.util || 0) + " %"; font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500 }
        }
        Row {
            anchors.right: parent.right; anchors.rightMargin: 20; anchors.verticalCenter: parent.verticalCenter; spacing: 8
            NButton { visible: page.s.state === "on"; icon: "stop"; text: "Stop"; padV: 4; onClicked: app.requestStop() }
            NButton { visible: page.s.state === "on"; kind: "primary"; icon: "arrow-square-out"; text: "Open the studio page"; padV: 4; onClicked: app.openStudio() }
            NButton { visible: page.s.state === "off" || page.s.state === "failed"; kind: "primary"; icon: "play"; text: "Start"; padV: 4; onClicked: app.start(!!page.g.busy) }
        }
        Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.divider }
    }
    Item {
        id: tools
        anchors.top: strip.bottom; width: parent.width; height: 48
        Row {
            x: 20; anchors.verticalCenter: parent.verticalCenter; spacing: 10
            Rectangle {
                width: seg.implicitWidth; height: 28; radius: Theme.radiusMd; color: "transparent"
                border.width: 1; border.color: Theme.divider; clip: true
                Row {
                    id: seg
                    Repeater {
                        model: [["all", "All"], ["warn", "Warnings"], ["error", "Errors"]]
                        Rectangle {
                            width: segText.implicitWidth + 20; height: 28; color: "transparent"
                            border.width: page.level === modelData[0] ? 1 : 0; border.color: Theme.accent
                            radius: Theme.radiusMd
                            Text { id: segText; anchors.centerIn: parent; text: modelData[1]; font.family: Theme.ui; font.pixelSize: 12; color: page.level === modelData[0] ? Theme.accent : Theme.n400 }
                            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: page.level = modelData[0] }
                        }
                    }
                }
            }
            TextField {
                width: 220; height: 28
                placeholderText: "Filter…"; placeholderTextColor: Theme.n600
                font.family: Theme.ui; font.pixelSize: 12; color: Theme.text
                background: Rectangle { radius: Theme.radiusMd; color: Theme.surface; border.width: 1; border.color: parent.activeFocus ? Theme.accent : Theme.divider }
                onTextChanged: page.filter = text
            }
        }
        Row {
            anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter; spacing: 2
            NButton { kind: "ghost"; icon: "arrow-line-down"; text: "Follow"; fontSize: 12; ghostColor: page.follow ? Theme.accent : Theme.n400; onClicked: page.follow = !page.follow }
            NButton { kind: "ghost"; icon: "copy"; text: "Copy"; fontSize: 12; onClicked: app.copy(page.asText()) }
            NButton { kind: "ghost"; icon: "download-simple"; text: "Save"; fontSize: 12; onClicked: ctl.saveLog(page.asText()) }
        }
    }
    ListView {
        id: list
        anchors.top: tools.bottom; anchors.bottom: parent.bottom; anchors.bottomMargin: 12
        x: 20; width: parent.width - 40
        clip: true
        model: page.shown
        onCountChanged: if (page.follow) Qt.callLater(positionViewAtEnd)
        onMovementStarted: page.follow = false
        delegate: Item {
            width: list.width; height: 21
            Rectangle {
                visible: modelData.level !== "INFO" && modelData.level !== "DEBUG"
                anchors.fill: parent; anchors.leftMargin: -8; anchors.rightMargin: -8
                radius: 4; color: Theme.tint(Theme.accent, 0.08)
            }
            Text { text: Fmt.clockSecs(modelData.t); width: 64; font.family: Theme.mono; font.pixelSize: 12; color: Theme.n600; anchors.verticalCenter: parent.verticalCenter }
            Text { x: 76; width: 60; text: modelData.level.slice(0, 5); font.family: Theme.mono; font.pixelSize: 12; color: modelData.level === "INFO" ? Theme.n600 : Theme.accent300; anchors.verticalCenter: parent.verticalCenter }
            Text {
                x: 142; width: parent.width - 142; elide: Text.ElideRight
                text: modelData.msg; font.family: Theme.mono; font.pixelSize: 12
                color: modelData.level === "INFO" ? Theme.n400 : Theme.n300
                anchors.verticalCenter: parent.verticalCenter
            }
        }
    }
}
