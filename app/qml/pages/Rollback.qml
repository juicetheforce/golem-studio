import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Maintenance → Rollback (s14): back to the version before the last update. If InvokeAI changed too, its
// database from then is put back, and what that means is said before anything happens.
Item {
    id: page
    readonly property var r: app.releases
    readonly property var cur: r ? r.current : null
    readonly property var prev: r ? r.previous : null
    readonly property var job: app.job || ({})
    readonly property bool rolling: !!(job.kind === "rollback" && (job.active || job.done))
    Component.onCompleted: app.loadReleases()

    readonly property bool db: !!(r && r.restores_db)
    // Named by what changes: Golem Studio (with its InvokeAI), or InvokeAI alone.
    readonly property bool whole: !!(r && r.previous_studio !== r.studio)
    readonly property string back: !prev ? "" : whole ? "Golem Studio " + r.previous_studio : "InvokeAI " + prev.version
    readonly property string since: prev && prev.db_copy_at ? Fmt.dayTime(prev.db_copy_at) : "the day of the update"
    readonly property string caution: db ? "The gallery, projects and model list go back to how they were on " + since + ". Pictures made after that stay in ~/Pictures/golem-studio, but Golem Studio won't list them." : "Your pictures, projects, models and settings stay as they are."

    Column {
        x: 24; y: 24; width: parent.width - 54; spacing: 18
        Column {
            spacing: 4
            Text { text: "Go back to the previous version"; font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text }
            Text {
                width: page.width - 54; wrapMode: Text.Wrap
                text: "The version before the last update is kept."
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
                        Text { text: "Golem Studio " + (page.r ? page.r.studio : ""); font.family: Theme.ui; font.pixelSize: 14; color: Theme.text }
                        Tag { text: "current"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Text { text: page.cur ? "InvokeAI " + page.cur.version + " · Python " + page.cur.python.split(".").slice(0, 2).join(".") : ""; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                }
            }
            FadeRule { width: parent.width }
            Item {
                width: parent.width; height: 58
                Column {
                    anchors.verticalCenter: parent.verticalCenter; x: 4; spacing: 3
                    Text { text: page.prev ? page.back : "No earlier version yet"; font.family: Theme.ui; font.pixelSize: 14; color: page.prev ? Theme.text : Theme.n400 }
                    Text {
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                        text: page.prev ? (page.whole ? "InvokeAI " + page.prev.version : "Golem Studio stays at " + page.r.studio)
                                        : "The next update keeps this one."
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
                text: page.caution
            }
        }
        Column {
            visible: page.rolling
            width: parent.width; spacing: 12
            Bar { width: parent.width; value: page.job.done ? 1 : -1 }
            StepRow { width: parent.width; text: "Stop InvokeAI"; phase: page.job.done || (page.job.step || 0) >= (page.job.of || 9) ? "done" : "current"; detail: page.job.waitLeft > 0 ? page.job.waitLeft + " picture(s) left" : "" }
            StepRow { width: parent.width; text: "Switch back"; phase: page.job.done && page.job.exit === 0 ? "done" : page.job.step > 0 && page.job.step === page.job.of ? "current" : "pending" }
            Text {
                visible: !!page.job.done
                width: parent.width; wrapMode: Text.Wrap
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                text: page.job.exit === 0 ? "Rolled back." : (page.job.message || "The rollback didn't finish.")
            }
            NButton { visible: !!page.job.done; text: "Done"; onClicked: app.dismissJob() }
        }
    }

    ModalDialog {
        id: confirm
        parent: win.contentItem
        title: "Roll back to " + page.back + "?"; icon: "clock-counter-clockwise"; dialogWidth: 470
        Text {
            width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.2
            font.family: Theme.ui; font.pixelSize: 14; color: Theme.n300
            text: page.caution + " InvokeAI stops once running pictures are done, and starts again after."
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
