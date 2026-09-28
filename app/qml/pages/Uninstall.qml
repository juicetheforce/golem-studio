import QtQuick
import QtQuick.Controls.Basic
import LocalIg

// Maintenance → Uninstall (s17): keeps models, images and Invoke's settings unless unticked; each
// purge needs the CLI's own phrase typed, and the CLI checks it again (--confirm).
Item {
    id: page
    readonly property var plan: app.plan
    readonly property var job: app.job || ({})
    readonly property bool removing: !!(job.kind === "uninstall" && (job.active || job.done))
    Component.onCompleted: app.loadPlan()

    function size(mb) { return mb === null || mb === undefined ? "" : mb >= 1024 ? (mb / 1024).toFixed(mb >= 10240 ? 0 : 1) + " GB" : mb + " MB" }
    function tilde(p) { var h = (plan && plan.remove && plan.remove.length) ? plan.remove[0].path.replace(/\/local-ig$/, "") : ""; return h && p.indexOf(h) === 0 ? "~" + p.slice(h.length) : p }

    Column {
        x: 24; y: 24; width: parent.width - 54; spacing: 16
        Text { text: "Remove local-ig"; font.family: Theme.ui; font.pixelSize: 24; font.weight: Font.Medium; color: Theme.text }
        Text {
            width: parent.width; wrapMode: Text.Wrap; lineHeight: 1.2
            font.family: Theme.ui; font.pixelSize: 13; color: Theme.n400
            text: page.removing
                  ? (page.job.done ? (page.job.exit === 0 ? "Removed. This window closes now." : (page.job.message || "It didn't finish.")) : "Removing… InvokeAI is stopped first (after its queue), then ~/local-ig, the service, the launcher and this app.")
                  : "Stops InvokeAI (after its queue) and removes ~/local-ig, the service, the launcher and this app. Your models, images and Invoke's settings are kept unless you choose otherwise. You can install again later and pick everything up."
        }
        Bar { visible: page.removing && !page.job.done; width: parent.width }
        NButton { visible: !page.removing; icon: "trash"; text: "Remove local-ig…"; enabled: !!page.plan && !(app.job && app.job.active); onClicked: dlg.open() }
    }

    ModalDialog {
        id: dlg
        parent: win.contentItem
        title: "Remove local-ig and this app?"; icon: "trash"; dialogWidth: 520
        property var keep: page.plan ? page.plan.keep : []
        property var unticked: ({})
        property var typed: ({})
        readonly property bool ready: {
            for (var i = 0; i < keep.length; i++)
                if (unticked[keep[i].purge] && typed[keep[i].purge] !== keep[i].phrase) return false
            return true
        }
        onVisibleChanged: if (visible) { unticked = {}; typed = {} }
        Text {
            width: parent.width; wrapMode: Text.Wrap
            font.family: Theme.ui; font.pixelSize: 14; color: Theme.n300
            text: "Everything below is kept unless you untick it."
        }
        Repeater {
            model: dlg.keep
            Column {
                width: parent.width; spacing: 8
                readonly property bool kept: !dlg.unticked[modelData.purge]
                Item {
                    width: parent.width; height: 36
                    Rectangle {
                        id: box
                        width: 18; height: 18; radius: 4; anchors.verticalCenter: parent.verticalCenter
                        color: parent.parent.kept ? Theme.accent : "transparent"
                        border.width: parent.parent.kept ? 0 : 1; border.color: Theme.n500
                        Icon { anchors.centerIn: parent; visible: parent.parent.parent.kept; name: "check"; size: 12; color: Theme.bg }
                    }
                    Column {
                        x: 30; anchors.verticalCenter: parent.verticalCenter
                        Text {
                            text: ({"--purge-models": "Keep my models", "--purge-images": "Keep my images", "--purge-user": "Keep Invoke's settings, gallery and workflows"})[modelData.purge] || modelData.path
                            font.family: Theme.ui; font.pixelSize: 14; color: Theme.text
                        }
                        Text { text: page.tilde(modelData.path) + (modelData.purge === "--purge-user" ? " (and the old ComfyUI data)" : ""); font.family: Theme.mono; font.pixelSize: 11; color: Theme.n500 }
                    }
                    Text { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: page.size(modelData.size_mb); font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500 }
                    MouseArea {
                        anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                        onClicked: { var u = Object.assign({}, dlg.unticked); u[modelData.purge] = !u[modelData.purge]; dlg.unticked = u }
                    }
                }
                Column {
                    visible: !parent.kept
                    x: 30; width: parent.width - 30; spacing: 5
                    Text { textFormat: Text.StyledText; text: "Type <b>" + modelData.phrase + "</b> to delete " + (modelData.purge === "--purge-user" ? "them" : "it all"); font.family: Theme.ui; font.pixelSize: 12; color: Theme.n400 }
                    TextField {
                        width: parent.width; height: 32
                        placeholderText: modelData.phrase
                        font.family: Theme.ui; font.pixelSize: 14; color: Theme.text
                        placeholderTextColor: Theme.n600
                        background: Rectangle { radius: Theme.radiusMd; color: Theme.bg; border.width: 1; border.color: parent.activeFocus ? Theme.accent : Theme.divider }
                        onTextChanged: { var t = Object.assign({}, dlg.typed); t[modelData.purge] = text; dlg.typed = t }
                    }
                }
            }
        }
        Item {
            width: parent.width; height: 34
            Row {
                anchors.right: parent.right; spacing: 8
                NButton { text: "Cancel"; onClicked: dlg.close() }
                NButton {
                    kind: "primary"; text: "Remove local-ig"; enabled: dlg.ready
                    onClicked: {
                        var purges = [], phrases = []
                        for (var i = 0; i < dlg.keep.length; i++)
                            if (dlg.unticked[dlg.keep[i].purge]) { purges.push(dlg.keep[i].purge); phrases.push(dlg.keep[i].phrase) }
                        dlg.close()
                        app.uninstall(purges, phrases)
                    }
                }
            }
        }
    }
}
