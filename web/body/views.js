// From drawn views to outlines, and whether they can be one and the same body.
import { box } from "./fit.js";

const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
/** Numbers every joined-up piece of `is` (1 or 0 per picture point): { of: piece per point, from 1; size: points per piece }. */
function pieces(is, w, h) {
  const of = new Int32Array(w * h), size = [0], stack = [];
  for (let s = 0; s < is.length; s++) {
    if (!is[s] || of[s]) continue;
    const id = size.length;
    let n = 0;
    of[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      n++;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < is.length && is[j] && !of[j]) { of[j] = id; stack.push(j); }
    }
    size.push(n);
  }
  return { of, size };
}

/**
 * The figures in a picture on a plain background, from left to right, as outlines: [{ view, w, h, on, at: [left, top] }].
 * data: its points as red, green, blue, alpha. views: what it shows, from left to right. Throws when they can't be told apart.
 */
export function figures({ data, width: w, height: h }, views) {
  const rim = [[], [], []], deep = Math.max(2, Math.round(Math.min(w, h) * .008));
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += y < deep || y >= h - deep ? 3 : w - 1) for (let k = 0; k < 3; k++) rim[k].push(data[(y * w + x) * 4 + k]);
  const plain = rim.map((l) => middle([...l])), far = (i) => Math.max(...plain.map((c, k) => Math.abs(data[i * 4 + k] - c)));
  const noise = middle(rim[0].map((v) => Math.abs(v - plain[0]))), is = new Uint8Array(w * h), least = Math.max(16, noise * 5);
  for (let i = 0; i < is.length; i++) is[i] = far(i) > least ? 1 : 0;
  // Spots inside a figure that happen to have the background's colour belong to it. A real gap, such as under an arm, is bigger.
  const gaps = pieces(is.map((v) => 1 - v), w, h);
  for (let i = 0; i < is.length; i++) if (gaps.of[i] && gaps.size[gaps.of[i]] < w * h * .0006) is[i] = 1;
  const { of, size } = pieces(is, w, h);
  const big = size.map((n, id) => [n, id]).slice(1).sort((a, b) => b[0] - a[0]).slice(0, views.length);
  if (big.length < views.length || big.at(-1)[0] < big[0][0] * .3) throw new Error(views.length > 1 ? "The figures in this picture touch each other or one is missing. Pick another try." : "No figure found on a plain background. Pick another try.");
  const found = big.map(([, id]) => {
    const b = box({ on: of.map((v) => (v === id ? 1 : 0)), w, h }), W = b[2] - b[0] + 4, H = b[3] - b[1] + 4, on = new Uint8Array(W * H);
    for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) if (of[y * w + x] === id) on[(y - b[1] + 2) * W + x - b[0] + 2] = 1;
    return { w: W, h: H, on, at: [b[0] - 2, b[1] - 2] };
  }).sort((a, b) => a.at[0] + a.w / 2 - b.at[0] - b.w / 2);
  return found.map((f, i) => ({ view: views[i], ...f }));
}

/** An outline the other way round. */
export function mirrored(v) {
  const on = new Uint8Array(v.on.length);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) on[y * v.w + x] = v.on[y * v.w + v.w - 1 - x];
  return { ...v, on };
}

/** The share of two outlines that only one of them covers, both at the same height and laid on each other as well as they go. */
export function apart(a, b) {
  const H = 260, small = (v) => {
    const [l, t, r, e] = box(v), k = (e - t) / H, w = Math.ceil((r - l) / k), rows = [];
    for (let y = 0; y < H; y++) { const row = new Uint8Array(w); for (let x = 0; x < w; x++) row[x] = v.on[Math.min(v.h - 1, Math.floor(t + (y + .5) * k)) * v.w + Math.min(v.w - 1, Math.floor(l + (x + .5) * k))]; rows.push(row); }
    return rows;
  };
  const A = small(a), B = small(b), wa = A[0].length, wb = B[0].length;
  let best = 1;
  for (let s = -Math.round(H * .12) + Math.round((wa - wb) / 2), end = s + Math.round(H * .24); s <= end; s++) {
    let odd = 0, all = 0;
    for (let y = 0; y < H; y++) for (let x = Math.min(0, s); x < Math.max(wa, wb + s); x++) { const p = A[y][x] || 0, q = B[y][x - s] || 0; if (p || q) { all++; if (p !== q) odd++; } }
    best = Math.min(best, odd / all);
  }
  return best;
}

export const NAMES = { front: "front", back: "back", left: "left side", right: "right side" };
// How much of a view may not fit the one body that fits them all best. Good drawn views come to 4 to 6 in 100, a view of another
// body to 8 or more. (Bloodlathe, which builds characters from views, gave the idea: github.com/Sstobo/bloodlathe, MIT.)
const FINE = .065;
/**
 * What's wrong with the views, in plain words; nothing when all is well. views: the outlines; odd: for each of them, the part that
 * doesn't fit the body found for them. Gives [{ view, text }], the worst first.
 */
export function strangers(views, odd) {
  const list = views.map((v, i) => [v, odd[i]]).filter(([, o]) => o > FINE).sort((a, b) => b[1] - a[1]), by = (n) => views.find((v) => v.view === n);
  const worst = list.length && (list.length === 1 || list[0][1] > list[1][1] * 1.25) ? list.slice(0, 1) : list;
  const out = worst.map(([v, o]) => ({ view: v.view, odd: o, text: `The ${NAMES[v.view]} doesn't match the other views.` }));
  for (const [a, b, text, most] of [["left", "right", "The two sides differ from each other.", .095], ["front", "back", "The front and the back differ from each other.", .12]])
    if (!out.length && by(a) && by(b) && apart(by(a), mirrored(by(b))) > most) out.push({ view: b, text });
  return out;
}
