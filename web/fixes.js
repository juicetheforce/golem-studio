// Small fixes to a picture that need no model: lifting a part and putting it down somewhere else, taking a part
// from another try, and measuring the figures on a plain background. Only canvases in, canvases out.
import { strokes } from "./view.js";

const blank = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const pen = (c) => c.getContext("2d", { willReadFrequently: true });

/** An image as a canvas, at its own size or `width` wide. */
export function canvasOf(img, width = img.naturalWidth || img.width) {
  const k = width / (img.naturalWidth || img.width), c = blank(width, (img.naturalHeight || img.height) * k), g = pen(c);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export const fileOf = (canvas) => new Promise((done, failed) => canvas.toBlob((b) => (b ? done(new File([b], "picture.png", { type: "image/png" })) : failed(new Error("The picture couldn't be saved."))), "image/png"));

/** The plain colour behind the figures: the middle value of the pixels along the top and the upper sides. */
export function background(c) {
  const g = pen(c), all = [g.getImageData(0, 2, c.width, 1).data, g.getImageData(2, 0, 1, Math.round(c.height / 2)).data, g.getImageData(c.width - 3, 0, 1, Math.round(c.height / 2)).data];
  return [0, 1, 2].map((i) => {
    const v = all.flatMap((d) => Array.from({ length: d.length / 4 }, (_, n) => d[n * 4 + i])).sort((a, b) => a - b);
    return v[v.length >> 1];
  });
}
const far = (d, i, [r, g, b]) => Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b));

/** Where the figure is in each of `count` equal columns, as [left, top, right, bottom] in parts of the width. Null for an empty one. */
export function figures(img, count) {
  const c = canvasOf(img, 512), g = pen(c), sky = background(c), { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data;
  return Array.from({ length: count }, (_, n) => {
    const from = Math.round((n * w) / count), to = Math.round(((n + 1) * w) / count), box = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = from; x < to; x++) if (far(d, (y * w + x) * 4, sky) > 34) { row += 1; box[0] = Math.min(box[0], x); box[2] = Math.max(box[2], x + 1); }
      if (row > 1) { box[1] = Math.min(box[1], y); box[3] = Math.max(box[3], y + 1); }
    }
    return box[3] < 0 ? null : box.map((v) => v / w);
  });
}

/** By how many per cent the figures differ in height, or null if one can't be measured. */
export function heightGap(img, count) {
  const all = figures(img, count);
  if (count < 2 || all.includes(null)) return null;
  const tall = all.map((b) => b[3] - b[1]);
  return Math.round((1000 * (Math.max(...tall) - Math.min(...tall))) / Math.max(...tall)) / 10;
}

/**
 * Lift what's inside a loop off a picture. `loop`: points in parts of the width. Gives { cut, hole, x, y, turn, size, flat }:
 * the part without the plain background around it, the picture without the part (its place filled with the background's colour),
 * the middle of the part in pixels, and whether that filling is all it needs. Null if there's nothing in the loop.
 */
export function lift(img, loop) {
  const base = canvasOf(img), W = base.width, H = base.height, pts = loop.map(([x, y]) => [x * W, y * W]);
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
  const w = Math.min(W, Math.ceil(Math.max(...pts.map((p) => p[0])))) - x0, h = Math.min(H, Math.ceil(Math.max(...pts.map((p) => p[1])))) - y0;
  if (w < 4 || h < 4) return null;
  const inside = blank(w, h), g = pen(inside), sky = background(base);
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0)));
  g.closePath(); g.clip();
  g.drawImage(base, -x0, -y0);
  const all = g.getImageData(0, 0, w, h), d = all.data;
  const within = Uint8Array.from({ length: w * h }, (_, n) => d[n * 4 + 3]);      // the loop as drawn: `d` changes below
  let l = w, t = h, r = -1, b = -1, edge = 0, cutEdge = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const n = i / 4, was = within[n], a = Math.max(0, Math.min(255, (far(d, i, sky) - 10) * 14)), x = n % w, y = (n - x) / w;
    // Along the loop itself: does it cut through the figure, or run over plain background?
    if (was < 255 || !x || !y || x === w - 1 || y === h - 1 || !within[n - 1] || !within[n + 1] || !within[n - w] || !within[n + w]) { edge += 1; if (a > 127) cutEdge += 1; }
    d[i + 3] = Math.min(was, a);
    if (a > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  }
  if (r - l < 2 || b - t < 2) return null;
  g.resetTransform();
  const whole = blank(w, h); pen(whole).putImageData(all, 0, 0);
  const cut = blank(r - l + 1, b - t + 1); pen(cut).drawImage(whole, -l, -t);
  // Its shape, a little wider so no rim stays behind, in the background's colour.
  const shape = blank(w + 8, h + 8), s = pen(shape);
  for (let i = 0; i < 12; i++) s.drawImage(whole, 4 + 3 * Math.cos((i * Math.PI) / 6), 4 + 3 * Math.sin((i * Math.PI) / 6));
  s.globalCompositeOperation = "source-in"; s.fillStyle = `rgb(${sky})`; s.fillRect(0, 0, shape.width, shape.height);
  const hole = canvasOf(base); pen(hole).drawImage(shape, x0 - 4, y0 - 4);
  return { cut, hole, shape, at: [x0 - 4, y0 - 4], x: x0 + l + cut.width / 2, y: y0 + t + cut.height / 2, turn: 0, size: 1, flat: cutEdge < Math.max(6, edge * 0.02) };
}

