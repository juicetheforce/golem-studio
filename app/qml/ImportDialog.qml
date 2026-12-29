import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Dialogs
import QtCore
import GolemStudio
import "GolemStudio/Fmt.js" as Fmt

// Add models (2b): the model files in ~/Downloads, or chosen or dropped, each with what
// `golem-studio models scan` makes of it and the folder it suggests, which can be changed. Import runs
// `golem-studio models import` as a job: the dialog then shows its progress and results, and closing
// it doesn't stop it. Move or Copy replaces the mockup's "delete the originals" checkbox.
ModalDialog {
    id: dlg
    objectName: "importDialog"
    dialogWidth: Math.min(parent ? parent.width - 64 : 700, 700)

    property bool fromDownloads: true
    property var choices: ({})          // path → {folder, on}: the owner's changes to the suggestions
    property bool copyMode: false
    property bool started: false        // Import was pressed: show the job
    property var importing: []          // the file names the job was started with

    readonly property string home: Fmt.localPath(StandardPaths.writableLocation(StandardPaths.HomeLocation))
    readonly property var scan: app.importScan
    readonly property bool loading: !!(app.busy && app.busy.importScan)
    readonly property var files: scan && scan.files ? scan.files : []
    readonly property var skipped: scan && scan.skipped ? scan.skipped : []
    readonly property var folders: scan && scan.folders ? scan.folders : []
    readonly property var chosen: files.filter(function (f) { return isOn(f) })
    readonly property bool blocked: chosen.some(function (f) { return folderOf(f) === "" })
    readonly property real totalBytes: chosen.reduce(function (a, f) { return a + bytesOf(f) }, 0)
    readonly property real copyBytes: chosen.reduce(function (a, f) { return a + (copyMode || !f.same_drive ? bytesOf(f) : 0) }, 0)
    readonly property real freeBytes: scan && scan.free_mb !== undefined && scan.free_mb !== null ? scan.free_mb * 1048576 : -1
    readonly property bool invokeOn: (app.status || {}).state === "on"
    readonly property var job: app.job || ({})
    readonly property bool mine: job.kind === "import"
    readonly property bool otherJob: !!(job.active && !mine)

    // Main folders first, as Civitai's Type field names them; the rest of ~/golem-studio-models after.
    readonly property var mainFolders: ["checkpoints", "loras", "vae", "embeddings", "upscale_models"]
    readonly property var names: ({checkpoints: "Checkpoints", loras: "LoRAs", vae: "VAEs", embeddings: "Embeddings",
                                   upscale_models: "Upscalers", controlnet: "ControlNet", text_encoders: "Text encoders",
                                   diffusion_models: "Diffusion models", clip_vision: "CLIP Vision"})
    function folderName(d) { return d === "" ? "Choose a folder…" : (names[d] || d + "/") }

    function folderOf(f) { var c = choices[f.path]; return c && c.folder !== undefined ? c.folder : (f.inspect.folder || "") }
    function isOn(f) { if (f.duplicate) return false; var c = choices[f.path]; return c && c.on !== undefined ? c.on : true }
    function bytesOf(f) { return f.size + (f.companions || []).reduce(function (a, c) { return a + c.size }, 0) }
    function setChoice(path, key, value) {
        var all = Object.assign({}, choices)
        all[path] = Object.assign({}, all[path] || {})
        all[path][key] = value
        choices = all
    }
    function reset() { choices = ({}); copyMode = false; started = false; importing = [] }

    function openDownloads() { fromDownloads = true; reset(); app.scanForImport(); open() }
    function openFiles(paths) { fromDownloads = false; reset(); app.scanFiles(paths, false); open() }
    function startImport() {
        if (!chosen.length || blocked) return
        importing = chosen.map(function (f) { return f.name })
        started = true
        app.importModels(chosen.map(function (f) { return {path: f.path, folder: folderOf(f)} }), copyMode)
    }

    onDismissed: started = false

    FileDialog {
        id: picker
        title: "Choose model files"
        fileMode: FileDialog.OpenFiles
        currentFolder: StandardPaths.writableLocation(StandardPaths.DownloadLocation)
        nameFilters: ["Model files (*.safetensors *.sft *.gguf)", "All files (*)"]
        onAccepted: {
            var paths = selectedFiles.map(function (u) { return Fmt.localPath(u) })
            if (dlg.visible && !dlg.started) { app.scanFiles(paths, true); dlg.fromDownloads = false }
            else dlg.openFiles(paths)
        }
    }

    // --- choosing --------------------------------------------------------------------------------
    Item {
        visible: !dlg.started
        width: parent.width; height: head.implicitHeight
        Text {
            id: head
            text: dlg.loading && !dlg.files.length ? "Looking for models…"
                : dlg.files.length ? "Add " + dlg.chosen.length + " model" + (dlg.chosen.length === 1 ? "" : "s")
                : "No models to add"
            font.family: Theme.ui; font.pixelSize: 20; font.weight: Font.Medium; color: Theme.text
        }
        Row {
            anchors.right: parent.right; anchors.verticalCenter: head.verticalCenter
            spacing: 16
            Text {
                visible: dlg.fromDownloads
                text: "from " + Fmt.tilde((dlg.scan || {}).dir || "~/Downloads", dlg.home)
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n500
                anchors.verticalCenter: parent.verticalCenter
            }
            Row {
                spacing: 6
                anchors.verticalCenter: parent.verticalCenter
                Icon { name: "folder-open"; size: 15; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Link { text: "Choose more"; font.pixelSize: 13; font.weight: Font.Medium; onClicked: picker.open() }
            }
        }
    }
    Text {
        visible: !dlg.started
        width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.2
        font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
        text: dlg.files.length
            ? "Each file goes into its folder under " + Fmt.tilde((dlg.scan || {}).models_dir || "~/golem-studio-models", dlg.home)
              + ", and Invoke registers it there. Check the folder for each one: it was worked out from the file."
            : dlg.loading ? "" : "Nothing in " + (dlg.fromDownloads ? "Downloads" : "those files") + " can be added. Choose files with Choose more, or drop them on the Models page."
    }
    Bar { visible: !dlg.started && dlg.loading; width: parent.width }
    Text {
        visible: !dlg.started && !!(dlg.scan && dlg.scan.error)
        width: parent.width; wrapMode: Text.Wrap
        font.family: Theme.ui; font.pixelSize: 13; color: Theme.accent
        text: (dlg.scan || {}).error || ""
    }

    Flickable {
        visible: !dlg.started && (dlg.files.length > 0 || dlg.skipped.length > 0)
        width: parent.width
        height: Math.min(contentHeight, Math.max(116, dlg.height - 380))   // the dialog fits the window
        contentHeight: list.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: ScrollBar { policy: parent.contentHeight > parent.height ? ScrollBar.AlwaysOn : ScrollBar.AlwaysOff }
        Column {
            id: list
            width: parent.width - 12
            Repeater {
                model: dlg.files
                FileRow { file: modelData; first: index === 0 }
            }
            Item { visible: dlg.skipped.length > 0; width: 1; height: 10 }
            Repeater {
                model: dlg.skipped
                Item {
                    width: list.width; height: 24
                    Icon { x: 30; name: "minus"; size: 14; color: Theme.n600; anchors.verticalCenter: parent.verticalCenter }
                    Text {
                        x: 58; width: parent.width - 58; anchors.verticalCenter: parent.verticalCenter
                        elide: Text.ElideRight
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                        text: modelData.name + "  ·  not offered: " + modelData.reason
                    }
                }
            }
        }
    }

    // Move · Copy
    Row {
        visible: !dlg.started && dlg.files.length > 0
        spacing: 12
        Rectangle {
            width: segs.implicitWidth + 2; height: segs.implicitHeight + 2
            radius: Theme.radiusMd; color: "transparent"; border.width: 1; border.color: Theme.divider
            Row {
                id: segs
                x: 1; y: 1
                Repeater {
                    model: [[false, "Move"], [true, "Copy"]]
                    Rectangle {
                        readonly property bool sel: dlg.copyMode === modelData[0]
                        width: segText.implicitWidth + 28; height: 28
                        radius: Theme.radiusMd - 1
                        color: sel ? Theme.tint(Theme.accent, 0.16) : segArea.containsMouse ? Theme.tint(Theme.text, 0.06) : "transparent"
                        Text {
                            id: segText
                            anchors.centerIn: parent
                            text: modelData[1]
                            font.family: Theme.ui; font.pixelSize: 13; font.weight: Font.Medium
                            color: parent.sel ? Theme.accent : Theme.n400
                        }
                        MouseArea { id: segArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: dlg.copyMode = modelData[0] }
                    }
                }
            }
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
            text: dlg.copyMode ? "Copies them and leaves the originals where they are"
                               : "Moves them, with their preview images; nothing is left behind in Downloads"
        }
    }
    FadeRule { visible: !dlg.started && dlg.files.length > 0; width: parent.width }
    Row {
        visible: !dlg.started && dlg.files.length > 0
        spacing: 10
        Icon { name: "hard-drives"; size: 15; color: Theme.n500; anchors.verticalCenter: parent.verticalCenter }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            font.family: Theme.ui; font.pixelSize: 13
            color: dlg.freeBytes >= 0 && dlg.copyBytes > dlg.freeBytes ? Theme.accent : Theme.n500
            text: {
                if (!dlg.chosen.length) return "Nothing ticked"
                var parts = []
                if (dlg.copyBytes > 0) {
                    parts.push(Fmt.size(dlg.copyBytes) + " to copy")
                    if (dlg.freeBytes >= 0) parts.push(Fmt.size(dlg.freeBytes) + " free" + (dlg.copyBytes > dlg.freeBytes ? ": not enough" : ""))
                } else {
                    parts.push(Fmt.size(dlg.totalBytes) + " · moves within the drive, instantly")
                }
                parts.push(dlg.invokeOn ? "registers with Invoke when done" : "Invoke is off: its next start registers them")
                return parts.join(" · ")
            }
        }
    }
    Item {
        visible: !dlg.started
        width: parent.width; height: importBtn.implicitHeight + 6
        Text {
            visible: dlg.blocked || dlg.otherJob
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - btns.width - 16; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
            text: dlg.otherJob ? "Waiting for " + dlg.job.title.toLowerCase() + " to finish"
                : "Choose a folder for each ticked file, or untick it"
        }
        Row {
            id: btns
            anchors.right: parent.right; anchors.bottom: parent.bottom
            spacing: 8
            NButton { text: dlg.files.length ? "Cancel" : "Close"; onClicked: { dlg.close(); dlg.dismissed() } }
            NButton {
                id: importBtn
                visible: dlg.files.length > 0
                kind: "primary"; icon: "plus"
                text: "Add " + dlg.chosen.length + " model" + (dlg.chosen.length === 1 ? "" : "s")
                enabled: dlg.chosen.length > 0 && !dlg.blocked && !dlg.otherJob && !(dlg.freeBytes >= 0 && dlg.copyBytes > dlg.freeBytes)
                onClicked: dlg.startImport()
            }
        }
    }

    // --- importing, then the results ----------------------------------------------------------------
    Text {
        visible: dlg.started
        font.family: Theme.ui; font.pixelSize: 20; font.weight: Font.Medium; color: Theme.text
        readonly property int ok: (dlg.job.results || []).filter(function (r) { return r.status === "imported" }).length
        text: !dlg.mine || dlg.job.active ? "Adding " + dlg.importing.length + " model" + (dlg.importing.length === 1 ? "" : "s") + "…"
            : ok === dlg.importing.length ? "Added " + ok + " model" + (ok === 1 ? "" : "s")
            : "Added " + ok + " of " + dlg.importing.length
    }
    Column {
        visible: dlg.started
        width: parent.width; spacing: 10
        Repeater {
            model: dlg.importing
            Column {
                id: prow
                width: parent.width; spacing: 6
                readonly property var result: (dlg.job.results || []).filter(function (r) { return r.file === modelData })[0]
                readonly property bool current: !result && dlg.mine && dlg.job.active && (dlg.job.steps || []).some(function (s) { return s.id === "file" && s.text === modelData && s.n === dlg.job.step })
                readonly property var prog: current && dlg.job.progress && dlg.job.progress.file === modelData ? dlg.job.progress : null
                StepRow {
                    text: modelData
                    phase: prow.result ? (prow.result.status === "imported" ? "done" : "failed") : prow.current ? "current" : "pending"
                    detail: prow.result ? (prow.result.status === "imported" ? "→ " + prow.result.folder + "/" : "not added")
                          : prow.prog ? prow.prog.phase + " · " + prow.prog.done_mb + " of " + prow.prog.total_mb + " MB" : ""
                }
                Bar {
                    visible: !!prow.prog
                    x: 30; width: parent.width - 30
                    value: prow.prog && prow.prog.total_mb ? prow.prog.done_mb / prow.prog.total_mb : -1
                }
                Text {
                    visible: !!(prow.result && prow.result.status !== "imported")
                    x: 30; width: parent.width - 30; wrapMode: Text.Wrap
                    font.family: Theme.ui; font.pixelSize: 12; color: Theme.accent
                    text: prow.result ? prow.result.reason : ""
                }
            }
        }
        StepRow {
            readonly property bool syncing: dlg.mine && dlg.job.active && (dlg.job.steps || []).some(function (s) { return s.id === "sync" })
            text: dlg.invokeOn ? "Registering with Invoke" : "Invoke is off: its next start registers them"
            phase: syncing ? "current" : dlg.mine && dlg.job.done ? "done" : "pending"
        }
        Text {
            visible: text !== ""
            width: parent.width; elide: Text.ElideRight
            font.family: Theme.mono; font.pixelSize: 11; color: Theme.n500
            text: dlg.mine ? (dlg.job.line || "") : ""
        }
    }
    Item {
        visible: dlg.started
        width: parent.width; height: 34
        Text {
            visible: dlg.mine && dlg.job.active
            anchors.verticalCenter: parent.verticalCenter
            font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
            text: "Closing this doesn't stop it."
        }
        NButton {
            anchors.right: parent.right
            kind: dlg.mine && dlg.job.done ? "primary" : "secondary"
            text: dlg.mine && dlg.job.done ? "Done" : "Close"
            onClicked: { dlg.close(); dlg.dismissed() }
        }
    }

    // One file: tick, kind, name and where it goes, the folder menu, the size.
    component FileRow: Item {
        id: row
        property var file
        property bool first
        readonly property bool dup: !!file.duplicate
        readonly property bool on: dlg.isOn(file)
        readonly property string folder: dlg.folderOf(file)
        readonly property var ins: file.inspect || ({})
        width: list.width; height: 58
        opacity: dup ? 0.55 : 1
        FadeRule { visible: !row.first; width: parent.width }
        Icon {
            id: tick
            x: 0; anchors.verticalCenter: parent.verticalCenter
            name: row.on ? "check-square" : "square"; fill: row.on; size: 20
            color: row.dup ? Theme.n600 : row.on ? Theme.accent : Theme.n500
            MouseArea {
                anchors.fill: parent; anchors.margins: -6
                enabled: !row.dup; cursorShape: Qt.PointingHandCursor
                onClicked: dlg.setChoice(row.file.path, "on", !row.on)
            }
        }
        Icon {
            x: 30; anchors.verticalCenter: parent.verticalCenter
            name: row.dup ? "copy" : row.ins.kind === "unknown" ? "question" : "file"
            size: 19; color: row.ins.kind === "unknown" && !row.dup ? Theme.accent : Theme.n400
        }
        Column {
            x: 58; anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 58 - menuBtn.width - sizeText.width - 24
            spacing: 3
            Text {
                width: parent.width; elide: Text.ElideMiddle
                text: row.file.name
                font.family: Theme.ui; font.pixelSize: 14; color: Theme.text
            }
            Text {
                width: parent.width; elide: Text.ElideRight
                font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                text: {
                    var d = row.file.duplicate
                    if (d) return "Already in " + d.path.replace(/[^/]*$/, "") + " as " + d.path.replace(/^.*\//, "") + (d.how === "contents" ? " (same file, other name)" : "")
                    if (row.folder === "") return row.ins.readable ? "Couldn't tell the type: pick a folder" : "Can't read this file: pick a folder only if you know what it is"
                    var parts = [row.ins.label !== "Unknown" ? row.ins.label : "type not recognised"]
                    if (row.ins.vpred) parts.push("v-pred")
                    if ((row.file.companions || []).length) parts.push("with its preview")
                    return parts.join(" · ") + "  →  " + row.folder + "/"
                }
            }
        }
        Rectangle {
            id: menuBtn
            visible: !row.dup
            anchors.right: sizeText.left; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter
            width: 176; height: 32
            radius: Theme.radiusMd; color: menuArea.containsMouse ? Theme.tint(Theme.text, 0.06) : "transparent"
            border.width: 1; border.color: row.folder === "" && row.on ? Theme.accent : Theme.divider
            Text {
                x: 12; anchors.verticalCenter: parent.verticalCenter; width: parent.width - 40; elide: Text.ElideRight
                text: dlg.folderName(row.folder)
                font.family: Theme.ui; font.pixelSize: 13; color: row.folder === "" ? Theme.n500 : Theme.text
            }
            Icon { name: "caret-down"; size: 13; color: Theme.n400; anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter }
            MouseArea { id: menuArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: folderMenu.open() }
            FolderMenu { id: folderMenu; y: parent.height + 4; path: row.file.path; current: row.folder }
        }
        Text {
            id: sizeText
            anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            width: 64; horizontalAlignment: Text.AlignRight
            text: Fmt.size(row.file.size)
            font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
        }
    }

    // The folders under ~/golem-studio-models: the five Civitai types first, then the rest.
    component FolderMenu: Popup {
        id: fm
        property string path
        property string current
        width: 230; padding: 6
        background: Rectangle { radius: Theme.radiusMd; color: Theme.surface; border.width: 1; border.color: Theme.n500 }
        Column {
            width: fm.availableWidth
            Repeater {
                model: dlg.mainFolders.concat(["-"]).concat(dlg.folders.filter(function (d) { return dlg.mainFolders.indexOf(d) < 0 }))
                Item {
                    readonly property bool sep: modelData === "-"
                    width: parent.width; height: sep ? 21 : dlg.mainFolders.indexOf(modelData) >= 0 ? 30 : 24
                    FadeRule { visible: parent.sep; y: 4; width: parent.width }
                    Text {
                        visible: parent.sep; y: 8; x: 10
                        text: "Other folders"; font.family: Theme.ui; font.pixelSize: 10; font.capitalization: Font.AllUppercase; font.letterSpacing: 1; color: Theme.n600
                    }
                    Rectangle {
                        visible: !parent.sep
                        anchors.fill: parent; radius: 6
                        color: optArea.containsMouse ? Theme.tint(Theme.accent, 0.12) : "transparent"
                        Text {
                            x: 10; anchors.verticalCenter: parent.verticalCenter
                            text: dlg.folderName(modelData) + (dlg.names[modelData] ? "  " : "")
                            font.family: Theme.ui
                            font.pixelSize: dlg.mainFolders.indexOf(modelData) >= 0 ? 13 : 12
                            color: optArea.containsMouse || modelData === fm.current ? Theme.accent : dlg.mainFolders.indexOf(modelData) >= 0 ? Theme.text : Theme.n400
                        }
                        Text {
                            anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter
                            visible: !!dlg.names[modelData]
                            text: modelData + "/"; font.family: Theme.ui; font.pixelSize: 11; color: Theme.n600
                        }
                        MouseArea {
                            id: optArea
                            anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                            onClicked: { dlg.setChoice(fm.path, "folder", modelData); dlg.setChoice(fm.path, "on", true); fm.close() }
                        }
                    }
                }
            }
        }
    }
}
