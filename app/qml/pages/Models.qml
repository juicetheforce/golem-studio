import QtQuick
import QtQuick.Shapes
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Maintenance → Models (2a, s16): the last `models sync`, what Invoke has by kind, Sync now, and
// Add models, which opens the import dialog (2b); files dropped anywhere on the page open it too.
// It never removes anything: a registered model whose file is gone is reported, and removing it
// is left to Invoke.
Item {
    id: page
    readonly property var m: app.modelsLast
    readonly property var job: app.job || ({})
    readonly property bool syncing: !!((job.kind === "models" || job.kind === "import") && job.active)
    readonly property bool on: (app.status || {}).state === "on"
    readonly property int reg: m && m.registered ? m.registered.length : 0
    readonly property int failed: m && m.failed ? m.failed.length : 0
    readonly property int missing: m && m.missing ? m.missing.length : 0
    readonly property var byType: m && m.by_type ? m.by_type : null
    Component.onCompleted: app.loadModelsLast()

    function folder(path) { var p = (path || "").split("/"); return p.length > 1 ? p[p.length - 2] + "/" : "" }
    function file(path) { var p = (path || "").split("/"); return p[p.length - 1] }
    function count(types) { var n = 0; for (var t in page.byType) if (types.indexOf(t) >= 0) n += page.byType[t]; return n }

    DropArea {
        id: drop
        anchors.fill: parent
        onEntered: (d) => { d.accepted = d.hasUrls }
        onDropped: (d) => {
            var paths = d.urls.map(function (u) { return Fmt.localPath(u) })
            if (paths.length) importDialog.openFiles(paths)
        }
    }

    Column {
        id: body
        x: 24; y: 24; width: parent.width - 54; spacing: 18
        Item {
            width: parent.width; height: hd.implicitHeight
            Column {
                id: hd; spacing: 4
                width: parent.width - actions.width - 16
                Text {
                    font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text
                    text: page.syncing ? (page.job.kind === "import" ? "Adding models…" : "Syncing models…") : !page.m ? "No sync yet"
                        : page.failed ? page.failed + (page.failed === 1 ? " model couldn't" : " models couldn't") + " be registered"
                        : page.reg ? page.reg + (page.reg === 1 ? " new model registered" : " new models registered") : "Models are in sync"
                }
                Text {
                    width: parent.width; elide: Text.ElideRight
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
                    text: page.m ? "Last sync " + Fmt.dayTime(page.m.at) + " · files in ~/golem-studio-models are registered in place"
                                 : "A sync runs after every start. Files in ~/golem-studio-models are registered in place."
                }
            }
            Row {
                id: actions
                anchors.right: parent.right
                spacing: 8
                NButton {
                    icon: "arrows-clockwise"; text: "Sync now"
                    enabled: page.on && !(app.job && app.job.active)
                    onClicked: app.syncModels()
                }
                NButton {
                    kind: "primary"; icon: "plus"; text: "Add models"
                    onClicked: importDialog.openDownloads()
                }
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
                // What Invoke has, by kind (2a); an older sync summary without it shows the sync's own counts.
                model: page.byType
                    ? [[page.m.total, "models in Invoke", false], [page.count(["main"]), "checkpoints", false],
                       [page.count(["lora"]), "LoRAs", false], [page.m.total - page.count(["main", "lora"]), "VAE / other", false]]
                    : [[page.reg, "registered now", true], [page.m ? page.m.already_known : 0, "already known", false],
                       [page.missing, "file missing", false], [page.failed, "failed", false]]
                Card {
                    width: (page.width - 54 - 36) / 4; padV: 12; padH: 14; spacing: 2
                    Text { text: String(modelData[0]); font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: modelData[2] && modelData[0] ? Theme.accent : Theme.text }
                    Text { text: modelData[1]; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                }
            }
        }
        Kicker { visible: changes.count > 0; text: "Last sync"; dim: true }
        Column {
            id: changesCol
            width: parent.width
            // As many rows as fit above the drop zone; the rest are counted.
            readonly property int fits: Math.max(1, Math.floor((zone.y - body.y - y - 30) / 34))
            readonly property var rows: {
                    if (!page.m) return []
                    var rows = []
                    page.m.registered.forEach(function (r) { rows.push({icon: "plus-circle", accent: true, name: page.file(r.path), vpred: r.vpred, dir: page.folder(r.path), note: ""}) })
                    page.m.duplicates.forEach(function (r) { rows.push({icon: "copy", name: page.file(r.path), dir: page.folder(r.path), note: "already registered from another path"}) })
                    page.m.failed.forEach(function (r) { rows.push({icon: "warning-circle", name: page.file(r.path), dir: page.folder(r.path), note: r.error || "failed"}) })
                    page.m.missing.forEach(function (r) { rows.push({icon: "question", dim: true, name: r.name, dir: page.folder(r.path), note: "registered, but its file is gone. Remove it in Invoke's Model Manager if you don't need it."}) })
                    return rows
            }
            Repeater {
                id: changes
                model: changesCol.rows.length > changesCol.fits ? changesCol.rows.slice(0, changesCol.fits - 1) : changesCol.rows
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
            Text {
                visible: changesCol.rows.length > changesCol.fits
                x: 30; height: 30; verticalAlignment: Text.AlignVCenter
                font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                text: "and " + (changesCol.rows.length - changes.count) + " more"
            }
        }
    }

    // The drop zone (2a): a dashed outline at the bottom, lit while files are dragged over the page.
    Item {
        id: zone
        x: 24; width: parent.width - 54; height: 64
        anchors.bottom: parent.bottom; anchors.bottomMargin: 20
        Shape {
            anchors.fill: parent
            ShapePath {
                strokeColor: drop.containsDrag ? Theme.accent : Theme.n700
                strokeWidth: 1; strokeStyle: ShapePath.DashLine; dashPattern: [4, 4]
                fillColor: drop.containsDrag ? Theme.tint(Theme.accent, 0.08) : "transparent"
                startX: Theme.radiusMd; startY: 0.5
                PathLine { x: zone.width - Theme.radiusMd; y: 0.5 }
                PathArc { x: zone.width - 0.5; y: Theme.radiusMd; radiusX: Theme.radiusMd - 0.5; radiusY: Theme.radiusMd - 0.5 }
                PathLine { x: zone.width - 0.5; y: zone.height - Theme.radiusMd }
                PathArc { x: zone.width - Theme.radiusMd; y: zone.height - 0.5; radiusX: Theme.radiusMd - 0.5; radiusY: Theme.radiusMd - 0.5 }
                PathLine { x: Theme.radiusMd; y: zone.height - 0.5 }
                PathArc { x: 0.5; y: zone.height - Theme.radiusMd; radiusX: Theme.radiusMd - 0.5; radiusY: Theme.radiusMd - 0.5 }
                PathLine { x: 0.5; y: Theme.radiusMd }
                PathArc { x: Theme.radiusMd; y: 0.5; radiusX: Theme.radiusMd - 0.5; radiusY: Theme.radiusMd - 0.5 }
            }
        }
        Icon { x: 20; anchors.verticalCenter: parent.verticalCenter; name: "download-simple"; size: 20; color: drop.containsDrag ? Theme.accent : Theme.n400 }
        Text {
            x: 54; anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 54 - exts.width - 36; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400; textFormat: Text.StyledText
            text: drop.containsDrag ? "Drop to add them" : "Drop model files here, or use <font color='" + Theme.text + "'>Add models</font> to pick them from Downloads"
        }
        Text {
            id: exts
            anchors.right: parent.right; anchors.rightMargin: 20; anchors.verticalCenter: parent.verticalCenter
            text: ".safetensors · .gguf"; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
        }
    }
}