/** Draw a lifted part where it is now. */
export function drop(g, f) {
  g.save();
  g.translate(f.x, f.y); g.rotate(f.turn); g.scale(f.size, f.size);
  g.imageSmoothingQuality = "high";
  g.drawImage(f.cut, -f.cut.width / 2, -f.cut.height / 2);
  g.restore();
}

/** The picture with the part put down, and, where a model still has to fill the gap, a mark for that: { m, b } as in view.js. */
export function putDown(f) {
  const done = canvasOf(f.hole), W = done.width;
  drop(pen(done), f);
  if (f.flat) return { done, gap: null };
  // The gap, without what now lies over it.
  const gap = blank(f.shape.width, f.shape.height), g = pen(gap);
  for (let i = 0; i < 12; i++) g.drawImage(f.shape, 5 * Math.cos((i * Math.PI) / 6), 5 * Math.sin((i * Math.PI) / 6));
  g.globalCompositeOperation = "source-in";        // a mark has to be black: that's what the mask is made of
  g.fillRect(0, 0, gap.width, gap.height);
  g.globalCompositeOperation = "destination-out";
  g.translate(-f.at[0], -f.at[1]);
  drop(g, f);
  return { done, gap: { m: gap, b: [f.at[0] / W, f.at[1] / W, gap.width / W, gap.height / W] } };
}

/** `img` with the painted part taken from `other`, a picture of the same size, with a soft edge. */
export function takeOver(img, other, marks) {
  const base = canvasOf(img), { width: W, height: H } = base, hard = blank(W, H), h = pen(hard), soft = blank(W, H), s = pen(soft);
  h.setTransform(W, 0, 0, W, 0, 0);
  strokes(h, marks);
  s.filter = `blur(${Math.max(1, W / 340)}px)`; s.drawImage(hard, 0, 0); s.filter = "none";
  s.globalCompositeOperation = "source-in"; s.drawImage(other, 0, 0, W, H);
  pen(base).drawImage(soft, 0, 0);
  return base;
}

/** The picture with view `i` of `count` mirrored in its place, so that figure faces the other way. */
export function turned(img, i, count) {
  const c = canvasOf(img), g = pen(c), { width: W, height: H } = c, x = Math.round((i * W) / count), w = Math.round(((i + 1) * W) / count) - x, old = canvasOf(img);
  g.translate(2 * x + w, 0); g.scale(-1, 1);
  g.drawImage(old, x, 0, w, H, x, 0, w, H);
  return c;
}

/** The picture with a rectangle emptied to the plain background. */
export function emptied(img, [x, y, w, h]) {
  const c = canvasOf(img), g = pen(c), W = c.width;
  g.fillStyle = `rgb(${background(c)})`;
  g.fillRect(Math.floor(x * W), Math.floor(y * W), Math.ceil(w * W), Math.ceil(h * W));
  return c;
}

/** A rectangle as a mark, for "all of this view". */
export function block([x, y, w, h]) {
  const m = blank(8, 8), g = pen(m);
  g.fillRect(0, 0, 8, 8);
  return { m, b: [x, y, w, h] };
}
