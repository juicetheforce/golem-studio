// Formatting shared by the pages.
.pragma library

function gb(mb) { return mb === null || mb === undefined ? "–" : (mb / 1024).toFixed(1) }
function gbWhole(mb) { return mb ? Math.round(mb / 1024) : "–" }

function uptime(s) {
    if (s === null || s === undefined) return ""
    var m = Math.floor(s / 60)
    if (m < 1) return "up " + s + " s"
    if (m < 60) return "up " + m + " min"
    return "up " + Math.floor(m / 60) + " h " + (m % 60) + " min"
}

function clock(epoch) {
    if (!epoch) return ""
    var d = new Date(epoch * 1000)
    return pad(d.getHours()) + ":" + pad(d.getMinutes())
}

function clockSecs(epoch) {
    var d = new Date(epoch * 1000)
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds())
}

function pad(n) { return (n < 10 ? "0" : "") + n }

// "12 Oct 2026" from an ISO date
function day(iso) {
    if (!iso) return ""
    var d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.getDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] + " " + d.getFullYear()
}

function dayTime(iso) {
    if (!iso) return ""
    var d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return day(iso) + ", " + pad(d.getHours()) + ":" + pad(d.getMinutes())
}

function ago(epochMs) {
    var s = Math.max(0, Math.round((Date.now() - epochMs) / 1000))
    if (s < 60) return s + " s ago"
    if (s < 3600) return Math.round(s / 60) + " min ago"
    return Math.round(s / 3600) + " h ago"
}

function gpuName(n) { return (n || "GPU").replace(/^NVIDIA GeForce /, "").replace(/^NVIDIA /, "") }

function queueLeft(q) { return q ? (q.pending || 0) + (q.in_progress || 0) + (q.waiting || 0) : 0 }

// "6.6 GB" / "228 MB" from bytes (or from MB with size(mb * 1048576))
function size(bytes) {
    if (bytes === null || bytes === undefined) return "–"
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(1) + " GB"
    return Math.max(1, Math.round(bytes / 1048576)) + " MB"
}

// A path with the home folder shown as ~
function tilde(path, home) {
    if (!path) return ""
    return home && path.indexOf(home + "/") === 0 ? "~" + path.slice(home.length) : path
}

// A file:// URL as a local path
function localPath(url) {
    var s = String(url)
    return s.indexOf("file://") === 0 ? decodeURIComponent(s.slice(7)) : s
}
