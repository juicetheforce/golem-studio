import QtQuick

// A 4px progress bar with the accent's glow; indeterminate when value < 0.
Rectangle {
    id: bar
    property real value: -1
    implicitHeight: 4
    radius: 2
    color: Theme.n900
    clip: true
    Rectangle {
        id: fill
        height: parent.height; radius: 2
        color: Theme.accent
        width: bar.value < 0 ? parent.width * 0.28 : parent.width * Math.max(0, Math.min(1, bar.value))
        Behavior on width { enabled: bar.value >= 0; NumberAnimation { duration: 300 } }
        NumberAnimation on x {
            running: bar.value < 0; loops: Animation.Infinite
            from: -bar.width * 0.28; to: bar.width; duration: 1600; easing.type: Easing.InOutQuad
        }
        x: 0
    }
}
