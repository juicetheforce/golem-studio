import QtQuick
import QtQuick.Controls.Basic
import GolemStudio

// The window: 1b's side rail with the pages, the dialogs that belong to the whole app (stop while
// generating, quit, the app menu) and a banner for the last error.
ApplicationWindow {
    id: win
    title: "Golem Studio"
    visible: false
    width: 860; height: 560
    minimumWidth: 760; minimumHeight: 520
    color: Theme.bg
    flags: ctl.frameless ? (Qt.Window | Qt.FramelessWindowHint) : Qt.Window
    font.family: Theme.ui

    property string page: "overview"
    property string shotDialog: ""        // screenshots only: a page-level dialog to open
    readonly property var s: app.status || ({})
    readonly property bool maint: ["updates", "verify", "models", "rollback", "uninstall"].indexOf(page) >= 0
    readonly property bool updateBadge: !!(app.updateInfo && app.updateInfo.update)

    onClosing: (close) => {
        close.accepted = ctl.quitting
        if (!ctl.quitting) ctl.windowClosing()
    }
    Shortcut { sequence: "Ctrl+Q"; onActivated: ctl.requestQuit() }

    Connections {
        target: ctl
        function onQuitAsked(running) { quitDialog.open() }
        function onStopAsked(queue) { stopDialog.queue = queue || ({}); stopDialog.open() }
        function onShowPage(p) { win.page = p }
    }

    // An update or rollback closes the app and opens it again: go to the page that shows how it went.
    Connections {
        target: app
        function onJobChanged() {
            var k = app.job && app.job.kind
            if (win.page === "overview" && !win.jobShown && (k === "update" || k === "rollback"))
                win.page = k === "update" ? "updates" : "rollback"
            win.jobShown = !!(app.job && app.job.kind)
        }
    }
    property bool jobShown: false

    TitleBar {
        id: titleBar
        frameless: ctl.frameless
        width: parent.width
        menuOpen: appMenu.visible
        dim: win.s.state !== "on"
        onMenuClicked: appMenu.visible = !appMenu.visible
    }

    Item {
        id: body
        anchors.top: titleBar.bottom; anchors.bottom: parent.bottom
        width: parent.width

        // --- the rail (1b), with Maintenance expanding in place of 1e's tabs ---
        Column {
            id: rail
            width: 168; height: parent.height
            padding: 10; spacing: 2
            RailItem { width: 148; icon: "gauge"; text: "Overview"; selected: win.page === "overview"; onClicked: win.page = "overview" }
            RailItem { width: 148; icon: "scroll"; text: "Logs"; selected: win.page === "logs"; onClicked: win.page = "logs" }
            RailItem {
                width: 148; icon: "wrench"; text: "Maintenance"
                parentItem: win.maint
                badge: !win.maint && win.updateBadge ? 1 : 0
                onClicked: win.page = "updates"
            }
            Repeater {
                model: win.maint ? [["updates", "Updates"], ["verify", "Verify"], ["models", "Models"], ["rollback", "Rollback"], ["uninstall", "Uninstall"]] : []
                RailItem {
                    width: 148; sub: true
                    text: modelData[1]; selected: win.page === modelData[0]
                    dim: modelData[0] === "uninstall"
                    badge: modelData[0] === "updates" && win.updateBadge ? 1 : 0
                    onClicked: win.page = modelData[0]
                }
            }
        }
        Column {
            anchors.bottom: parent.bottom; anchors.bottomMargin: 18
            x: 20; spacing: 2
            Text { text: "On your network:"; font.family: Theme.ui; font.pixelSize: 11; color: Theme.n600 }
            Text {
                text: (win.s.lan_ip || "…") + ":" + (win.s.port || 8188)
                font.family: Theme.mono; font.pixelSize: 11; color: Theme.n500
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: app.copy("http://" + parent.text + "/studio/") }
            }
            Text { text: "golem-studio " + (win.s.golem_studio_version || ""); font.family: Theme.ui; font.pixelSize: 11; color: Theme.n600 }
        }

        // --- the page ---
        Loader {
            id: pageLoader
            x: rail.width; width: parent.width - rail.width
            height: parent.height - (banner.visible ? banner.height + 12 : 0)
            source: "pages/" + {overview: "Overview", logs: "Logs", updates: "Updates", verify: "Verify",
                                models: "Models", rollback: "Rollback", uninstall: "Uninstall"}[win.page] + ".qml"
        }

        // --- the last error, until dismissed ---
        Rectangle {
            id: banner
            visible: app.error !== ""
            x: rail.width + 20; width: parent.width - rail.width - 56
            anchors.bottom: parent.bottom; anchors.bottomMargin: 14
            height: bannerText.implicitHeight + 20
            radius: Theme.radiusMd; color: Theme.surface
            Icon { id: bannerIcon; name: "warning"; size: 16; color: Theme.accent; x: 12; y: 10 }
            Text {
                id: bannerText
                x: 38; y: 10; width: parent.width - 80
                text: app.error; wrapMode: Text.Wrap
                font.family: Theme.ui; font.pixelSize: 13; color: Theme.n300
            }
            Icon {
                name: "x"; size: 14; color: Theme.n400
                anchors.right: parent.right; anchors.rightMargin: 12; y: 11
                MouseArea { anchors.fill: parent; anchors.margins: -6; cursorShape: Qt.PointingHandCursor; onClicked: app.clearError() }
            }
        }
    }

    // Frameless: resize from every edge, and a 1px outline where KWin draws no shadow for the
    // window (it doesn't for a frameless Qt window on Wayland; checked 2026-09-28).
    WindowEdges { visible: ctl.frameless && win.visibility !== Window.Maximized }
    Rectangle {
        anchors.fill: parent; z: 999
        visible: ctl.frameless && ctl.outline && win.visibility !== Window.Maximized
        color: "transparent"; border.width: 1; border.color: Theme.n700
    }

    // --- s9: the app menu, from the brand ---
    MouseArea {
        anchors.fill: parent; visible: appMenu.visible; z: 90
        onClicked: appMenu.visible = false
    }
    Rectangle {
        id: appMenu
        objectName: "appMenu"
        visible: false; z: 91
        x: 8; y: 36; width: 250
        height: menuCol.implicitHeight + 12
        radius: Theme.radiusMd; color: Theme.surface
        border.width: 1; border.color: Theme.n500
        Column {
            id: menuCol
            x: 6; y: 6; width: parent.width - 12
            Repeater {
                model: [
                    {icon: "arrow-square-out", text: "Open the studio page", key: "", act: "studio", on: true},
                    {icon: "arrow-square-out", text: "Open the engine (Invoke)", key: "", act: "open", on: true},
                    {icon: "copy", text: "Copy network address", key: (win.s.lan_ip || "") + ":" + (win.s.port || ""), act: "copy", on: true},
                    {icon: "folder-open", text: "Open images folder", key: "", act: "images", on: true},
                    {sep: true},
                    {icon: "info", text: "About Golem Studio", key: "", act: "about", on: true},
                    {sep: true},
                    {icon: "power", text: "Quit", key: "Ctrl+Q", act: "quit", on: true}
                ]
                Item {
                    width: menuCol.width
                    height: modelData.sep ? 11 : 32
                    FadeRule { visible: !!modelData.sep; width: parent.width; anchors.verticalCenter: parent.verticalCenter }
                    Rectangle {
                        visible: !modelData.sep
                        anchors.fill: parent; radius: 6
                        color: itemArea.containsMouse ? Theme.tint(Theme.accent, 0.12) : "transparent"
                        Icon { name: modelData.icon || ""; size: 14; color: itemArea.containsMouse ? Theme.accent : Theme.n400; x: 10; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: modelData.text || ""; x: 34; anchors.verticalCenter: parent.verticalCenter; font.family: Theme.ui; font.pixelSize: 13; color: itemArea.containsMouse ? Theme.accent : Theme.text }
                        Text { text: modelData.key || ""; anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter; font.family: Theme.ui; font.pixelSize: 11; color: Theme.n600 }
                        MouseArea {
                            id: itemArea
                            anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                appMenu.visible = false
                                if (modelData.act === "studio") app.openStudio()
                                else if (modelData.act === "open") app.openInvoke()
                                else if (modelData.act === "copy") app.copy("http://" + modelData.key + "/studio/")
                                else if (modelData.act === "images") app.openFolder("images")
                                else if (modelData.act === "about") aboutDialog.open()
                                else if (modelData.act === "quit") ctl.requestQuit()
                            }
                        }
                    }
                }
            }
        }
    }

    // --- 2b: adding models, from Downloads, the file picker or a drop on the Models page ---
    ImportDialog { id: importDialog }

    // --- s6: stopping while Invoke is generating ---
    ModalDialog {
        id: stopDialog
        property var queue: ({})
        readonly property int running: queue.in_progress || 0
        readonly property int queued: (queue.pending || 0) + (queue.waiting || 0)
        title: "Invoke is generating"; icon: "image"; dialogWidth: 480
        onDismissed: ctl.stopDialogCancelled()
        Text {
            width: parent.width; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 14; color: Theme.n300
            text: (stopDialog.running ? "One image is in progress" : "Nothing is running yet")
                + (stopDialog.queued ? " and " + stopDialog.queued + " more " + (stopDialog.queued === 1 ? "is" : "are") + " queued" : "")
                + ". How should Invoke stop?"
        }
        ChoiceButton {
            primary: true; icon: "hourglass-medium"
            text: "Wait for the queue, then stop"
            sub: "Finishes " + (stopDialog.running + stopDialog.queued === 1 ? "the image" : "all " + (stopDialog.running + stopDialog.queued) + " images") + " first. You can still stop sooner."
            onClicked: { stopDialog.close(); ctl.stopChosen("idle") }
        }
        ChoiceButton {
            icon: "x-circle"
            text: "Cancel the queue and stop"
            sub: "Cancels the image in progress" + (stopDialog.queued ? " and the " + stopDialog.queued + " queued" : "") + ", so nothing runs by surprise at the next start."
            onClicked: { stopDialog.close(); ctl.stopChosen("cancel") }
        }
        Item {
            width: parent.width; height: keep.implicitHeight
            NButton { id: keep; kind: "ghost"; text: "Keep running"; anchors.right: parent.right; onClicked: { stopDialog.close(); ctl.stopDialogCancelled() } }
        }
    }

    // --- s8: quitting while Invoke is running ---
    ModalDialog {
        id: quitDialog
        title: "Quit Golem Studio?"; dialogWidth: 590
        Text {
            width: parent.width; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 14; color: Theme.n300
            text: "Invoke is running. Quitting the app only stops Invoke if you choose that here."
                + (app.job && app.job.active ? " " + app.job.title + " carries on without the app." : "")
        }
        Item {
            width: parent.width; height: stopQuit.implicitHeight
            NButton { kind: "ghost"; text: "Cancel"; onClicked: quitDialog.close() }
            Row {
                anchors.right: parent.right; spacing: 8
                NButton { text: "Quit and leave Invoke running"; onClicked: { quitDialog.close(); ctl.quitLeaveRunning() } }
                NButton { id: stopQuit; kind: "primary"; text: "Stop Invoke and quit"; focus: true; onClicked: { quitDialog.close(); ctl.quitStopping() } }
            }
        }
    }

    ModalDialog {
        id: aboutDialog
        title: "Golem Studio"; head: true; dialogWidth: 420
        Text {
            width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.3
            font.family: Theme.ui; font.pixelSize: 13; color: Theme.n300
            text: "golem-studio " + (win.s.golem_studio_version || "?") + " · InvokeAI " + (win.s.invoke_version || "?")
                + "\nInvokeAI on this computer, on and off. The app runs golem-studio's commands; "
                + "Invoke's own settings stay in Invoke."
        }
        Item { width: parent.width; height: 34; NButton { anchors.right: parent.right; text: "Close"; onClicked: aboutDialog.close() } }
    }

    component ChoiceButton: Rectangle {
        id: cb
        property bool primary: false
        property string icon
        property string text
        property string sub
        signal clicked()
        width: parent ? parent.width : 400
        height: cbCol.implicitHeight + 20
        radius: Theme.radiusMd
        color: cbArea.containsMouse ? Theme.tint(primary ? Theme.accent : Theme.text, primary ? 0.11 : 0.07) : "transparent"
        border.width: 1; border.color: primary ? Theme.accent : Theme.divider
        Column {
            id: cbCol
            x: 14; y: 10; width: parent.width - 28; spacing: 2
            Row {
                spacing: 6
                Icon { name: cb.icon; size: 15; color: cb.primary ? Theme.accent : Theme.text; anchors.verticalCenter: parent.verticalCenter }
                Text { text: cb.text; font.family: Theme.ui; font.pixelSize: 14; font.weight: Font.Medium; color: cb.primary ? Theme.accent : Theme.text }
            }
            Text { width: parent.width; text: cb.sub; wrapMode: Text.Wrap; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
        }
        MouseArea { id: cbArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: cb.clicked() }
    }
}
