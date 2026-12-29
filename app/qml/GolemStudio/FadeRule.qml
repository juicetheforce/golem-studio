import QtQuick

// A rule that fades to transparent over 48px at each end, as Nocturne draws freestanding rules.
Item {
    implicitHeight: 1
    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: "transparent" }
            GradientStop { position: Math.min(0.5, 48 / Math.max(1, width)); color: Theme.divider }
            GradientStop { position: Math.max(0.5, 1 - 48 / Math.max(1, width)); color: Theme.divider }
            GradientStop { position: 1; color: "transparent" }
        }
    }
}
