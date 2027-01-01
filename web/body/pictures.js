// The drawn views next to the body: one big, to zoom and drag, with the same grid over it as over the body, and the others below it.
// An item: { id, label, view, kind, url, thumb, i, n, part(), place() } where the picture holds n figures and i is the one to show.
// part(): where that figure is, as parts of the picture [left, top, width, height]. place(): the picture's size, its points per metre
// (k), and where the middle (x) and the ground (y) are. Both null while that isn't known.
import { el, fill } from "../base.js";
import * as eye from "../view.js";
import { drawGrid } from "./stage.js";
import { SIZE } from "./shape.js";

// Until the figure is found: its share of the width.
const part = (p) => p.part() || [p.i / p.n, 0, 1 / p.n, 1];

export class Pictures {
  constructor(add) {
    this.items = []; this.at = 0; this.grid = false; this.tall = SIZE; this.view = [0, 0, 1];
    this.canvas = el("canvas", { tabIndex: 0, role: "img", title: "Scroll to zoom, drag to move" });
    this.lines = el("canvas", { class: "grid", hidden: true });
    this.whole = el("button", { type: "button", class: "whole-one", hidden: true, onclick: () => this.reset() }, "Whole picture");
    this.pane = el("div", { class: "pane" }, this.canvas, this.lines, this.whole);
    this.list = el("div", { class: "beside" });
    this.add = el("button", { type: "button", onclick: add }, "Add a picture");
    this.el = el("div", { class: "drawn" }, this.pane, this.list);
    this.listen();
    new ResizeObserver(() => this.draw()).observe(this.pane);
  }

  show(items) {
    const now = this.items[this.at]?.id;
    this.items = items;
    this.at = Math.max(0, items.findIndex((p) => p.id === now));
    fill(this.list, items.map((p, i) => el("button", { type: "button", class: "one", title: p.label, "aria-label": p.label, onclick: () => this.open(i) }, this.thumb(p))), this.add);
    this.open(this.at);
  }
  thumb(p) {
    const c = el("canvas", { width: 100, height: 144 }), paint = () => { const img = eye.picture(p.thumb, paint); if (img) this.figure(c.getContext("2d"), img, p, 100, 144); };
    paint();
    return c;
  }
  /** Draws one figure of a picture into a box, as big as fits. */
  figure(g, img, p, w, h) {
    const [a, b, c, d] = part(p), iw = img.naturalWidth, ih = img.naturalHeight, W = iw * c, H = ih * d, k = Math.min(w / W, h / H);
    g.drawImage(img, iw * a, ih * b, W, H, (w - W * k) / 2, (h - H * k) / 2, W * k, H * k);
  }
  open(i) {
    this.at = Math.max(0, Math.min(this.items.length - 1, i));
    this.canvas.setAttribute("aria-label", this.items[this.at]?.label || "No picture");
    this.list.querySelectorAll(".one").forEach((b, n) => b.setAttribute("aria-pressed", String(n === this.at)));
    this.reset();
  }
  /** The picture that goes with a side of the body: the same kind if there is one, else a plain body, else any. */
  match(view) {
    const now = this.items[this.at];
    if (!now || !view || !now.view || now.view === view) return;
    const fits = (f) => this.items.findIndex((p) => p.view === view && f(p)), i = [(p) => p.kind === now.kind, (p) => p.kind === "plain", () => true].map(fits).find((n) => n >= 0);
    if (i !== undefined) this.open(i);
  }
  reset() { this.view = [0, 0, 1]; this.draw(); }
  zoom(k, x, y) {
    const [a, b, z] = this.view, to = Math.max(1, Math.min(10, z * k)), f = to / z;
    this.view = [x - (x - a) * f, y - (y - b) * f, to];
    this.draw();
  }
  draw() {
    const p = this.items[this.at], w = this.pane.clientWidth, h = this.pane.clientHeight, k = Math.min(devicePixelRatio, 2), g = this.canvas.getContext("2d");
    if (!w || !h) return;
    const [x, y, z] = this.view;
    this.view = [Math.min(0, Math.max(w - w * z, x)), Math.min(0, Math.max(h - h * z, y)), z];
    this.canvas.width = Math.round(w * k); this.canvas.height = Math.round(h * k);
    this.whole.hidden = z < 1.01;
    this.lines.hidden = true;
    if (!p) return;
    const again = () => this.draw(), img = eye.picture(p.url, again) || eye.picture(p.thumb, again);
    if (!img) return;
    g.setTransform(k * z, 0, 0, k * z, this.view[0] * k, this.view[1] * k);
    this.figure(g, img, p, w, h);
    const at = this.grid && p.place();
    if (!at) return;
    const [a, b, c, d] = part(p), W = at.width * c, H = at.height * d, f = Math.min(w / W, h / H), left = (w - W * f) / 2 - at.width * a * f, top = (h - H * f) / 2 - at.height * b * f;
    this.lines.hidden = false;
    drawGrid(this.lines, this.view[0] + (left + at.x * f) * z, this.view[1] + (top + at.y * f) * z, ((at.k * f * z) / 100) * (SIZE / this.tall), this.tall * 100);
  }
  listen() {
    const { pane } = this, held = new Map(), place = (e) => { const r = pane.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    pane.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)), ...place(e)); }, { passive: false });
    pane.addEventListener("pointerdown", (e) => { if (e.target === this.whole) return; pane.setPointerCapture(e.pointerId); held.set(e.pointerId, place(e)); });
    pane.addEventListener("pointermove", (e) => {
      const was = held.get(e.pointerId), now = place(e);
      if (!was) return;
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
      if (other) { const a = Math.hypot(was[0] - other[0], was[1] - other[1]), b = Math.hypot(now[0] - other[0], now[1] - other[1]); if (a > 5) this.zoom(b / a, (now[0] + other[0]) / 2, (now[1] + other[1]) / 2); }
      else { this.view[0] += now[0] - was[0]; this.view[1] += now[1] - was[1]; this.draw(); }
      held.set(e.pointerId, now);
    });
    for (const n of ["pointerup", "pointercancel"]) pane.addEventListener(n, (e) => held.delete(e.pointerId));
    pane.addEventListener("dblclick", (e) => { if (this.view[2] > 1.01) this.reset(); else this.zoom(2.5, ...place(e)); });
    this.canvas.addEventListener("keydown", (e) => {
      const k = { "+": 1.25, "=": 1.25, "-": .8 }[e.key], d = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (!k && !d) return;
      e.preventDefault(); e.stopPropagation();
      if (k) this.zoom(k, pane.clientWidth / 2, pane.clientHeight / 2); else { this.view[0] += d[0]; this.view[1] += d[1]; this.draw(); }
    });
  }
}
