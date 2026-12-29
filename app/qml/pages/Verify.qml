import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Maintenance → Verify (s15): `golem-studio verify --json` as a checklist; the plain report (the one
// to paste back) is one click away.
Item {
    id: page
    readonly property var v: app.verify
    readonly property var checks: v && v.checks ? v.checks : []
    readonly property int fails: checks.filter(function (c) { return c.status === "fail" }).length
    readonly property int warns: checks.filter(function (c) { return c.status === "warn" }).length
    readonly property bool running: !!(app.busy && app.busy.verify)
    property real finishedAt: 0
    property bool report: false
    onVChanged: finishedAt = Date.now()
    Component.onCompleted: if (!app.verify) app.runVerify()

    Timer { interval: 10000; running: page.visible; repeat: true; onTriggered: page.finishedAtChanged() }

    Column {
        x: 24; y: 24; width: parent.width - 54; spacing: 16
        Item {
            width: parent.width; height: hd.implicitHeight
            Column {
                id: hd; spacing: 4
                Text {
                    font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text
                    text: page.running ? "Checking…" : page.v && page.v.error ? "Verify didn't run"
                        : page.fails ? (page.fails === 1 ? "Something needs attention" : page.fails + " things need attention")
                        : "Everything checks out"
                }
                Text {
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
                    text: page.running ? "PyTorch takes a few seconds to load." : page.v && page.v.error ? page.v.error
                        : page.checks.length + " checks · finished " + Fmt.ago(page.finishedAt)
                          + (page.warns ? " · " + (page.warns === 1 ? "one thing" : page.warns + " things") + " worth knowing" : "")
                }
            }
            NButton { anchors.right: parent.right; icon: "arrow-clockwise"; text: "Run again"; enabled: !page.running; onClicked: app.runVerify() }
        }
        Bar { visible: page.running; width: parent.width }
        Column {
            visible: !page.report
            width: parent.width
            Repeater {
                model: page.checks
                CheckRow { width: parent.width; first: index === 0; status: modelData.status; label: modelData.label; detail: modelData.detail }
            }
        }
        Rectangle {
            visible: page.report
            width: parent.width; height: 230; radius: Theme.radiusMd; color: Theme.surface
            Flickable {
                anchors.fill: parent; anchors.margins: 12; clip: true
                contentHeight: reportText.implicitHeight
                TextEdit {
                    id: reportText
                    width: parent.width; readOnly: true; selectByMouse: true; wrapMode: TextEdit.Wrap
                    text: app.verifyText || "…"
                    font.family: Theme.mono; font.pixelSize: 11; color: Theme.n300
                }
            }
        }
        Row {
            spacing: 4
            NButton { kind: "ghost"; icon: "copy"; text: "Copy report"; enabled: !!app.verifyText; onClicked: app.copy(app.verifyText) }
            NButton { kind: "ghost"; text: page.report ? "Show checklist" : "Show technical report"; onClicked: page.report = !page.report }
        }
    }
}
