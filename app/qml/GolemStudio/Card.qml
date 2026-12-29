import QtQuick

// A surface-filled card; children go in a column with Nocturne's padding.
Rectangle {
    default property alias content: col.data
    property alias spacing: col.spacing
    property int padH: 16
    property int padV: 14
    color: Theme.surface
    radius: Theme.radiusMd
    implicitHeight: col.implicitHeight + 2 * padV
    Column {
        id: col
        x: parent.padH; y: parent.padV
        width: parent.width - 2 * parent.padH
        spacing: 8
    }
}
