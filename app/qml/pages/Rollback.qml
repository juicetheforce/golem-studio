import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Maintenance → Rollback (s14): golem-studio keeps one earlier version, with a copy of Invoke's
// database from when it was replaced. The database caveat is said before anything happens.
Item {
    id: page
    readonly property var r: app.releases
    readonly property var cur: r ? r.current : null
    readonly property var prev: r ? r.previous : null
    readonly property var job: app.job || ({})
    readonly property bool rolling: !!(job.kind === "rollback" && (job.active || job.done))
    Component.onCompleted: app.loadReleases()

    function source(rel) { return rel.source === "update" ? "From golem-studio update" : "From the installer" }

    Column {
        x: 24; y: 24; width: parent.width - 54; spacing: 18
        Column {
            spacing: 4
            Text { text: "Go back to the previous version"; font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text }
            Text {
                width: page.width - 54; wrapMode: Text.Wrap
                text: "golem-studio keeps the version before the last update, with a copy of Invoke's database from that moment."
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
            }
        }
        Column {
            width: parent.width
            visible: !!page.cur
            Item {
                width: parent.width; height: 58
                Column {
                    anchors.verticalCenter: parent.verticalCenter; x: 4; spacing: 3
                    Row {
                        spacing: 8
                        Text { text: "Invoke " + (page.cur ? page.cur.version : ""); font.family: Theme.ui; font.pixelSize: 14; color: Theme.text }
                        Tag { text: "current"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Text { text: page.cur ? page.source(page.cur) + " · " + Fmt.dayTime(page.cur.built) + " · Python " + page.cur.python.split(".").slice(0, 2).join(".") : ""; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                }
            }
            FadeRule { width: parent.width }
            Item {
                width: parent.width; height: 58
                Column {
                    anchors.verticalCenter: parent.verticalCenter; x: 4; spacing: 3
                    Text { text: page.prev ? "Invoke " + page.prev.version : "No earlier version yet"; font.family: Theme.ui; font.pixelSize: 14; color: page.prev ? Theme.text : Theme.n400 }
                    Text {
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                        text: page.prev ? page.source(page.prev) + " · " + Fmt.day(page.prev.built) + (page.prev.db_copy_at ? " · database copy from " + Fmt.dayTime(page.prev.db_copy_at) : " · no database copy")
                                        : "One is kept after the first update."
                    }
                }
                NButton {
                    visible: !!page.prev
                    anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                    kind: "primary"; text: "Roll back"
                    enabled: !(app.job && app.job.active)
                    onClicked: confirm.open()
                }
            }
        }
        Card {
            visible: !!page.prev && !page.rolling
            width: parent.width
            Row {
                spacing: 8
                Icon { name: "info"; size: 15; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Text { text: "What rolling back does"; font.family: Theme.ui; font.pixelSize: 13; font.weight: Font.Medium; color: Theme.text }
            }
            Text {
                width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.2
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                text: "Stops Invoke (after the queue), switches to " + (page.prev ? page.prev.version : "") + " and puts back its database"
                    + (page.prev && page.prev.db_copy_at ? " from " + Fmt.dayTime(page.prev.db_copy_at) : "")
                    + ". Images made since then stay in ~/Pictures/golem-studio but drop out of Invoke's gallery and boards. Models and settings aren't touched."
            }
        }
        Column {
            visible: page.rolling
            width: parent.width; spacing: 12
            Bar { width: parent.width; value: page.job.done ? 1 : -1 }
            StepRow { width: parent.width; text: "Stop InvokeAI"; phase: page.job.done || (page.job.step || 0) > 1 ? "done" : "current"; detail: page.job.waitLeft > 0 ? page.job.waitLeft + " image(s) left in the queue" : "" }
            StepRow { width: parent.width; text: "Switch back and restore the database"; phase: page.job.done && page.job.exit === 0 ? "done" : page.job.step === 2 ? "current" : "pending" }
            Text {
                visible: !!page.job.done
                width: parent.width; wrapMode: Text.Wrap
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                text: page.job.exit === 0 ? "Rolled back. Start InvokeAI from the Overview when you want it." : (page.job.message || "The rollback didn't finish.")
            }
            NButton { visible: !!page.job.done; text: "Done"; onClicked: app.dismissJob() }
        }
    }

    ModalDialog {
        id: confirm
        parent: win.contentItem
        title: "Roll back to Invoke " + (page.prev ? page.prev.version : "") + "?"; icon: "clock-counter-clockwise"; dialogWidth: 470
        Text {
            width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.2
            font.family: Theme.ui; font.pixelSize: 14; color: Theme.n300
            text: "Invoke's gallery, boards and model list go back to how they were"
                + (page.prev && page.prev.db_copy_at ? " on " + Fmt.dayTime(page.prev.db_copy_at) : "")
                + ". Image files made since then stay in ~/Pictures/golem-studio, but the gallery won't list them."
        }
        Item {
            width: parent.width; height: 34
            Row {
                anchors.right: parent.right; spacing: 8
                NButton { text: "Cancel"; onClicked: confirm.close() }
                NButton { kind: "primary"; text: "Roll back"; onClicked: { confirm.close(); app.rollback() } }
            }
        }
    }
}
