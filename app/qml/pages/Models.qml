import QtQuick
import LocalIg
import "../LocalIg/Fmt.js" as Fmt

// Maintenance → Models (s16): the last `models sync`, and Sync now. It never removes anything:
// a registered model whose file is gone is reported, and removing it is left to Invoke.
Item {
    id: page
    readonly property var m: app.modelsLast
    readonly property var job: app.job || ({})
    readonly property bool syncing: !!(job.kind === "models" && job.active)
    readonly property bool on: (app.status || {}).state === "on"
    readonly property int reg: m && m.registered ? m.registered.length : 0
    readonly property int failed: m && m.failed ? m.failed.length : 0
    readonly property int missing: m && m.missing ? m.missing.length : 0
    Component.onCompleted: app.loadModelsLast()

    function folder(path) { var p = (path || "").split("/"); return p.length > 1 ? p[p.length - 2] + "/" : "" }
    function file(path) { var p = (path || "").split("/"); return p[p.length - 1] }

    Column {
        x: 24; y: 24; width: parent.width - 54; spacing: 18
        Item {
            width: parent.width; height: hd.implicitHeight
            Column {
                id: hd; spacing: 4
                Text {
                    font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text
                    text: page.syncing ? "Syncing models…" : !page.m ? "No sync yet"
                        : page.failed ? page.failed + (page.failed === 1 ? " model couldn't" : " models couldn't") + " be registered"
                        : page.reg ? page.reg + (page.reg === 1 ? " new model registered" : " new models registered") : "Models are in sync"
                }
                Text {
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
                    text: page.m ? "Last sync " + Fmt.dayTime(page.m.at) + " · ~/local-ig-models, registered in place · " + page.m.total + " in InvokeAI"
                                 : "A sync runs after every start. Files in ~/local-ig-models are registered in place."
                }
            }
            NButton {
                anchors.right: parent.right
                kind: "primary"; icon: "arrows-clockwise"; text: "Sync now"
                enabled: page.on && !(app.job && app.job.active)
                onClicked: app.syncModels()
            }
        }
        Text {
            visible: !page.on && !page.syncing
            font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
            text: "Sync needs InvokeAI running; starting it runs one anyway."
        }
        Bar { visible: page.syncing; width: parent.width }
        Row {
            visible: !!page.m
            spacing: 12
            Repeater {
                model: [[page.reg, "registered now", true], [page.m ? page.m.already_known : 0, "already known", false],
                        [page.missing, "file missing", false], [page.failed, "failed", false]]
                Card {
                    width: (page.width - 54 - 36) / 4; padV: 12; padH: 14; spacing: 2
                    Text { text: String(modelData[0]); font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: modelData[2] && modelData[0] ? Theme.accent : Theme.text }
                    Text { text: modelData[1]; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                }
            }
        }
        Column {
            width: parent.width
            Repeater {
                model: {
                    if (!page.m) return []
                    var rows = []
                    page.m.registered.forEach(function (r) { rows.push({icon: "plus-circle", accent: true, name: page.file(r.path), vpred: r.vpred, dir: page.folder(r.path), note: ""}) })
                    page.m.duplicates.forEach(function (r) { rows.push({icon: "copy", name: page.file(r.path), dir: page.folder(r.path), note: "already registered from another path"}) })
                    page.m.failed.forEach(function (r) { rows.push({icon: "warning-circle", name: page.file(r.path), dir: page.folder(r.path), note: r.error || "failed"}) })
                    page.m.missing.forEach(function (r) { rows.push({icon: "question", dim: true, name: r.name, dir: page.folder(r.path), note: "registered, but its file is gone. Remove it in Invoke's Model Manager if you don't need it."}) })
                    return rows
                }
                Item {
                    width: parent.width; height: 34
                    FadeRule { visible: index > 0; width: parent.width }
                    Icon { x: 4; anchors.verticalCenter: parent.verticalCenter; name: modelData.icon; size: 16; color: modelData.accent ? Theme.accent : Theme.n500 }
                    Row {
                        x: 30; anchors.verticalCenter: parent.verticalCenter; spacing: 8
                        width: parent.width - 30 - dirText.width - 12
                        Text { text: modelData.name; font.family: Theme.ui; font.pixelSize: 13; color: modelData.dim ? Theme.n500 : Theme.text; elide: Text.ElideMiddle; width: Math.min(implicitWidth, parent.width * 0.6) }
                        Tag { visible: !!modelData.vpred; accent: false; text: "v-pred"; anchors.verticalCenter: parent.verticalCenter }
                        Text { visible: modelData.note !== ""; text: "— " + modelData.note; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500; elide: Text.ElideRight; width: parent.width * 0.4 }
                    }
                    Text { id: dirText; anchors.right: parent.right; anchors.rightMargin: 4; anchors.verticalCenter: parent.verticalCenter; text: modelData.dir; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                }
            }
        }
    }
}
