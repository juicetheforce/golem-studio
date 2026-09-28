import QtQuick
import QtQuick.Shapes

// 1b's arc gauge: an 88px ring open at the bottom (256°), a 6px round-capped stroke, the value
// large in the middle and a caption under it.
Item {
    id: g
    property real value: 0          // 0..1
    property string big
    property string small
    property color color: Theme.accent
    implicitWidth: 88; implicitHeight: 88

    readonly property real startAngle: 142.2     // from the design's path M14 66 A38 38 0 1 1 74 66
    readonly property real span: 255.6

    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: Theme.n900; strokeWidth: 6; fillColor: "transparent"; capStyle: ShapePath.RoundCap
            PathAngleArc { centerX: 44; centerY: 42.7; radiusX: 38; radiusY: 38; startAngle: g.startAngle; sweepAngle: g.span }
        }
        ShapePath {
            strokeColor: g.value > 0.002 ? g.color : "transparent"
            strokeWidth: 6; fillColor: "transparent"; capStyle: ShapePath.RoundCap
            PathAngleArc {
                centerX: 44; centerY: 42.7; radiusX: 38; radiusY: 38
                startAngle: g.startAngle
                sweepAngle: g.span * Math.max(0.004, Math.min(1, g.value))
            }
        }
    }
    Text {
        text: g.big; y: 36; anchors.horizontalCenter: parent.horizontalCenter
        font.family: Theme.ui; font.pixelSize: 17; font.weight: Font.Medium; color: Theme.text
    }
    Text {
        text: g.small; y: 57; anchors.horizontalCenter: parent.horizontalCenter
        font.family: Theme.ui; font.pixelSize: 10; color: Theme.n500
    }
}
