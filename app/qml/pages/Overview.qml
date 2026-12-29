import QtQuick
import GolemStudio
import "../GolemStudio/Fmt.js" as Fmt

// Home (1b with 1d's status line): s1 running, s2 off, s3 starting, s4 stopping, s5 a game on
// the GPU, s7 waiting for the queue, s10 stopped unexpectedly.
Item {
    id: page
    readonly property var s: app.status || ({})
    readonly property var g: s.gpu || ({})
    readonly property var q: s.queue
    readonly property string st: s.state || "off"
    readonly property var job: app.job || ({})
    readonly property bool mine: job.active && (job.kind === "start" || job.kind === "stop")
    readonly property bool waiting: !!s.stop_waiting
    readonly property bool gameBusy: (st === "off" || st === "failed") && !!g.busy
    readonly property int queueLeft: Fmt.queueLeft(q)
    readonly property string gpu: Fmt.gpuName(g.name)
    readonly property string inv: "Invoke " + (s.invoke_version || "?")

    Column {
        x: 20; y: 28
        width: parent.width - 56
        spacing: 26

        // --- header: kicker, dot + state, 1d's status line, actions ---
        Item {
            width: parent.width; height: head.implicitHeight
            Column {
                id: head
                spacing: 2
                Kicker { text: "Service"; dim: page.st === "off" || page.st === "failed" }
                Row {
                    spacing: 12
                    StatusDot {
                        anchors.verticalCenter: parent.verticalCenter
                        kind: page.st === "on" ? "on" : (page.st === "starting" || page.st === "stopping") ? "half" : "off"
                    }
                    Text {
                        text: ({on: "Running", off: "Off", starting: "Starting…", stopping: "Stopping…", failed: "Stopped unexpectedly"})[page.st] || page.st
                        font.family: Theme.ui; font.pixelSize: 30; font.weight: Font.Medium; font.letterSpacing: -0.45
                        color: page.st === "off" || page.st === "failed" ? Theme.n300 : Theme.text
                    }
                }
                Text {
                    font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                    text: {
                        if (page.st === "on" && page.waiting)
                            return "Stops when the queue is done · " + page.queueLeft + " image" + (page.queueLeft === 1 ? "" : "s") + " left"
                        if (page.st === "on")
                            return [page.inv, page.gpu, Fmt.uptime(page.s.uptime_s)].concat(page.queueLeft ? ["generating · " + page.queueLeft + " in the queue"] : []).join(" · ")
                        if (page.st === "starting")
                            return "Waiting for Invoke to answer on port " + (page.s.port || 8188) + (page.mine && page.job.seconds ? " · " + page.job.seconds + " s" : "")
                        if (page.st === "stopping")
                            return "Waiting for Invoke's processes to exit and the driver to free VRAM"
                        if (page.st === "failed")
                            return page.inv + " · exited at " + Fmt.clock(page.s.since) + " with code " + ((page.s.failure || {}).exit_code) + " · golem-studio never restarts it by itself"
                        return [page.inv, page.gpu, "off" + (page.s.since ? " since " + Fmt.clock(page.s.since) : "")].join(" · ")
                    }
                }
            }
            Row {
                anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                // on
                NButton { visible: page.st === "on" && !page.waiting; icon: "stop"; text: "Stop"; onClicked: app.requestStop() }
                NButton { visible: page.st === "on" && page.waiting; kind: "ghost"; text: "Don't stop"; onClicked: app.abortWait() }
                NButton { visible: page.st === "on" && page.waiting; icon: "stop"; text: "Cancel the queue and stop"; onClicked: app.stop("cancel") }
                // failed
                NButton { visible: page.st === "failed"; kind: "ghost"; icon: "scroll"; text: "See log"; onClicked: win.page = "logs" }
                NButton { visible: page.st === "on" && !page.waiting; kind: "ghost"; text: "Open the engine"; onClicked: app.openInvoke() }
                // off / starting / stopping
                NButton { visible: page.st === "stopping"; icon: "play"; text: "Start"; enabled: false }
                NButton {
                    visible: page.st !== "stopping" && !(page.st === "on" && page.waiting) && page.st !== "failed"
                    kind: page.st === "on" || page.st === "starting" ? "primary" : "secondary"
                    icon: "arrow-square-out"; text: "Open the studio page"
                    enabled: page.st === "on"
                    onClicked: app.openStudio()
                }
                NButton {
                    visible: page.st === "off" || page.st === "failed"
                    kind: page.gameBusy ? "secondary" : "primary"
                    icon: "play"; text: page.gameBusy ? "Start anyway" : "Start"
                    enabled: !(app.job && app.job.active)
                    onClicked: app.start(page.gameBusy)
                }
            }
        }

        // --- progress while starting, stopping or waiting for the queue ---
        Bar { visible: page.st === "starting" || page.st === "stopping"; width: parent.width }
        Column {
            visible: page.st === "on" && page.waiting
            width: parent.width; spacing: 8
            Bar { width: parent.width }
            Text {
                font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                text: page.queueLeft + " image" + (page.queueLeft === 1 ? "" : "s") + " left · Invoke stops by itself after the last one"
            }
        }

        // --- s5: a game on the GPU ---
        Card {
            visible: page.gameBusy && page.st === "off"
            width: parent.width
            Row {
                spacing: 8
                Icon { name: "game-controller"; size: 18; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Text { text: "A game is using the GPU"; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: Theme.text }
            }
            Text {
                width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.15
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                text: Fmt.gb(page.g.vram_used_mb) + " of " + Fmt.gbWhole(page.g.vram_total_mb) + " GB VRAM in use and " + page.g.util
                    + " % load. Invoke needs several GB more once a model loads, so the game could stutter or run out of memory. Close the game first, or start anyway."
            }
            Text {
                width: parent.width; wrapMode: Text.Wrap
                font.family: Theme.ui; font.pixelSize: 11; color: Theme.n600
                text: "golem-studio holds back above " + Fmt.gbWhole(page.g.max_vram_mb) + " GB VRAM or " + page.g.max_util + " % load (GPU_MAX_VRAM_MB, GPU_MAX_UTIL in golem-studio.conf)"
            }
        }

        // --- s10: stopped unexpectedly ---
        Card {
            visible: page.st === "failed"
            width: parent.width
            Row {
                spacing: 8
                Icon { name: "warning"; size: 18; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Text { text: "Invoke exited on its own"; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: Theme.text }
            }
            Text {
                width: parent.width; wrapMode: Text.Wrap
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
                text: "Its last error is below. Starting again is safe: nothing was changed. If it keeps happening, run Maintenance → Verify."
            }
            Text {
                visible: text !== ""
                width: parent.width; wrapMode: Text.Wrap; maximumLineCount: 3; elide: Text.ElideRight
                font.family: Theme.mono; font.pixelSize: 11; color: Theme.n500
                text: (page.s.failure || {}).last_error || ""
            }
        }

        // --- the gauges ---
        Row {
            spacing: 44
            Row {
                spacing: 16
                ArcGauge {
                    value: page.g.vram_total_mb ? page.g.vram_used_mb / page.g.vram_total_mb : 0
                    big: Fmt.gb(page.g.vram_used_mb); small: "of " + Fmt.gbWhole(page.g.vram_total_mb) + " GB"
                    color: page.gameBusy ? Theme.n300 : (page.st === "off" || page.st === "failed") ? Theme.n500 : Theme.accent
                }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Text { text: "VRAM"; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: Theme.text }
                    Text {
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500; lineHeight: 1.25
                        readonly property real other: Math.max(0, (page.g.vram_used_mb || 0) - (page.g.invoke_vram_mb || 0))
                        text: page.st === "off" || page.st === "failed"
                              ? (page.gameBusy ? "other apps " : "desktop and apps ") + Fmt.gb(page.g.vram_used_mb) + " GB\nnothing from Invoke"
                              : "Invoke " + Fmt.gb(page.g.invoke_vram_mb) + " GB" + (page.st === "starting" ? ", loading" : "") + "\ndesktop and apps " + Fmt.gb(other) + " GB"
                    }
                }
            }
            Row {
                spacing: 16
                ArcGauge {
                    value: (page.g.util || 0) / 100
                    big: (page.g.util !== undefined && page.g.util !== null ? page.g.util : "–") + " %"
                    small: (page.g.temp_c !== undefined && page.g.temp_c !== null ? page.g.temp_c : "–") + " °C"
                    color: page.gameBusy ? Theme.n400 : (page.st === "off" || page.st === "failed") ? Theme.n600 : Theme.accent600
                }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Text { text: "GPU"; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: Theme.text }
                    Text {
                        font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
                        text: page.gameBusy ? "busy"
                            : page.st === "on" ? (page.q && page.q.in_progress ? "generating" : "idle · queue empty")
                            : page.st === "starting" ? "starting up" : "idle"
                    }
                }
            }
        }

        // --- model files waiting in ~/Downloads (IMPORT-PLAN.md §3): quiet, never a pop-up ---
        Item {
            id: waiting
            readonly property var offered: ((app.downloads || {}).files || []).filter(function (f) { return !f.duplicate })
            visible: offered.length > 0 && !(page.job.active && page.job.kind === "import")
            width: parent.width; height: visible ? 38 : 0
            Rectangle {
                anchors.fill: parent; radius: Theme.radiusMd; color: "transparent"
                border.width: 1; border.color: Theme.divider
            }
            Row {
                x: 14; anchors.verticalCenter: parent.verticalCenter; spacing: 10
                Icon { name: "download-simple"; size: 16; color: Theme.accent; anchors.verticalCenter: parent.verticalCenter }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    font.family: Theme.ui; font.pixelSize: 13; color: Theme.n300
                    text: waiting.offered.length + " model file" + (waiting.offered.length === 1 ? "" : "s") + " in Downloads"
                }
                Link { text: "Add…"; font.pixelSize: 13; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter; onClicked: importDialog.openDownloads() }
            }
            Link {
                anchors.right: parent.right; anchors.rightMargin: 14; anchors.verticalCenter: parent.verticalCenter
                text: "Not these"; font.pixelSize: 12; color: Theme.n500
                onClicked: app.dismissModels(waiting.offered.map(function (f) { return f.path }))
            }
        }

        LogStream { width: parent.width; lines: page.gameBusy || page.st === "failed" ? 2 : 4; opacity: page.st === "off" ? 0.5 : 1 }
    }
}
