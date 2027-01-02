// The blockout: a rough model in plain shapes, made from the drawn views. The side view gives the outline; the front and the top view say how
// thick it is at every height and from edge to edge. No page code here.
import { figures } from "../body/views.js";

const GUESS = .06;        // how thick it is without those views, for a length of 1

/** How far what's on reaches, in every row or column of an outline, in 1 of its `long` picture points. */
function spans({ w, h, on }, rows, long) {
  const out = new Float32Array(rows ? h : w);
  for (let a = 0; a < out.length; a++) {
    let first = -1, last = -1;
    for (let b = 0; b < (rows ? w : h); b++) if (on[rows ? a * w + b : b * w + a]) { if (first < 0) first = b; last = b; }
    out[a] = first < 0 ? 0 : (last - first + 1) / long;
  }
  return out;
}
/** One half of a picture: { data, width, height }. */
function half({ data, width, height }, right) {
  const w = width >> 1, out = new Uint8ClampedArray(w * height * 4);
  for (let y = 0; y < height; y++) out.set(data.subarray((y * width + (right ? w : 0)) * 4, (y * width + (right ? w : 0) + w) * 4), y * w * 4);
  return { data: out, width: w, height };
}
const only = (picture) => figures(picture, ["one"])[0];

/**
 * side and ends: the two approved pictures as { data, width, height }; ends has the front at the left and the top at the right, or is null.
 * Gives { side: its outline, front, top: how thick, each from 0 to 1 along the side view, missing: what couldn't be read }.
 * Throws when the side view can't be cut out.
 */
export function measured(side, ends) {
  const s = only(side), out = { side: s, front: null, top: null, missing: [] };
  for (const [k, right, rows] of [["front", false, true], ["top", true, false]]) {
    if (!ends) { out.missing.push(k); continue; }
    try { const f = only(half(ends, right)); out[k] = spans(f, rows, (rows ? f.h / s.h : f.w / s.w) * Math.max(s.w, s.h)); } catch { out.missing.push(k); }
  }
  return out;
}

const CELLS = 120;
/** The blockout as a model, as read() gives one. Its longest side is 1; wide and thick make it more or less than it was drawn. */
export function blockout({ side: { w, h, on }, front, top }, { wide = 1, thick = 1 } = {}) {
  const step = Math.max(w, h) / CELLS, W = Math.max(1, Math.round(w / step)), H = Math.max(1, Math.round(h / step)), is = new Uint8Array(W * H), deep = new Float32Array(W * H);
  const from = (list, a) => list[Math.min(list.length - 1, Math.floor(a * list.length))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0, all = 0;
    for (let b = Math.floor((y * h) / H); b < ((y + 1) * h) / H; b++) for (let a = Math.floor((x * w) / W); a < ((x + 1) * w) / W; a++) if (a < w && b < h) { all++; n += on[b * w + a]; }
    if (n * 2 < all || !n) continue;
    is[y * W + x] = 1;
    const t = Math.min(front ? from(front, (y + .5) / H) : Infinity, top ? from(top, (x + .5) / W) : Infinity);
    deep[y * W + x] = Math.max(.004, Number.isFinite(t) ? t : GUESS);
  }
  // Corners of the squares. Those on the outline move towards their neighbours on it, so it isn't a staircase.
  const at = (x, y) => y * (W + 1) + x, cell = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? is[y * W + x] : 0), N = (W + 1) * (H + 1), px = new Float32Array(N), py = new Float32Array(N), pd = new Float32Array(N), near = new Map(), edges = [];
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
    let n = 0, d = 0;
    for (const [a, b] of [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]) if (cell(a, b)) { n++; d += deep[b * W + a]; }
    px[at(x, y)] = x; py[at(x, y)] = y; pd[at(x, y)] = n ? d / n : 0;
  }
  const edge = (a, b) => { edges.push([a, b]); for (const [i, j] of [[a, b], [b, a]]) { if (!near.has(i)) near.set(i, []); near.get(i).push(j); } };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cell(x, y)) {
    if (!cell(x, y - 1)) edge(at(x + 1, y), at(x, y));
    if (!cell(x, y + 1)) edge(at(x, y + 1), at(x + 1, y + 1));
    if (!cell(x - 1, y)) edge(at(x, y), at(x, y + 1));
    if (!cell(x + 1, y)) edge(at(x + 1, y + 1), at(x + 1, y));
  }
  if (!edges.length) throw new Error("The side view is empty.");
  for (let round = 0; round < 4; round++) {
    const now = [...near].map(([i, to]) => [i, (px[i] + to.reduce((a, j) => a + px[j], 0) / to.length) / 2, (py[i] + to.reduce((a, j) => a + py[j], 0) / to.length) / 2]);
    for (const [i, x, y] of now) { px[i] = x; py[i] = y; }
  }
  const p = [], idx = [], k = 1 / Math.max(W, H), face = new Map();
  // Front, back and rim have points of their own, so the edges between them stay sharp.
  const point = (i, z, which) => { const key = which + i; if (!face.has(key)) { face.set(key, p.length / 3); p.push((px[i] - W / 2) * k * wide, (H - py[i]) * k, (z * pd[i] * thick) / 2); } return face.get(key); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cell(x, y)) for (const [z, which] of [[1, "f"], [-1, "b"]]) {
    const [a, b, c, d] = [at(x, y), at(x, y + 1), at(x + 1, y + 1), at(x + 1, y)].map((i) => point(i, z, which));
    idx.push(...(z > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
  }
  for (const [a, b] of edges) { const [a1, b1, b2, a2] = [point(a, 1, "r"), point(b, 1, "r"), point(b, -1, "s"), point(a, -1, "s")]; idx.push(a1, a2, b2, a1, b2, b1); }
  const n = p.length / 3, model = { n, p: Float32Array.from(p), normal: null, uv: null, uv2: null, color: null, idx: Uint32Array.from(idx), pieces: [{ name: "", material: -1, from: 0, to: idx.length / 3 }], materials: [], textures: [], samplers: [], images: [], extensions: [], required: [] };
  return model;
}
