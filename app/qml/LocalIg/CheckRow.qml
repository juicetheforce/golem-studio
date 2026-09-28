import QtQuick

// A row of a checklist (1h): icon, label, and a quiet detail on the right. Rows after the first
// get the fading rule on top.
Item {
    property string status: "ok"   // ok | warn | fail | info
    property string label
    property string detail
    property bool first: false
    width: parent ? parent.width : 400
    implicitHeight: 34
    FadeRule { visible: !parent.first; width: parent.width }
    Icon {
        name: parent.status === "ok" ? "check-circle" : parent.status === "info" ? "info" : "warning-circle"
        size: 18
        color: parent.status === "ok" ? Theme.accent : parent.status === "fail" ? Theme.accent300 : Theme.n300
        x: 4; anchors.verticalCenter: parent.verticalCenter
    }
    Text {
        x: 34; anchors.verticalCenter: parent.verticalCenter
        width: parent.width - 34 - d.implicitWidth - 12; elide: Text.ElideRight
        text: parent.label; font.family: Theme.ui; font.pixelSize: 13
        color: parent.status === "fail" ? Theme.accent300 : Theme.text
    }
    Text {
        id: d
        anchors.right: parent.right; anchors.rightMargin: 4; anchors.verticalCenter: parent.verticalCenter
        text: parent.detail; font.family: Theme.ui; font.pixelSize: 12; color: Theme.n500
    }
}
