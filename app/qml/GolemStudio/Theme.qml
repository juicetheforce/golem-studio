pragma Singleton
import QtQuick

// Nocturne, from the Claude Design export (design/admin/TOKENS.md). Fonts are the owner's:
// Google Sans Flex for UI text and Google Sans Code for logs and numbers, with Noto fallbacks
// (main.py picks whichever is installed).
QtObject {
    readonly property color bg: "#161826"
    readonly property color surface: "#232532"
    readonly property color text: "#e9e9ed"
    readonly property color accent: "#9184d9"
    readonly property color accent100: "#f5f4ff"
    readonly property color accent300: "#d2cefd"
    readonly property color accent400: "#b5abfc"
    readonly property color accent600: "#796cbf"
    readonly property color accent800: "#423a6a"
    readonly property color accent900: "#2b2741"
    readonly property color n100: "#f3f5fe"
    readonly property color n300: "#cfd3e5"
    readonly property color n400: "#b2b6ca"
    readonly property color n500: "#9397ab"
    readonly property color n600: "#75798c"
    readonly property color n700: "#595d6c"
    readonly property color n800: "#3f424d"
    readonly property color n900: "#292b31"
    readonly property color divider: Qt.rgba(0.914, 0.914, 0.929, 0.16)
    readonly property color scrim: Qt.rgba(0.161, 0.169, 0.192, 0.55)   // neutral-900 at 55%

    readonly property string ui: typeof uiFont !== "undefined" ? uiFont : "Noto Sans"
    readonly property string mono: typeof monoFont !== "undefined" ? monoFont : "Noto Sans Mono"

    readonly property int radiusSm: 4
    readonly property int radiusMd: 8
    readonly property int radiusLg: 14
    readonly property real disabledOpacity: 0.45

    function tint(c, a) { return Qt.rgba(c.r, c.g, c.b, a) }
}
