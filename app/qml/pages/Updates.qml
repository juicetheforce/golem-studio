import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Maintenance → Updates: the preview from `golem-studio update --check --json` (s11), with the driver
// check first; Update disabled with the reason when the driver is too old (s12); the real steps
// while it applies (s13). Release-note bullets only when GitHub's release had usable notes.
Item {
    id: page
    readonly property var p: app.preview
    // For bindings that run before a preview has arrived.
    readonly property var pp: p && p.update === true ? p : ({current: "", latest: "", published: "", url: "", python: {}, driver: {}, packages: {key: [], other: []}, notes: null})
    readonly property var job: app.job || ({})
    readonly property bool applying: !!(job.kind === "update" && (job.active || job.done))
    readonly property bool loading: !!(app.busy && app.busy.preview)
    property bool showAll: false
    property bool details: false

    Component.onCompleted: if (!app.preview && !applying) app.loadPreview()

    // --- s13: applying ---
    Column {
        visible: page.applying
        x: 24; y: 24; width: parent.width - 54; spacing: 22
        Column {
            spacing: 4
            Text {
                text: page.job.done ? (page.job.exit === 0 ? "Updated" : page.job.exit === 3 ? "Not switched" : "The update didn't finish")
                                    : "Updating to " + ((app.preview && app.preview.latest) || "the new version")
                font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text
            }
            Text {
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
                width: page.width - 54; wrapMode: Text.Wrap
                text: page.job.done
                      ? (page.job.exit === 0 ? "InvokeAI is on the new version. Rollback switches back."
                         : page.job.exit === 3 ? "The stop was withdrawn, so InvokeAI kept running on the old version. The new one is built; update again to switch."
                         : (page.job.message || "It stopped with exit " + page.job.exit) + " Nothing was switched unless the log says so.")
                      : "Step " + Math.max(1, page.job.step || 1) + " of 5" + ((page.job.step || 1) < 4 ? " · InvokeAI keeps running until step 4" : "")
            }
        }
        Bar { width: parent.width; value: page.job.done ? 1 : Math.max(0.04, ((page.job.step || 1) - 0.5) / 5) }
        Column {
            width: parent.width; spacing: 12
            Repeater {
                model: [
                    "Get the new version's package list from Invoke",
                    "Build it beside the current version",
                    "Test it on a spare port",
                    "Wait for the queue, stop InvokeAI, back up its database",
                    "Switch and start InvokeAI again"
                ]
                StepRow {
                    width: parent.width
                    text: modelData
                    phase: page.job.done && page.job.exit === 0 ? "done"
                         : index + 1 < (page.job.step || 1) ? "done"
                         : index + 1 === (page.job.step || 1) && !page.job.done ? "current" : "pending"
                    detail: index + 1 === (page.job.step || 1) && !page.job.done ? (page.job.waitLeft > 0 ? page.job.waitLeft + " image(s) left in the queue" : page.job.line || "") : ""
                }
            }
        }
        Rectangle {
            visible: page.details
            width: parent.width; height: 150; radius: Theme.radiusMd; color: Theme.surface
            clip: true
            ListView {
                id: detailList
                anchors.fill: parent; anchors.margins: 10
                model: page.job.lines || []
                onCountChanged: positionViewAtEnd()
                delegate: Text { width: detailList.width; text: modelData; elide: Text.ElideRight; font.family: Theme.mono; font.pixelSize: 11; color: Theme.n400 }
            }
        }
        Item {
            width: parent.width; height: 32
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: page.job.done ? "" : "You can close this window: the update carries on, and a notification says when it's done."
                font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
            }
            Row {
                anchors.right: parent.right; spacing: 6
                NButton { kind: "ghost"; text: page.details ? "Hide details" : "Show details"; onClicked: page.details = !page.details }
                NButton { visible: !!page.job.done; text: "Done"; onClicked: app.dismissJob() }
            }
        }
    }

    // --- checking / error / up to date ---
    Column {
        visible: !page.applying && (page.loading || !page.p || page.p.error || page.p.update === false)
        x: 24; y: 24; width: parent.width - 54; spacing: 14
        Text {
            font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text
            text: page.loading ? "Checking for a new InvokeAI…"
                : page.p && page.p.error ? "Couldn't check for updates"
                : page.p ? "InvokeAI " + page.p.current + " is the newest release" : ""
        }
        Text {
            width: parent.width; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
            text: page.loading ? "Asking GitHub, then fetching the new version's package list to compare."
                : page.p && page.p.error ? page.p.error : "Nothing to do. golem-studio checks again each time the app starts."
        }
        Bar { visible: page.loading; width: parent.width }
        NButton { visible: !page.loading; icon: "arrow-clockwise"; text: "Check again"; onClicked: app.loadPreview() }
    }

    // --- s11 / s12: the preview ---
    Flickable {
        visible: !page.applying && !page.loading && !!page.pp && !page.pp.error && page.pp.update === true
        anchors.fill: parent
        contentHeight: prev.implicitHeight + 90
        clip: true
        Column {
            id: prev
            x: 24; y: 24; width: page.width - 54; spacing: 18
            readonly property var d: (page.pp && page.pp.driver) || ({})
            readonly property var pk: (page.pp && page.pp.packages) || ({key: [], other: []})
            readonly property var notes: page.pp.notes ? page.pp.notes.sections : []
            readonly property var bullets: {
                var out = []
                for (var i = 0; i < notes.length; i++) {
                    var s = notes[i]
                    if (s.kind === "prs") continue
                    for (var j = 0; j < s.items.length; j++) out.push({kind: s.kind, text: s.items[j]})
                }
                return out
            }

            Item {
                width: parent.width; height: hd.implicitHeight
                Column {
                    id: hd; spacing: 4
                    Kicker { text: "Update available" }
                    Text { text: "Invoke " + page.pp.current + " → " + page.pp.latest; font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text }
                    Row {
                        spacing: 0
                        Text { text: "Released " + Fmt.day(page.pp.published) + " · "; font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500 }
                        Link { text: "release page"; font.pixelSize: 13; onClicked: Qt.openUrlExternally(page.pp.url) }
                    }
                }
                NButton { anchors.right: parent.right; kind: "ghost"; icon: "arrow-clockwise"; text: "Check again"; onClicked: app.loadPreview() }
            }

            // The driver check comes first: Nobara's driver lags, and a too-old one blocks the update.
            Card {
                visible: prev.d.ok === false
                width: parent.width
                Row {
                    spacing: 8
                    Icon { name: "warning-circle"; size: 18; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                    Text { text: prev.d.needs ? "The NVIDIA driver is too old for this update" : "golem-studio can't tell which driver this update needs"; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: Theme.text }
                }
                Text {
                    width: parent.width; wrapMode: Text.Wrap
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                    text: prev.d.text + " Nobara ships newer drivers on its own schedule; once it has, check again. Nothing has been changed."
                }
            }
            Grid {
                columns: 3; columnSpacing: 10; rowSpacing: 8
                visible: !!prev.d.ok
                Icon { name: "check-circle"; size: 17; color: Theme.accent }
                Text { text: "NVIDIA driver " + (prev.d.installed || "?") + " is new enough"; font.family: Theme.ui; font.pixelSize: 13; color: Theme.text; width: prev.width * 0.55 }
                Text { text: prev.d.cuda ? "PyTorch " + prev.d.cuda + " needs ≥ " + prev.d.needs : ""; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                Icon { name: "check-circle"; size: 17; color: Theme.accent }
                Text {
                    readonly property string o: (page.pp.python.old || "").split(".").slice(0, 2).join(".")
                    readonly property string n: (page.pp.python.new || "").split(".").slice(0, 2).join(".")
                    text: o === n ? "Python " + n + ", same as now" : "Python " + o + " → " + n + " (installed beside the current one)"
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.text; width: prev.width * 0.55
                }
                Item { width: 1; height: 1 }
            }

            Card {
                width: parent.width; spacing: 10
                Kicker { visible: prev.bullets.length > 0; dim: true; text: "From Invoke's release notes" }
                Repeater {
                    model: prev.bullets.slice(0, page.showAll ? 40 : 3)
                    Row {
                        spacing: 10
                        Icon { name: modelData.kind === "feature" ? "plus-circle" : modelData.kind === "security" ? "shield-check" : "wrench"; size: 15; color: modelData.kind === "fix" || modelData.kind === "other" ? Theme.n500 : Theme.accent }
                        Text { width: prev.width - 70; text: modelData.text; wrapMode: Text.Wrap; font.family: Theme.ui; font.pixelSize: 13; color: Theme.n300 }
                    }
                }
                Text {
                    visible: prev.bullets.length > 3 && !page.showAll
                    text: (prev.bullets.length - 3) + " more in the release notes"
                    font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                }
                FadeRule { visible: prev.bullets.length > 0; width: parent.width }
                Item {
                    width: parent.width; height: pkgText.implicitHeight
                    Icon { id: pkgIcon; name: "package"; size: 14; color: Theme.n500 }
                    Text {
                        id: pkgText
                        x: 22; width: parent.width - 22 - showAllLink.width - 10; wrapMode: Text.Wrap
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                        textFormat: Text.StyledText
                        text: {
                            var parts = prev.pk.key.map(function (c) { return "<font face='" + Theme.mono + "' color='" + Theme.n300 + "'>" + c.name + " " + (c.old || "new") + " → " + (c.new || "removed") + "</font>" })
                            for (var k in (prev.pk.unchanged_key || {})) if (k === "torch") parts.push("torch " + prev.pk.unchanged_key[k] + " unchanged")
                            var n = prev.pk.other.length
                            if (n) parts.push(n + " other package" + (n === 1 ? "" : "s") + " change")
                            return parts.join(" · ") || "No package changes"
                        }
                    }
                    Link { id: showAllLink; anchors.right: parent.right; text: page.showAll ? "Show less" : "Show all"; visible: prev.pk.other.length > 0 || prev.bullets.length > 3; onClicked: page.showAll = !page.showAll }
                }
                Repeater {
                    model: page.showAll ? prev.pk.other : []
                    Text { x: 22; text: modelData.name + "  " + (modelData.old || "(new)") + " → " + (modelData.new || "(removed)"); font.family: Theme.mono; font.pixelSize: 11; color: Theme.n400 }
                }
            }
        }
    }
    Row {
        visible: !page.applying && !page.loading && !!page.pp && !page.pp.error && page.pp.update === true
        x: 24; anchors.bottom: parent.bottom; anchors.bottomMargin: 20
        spacing: 12
        NButton {
            kind: "primary"; icon: "arrow-circle-up"; text: "Update now"
            enabled: !!(page.pp && page.pp.driver && page.pp.driver.ok) && !(app.job && app.job.active)
            onClicked: app.applyUpdate()
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            width: page.width - 220; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500; lineHeight: 1.15
            text: page.pp && page.pp.driver && !page.pp.driver.ok
                  ? "Not possible until the driver is new enough"
                  : "Built and tested beside " + (page.p ? page.pp.current : "") + " first. InvokeAI then stops for about a minute to switch, after the queue is done. Rollback switches back."
        }
    }
}
