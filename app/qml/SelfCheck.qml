import QtQuick
import QtQuick.Controls.Basic
import GolemStudio

// `golem-studio verify` runs the app with --self-check: this loads every component offscreen, so a
// missing Qt Quick plugin or a broken install shows up without opening a window.
Item {
    width: 400; height: 300
    Column {
        ArcGauge { value: 0.5; big: "1"; small: "2" }
        NButton { text: "x"; icon: "play" }
        RailItem { text: "x"; icon: "gauge" }
        StatusDot { kind: "on" }
        Bar { width: 100 }
        StepRow { text: "x" }
        CheckRow { label: "x" }
        Card { width: 100 }
        FadeRule { width: 100 }
        TitleBar { width: 100 }
        TextField { width: 100 }
    }
}
