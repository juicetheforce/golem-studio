// From drawn views to outlines, and whether they can be one and the same body.
import { box, solve } from "./fit.js";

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
 * How far every point of a picture is from the plain background behind the figures, and how much that background varies by itself:
 * { off, noise }. Drawn backgrounds get darker toward the edges, so this finds a smooth slope of colour, first along the edges and
 * then in everything that joins them and is close to it.
 */
function backdrop(data, w, h) {
  const gap = Math.max(1, Math.round(Math.min(w, h) / 128)), W = Math.ceil(w / gap), H = Math.ceil(h / gap), all = Array.from({ length: W * H }, (_, i) => i);
  const spot = (i) => [(i % W) * gap, Math.floor(i / W) * gap], terms = (x, y) => { const u = x / w - .5, v = y / h - .5; return [1, u, v, u * u, u * v, v * v]; };
  const onEdge = (i) => i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1);
  let slope, noise = 0, use = all.filter(onEdge);
  const miss = (i) => { const [x, y] = spot(i), t = terms(x, y); return Math.max(...slope.map((c, k) => Math.abs(data[(y * w + x) * 4 + k] - c.reduce((a, n, e) => a + n * t[e], 0)))); };
  for (let round = 0; round < 5; round++) {
    const A = Array.from({ length: 6 }, () => new Float64Array(6)), b = [0, 1, 2].map(() => new Float64Array(6));
    for (const i of use) { const [x, y] = spot(i), t = terms(x, y); t.forEach((p, r) => { t.forEach((q, c) => { A[r][c] += p * q; }); for (let k = 0; k < 3; k++) b[k][r] += p * data[(y * w + x) * 4 + k]; }); }
    for (let r = 0; r < 6; r++) A[r][r] += use.length * 1e-6;
    slope = b.map((c) => solve(A.map((row) => Float64Array.from(row)), c));
    noise = middle(use.map(miss));
    const near = Uint8Array.from(all, (i) => (miss(i) < Math.max(6, noise * 4) ? 1 : 0)), { of } = pieces(near, W, H), joined = new Set(all.filter((i) => of[i] && onEdge(i)).map((i) => of[i]));
    // Twice along the edges alone, to leave out a foot or a hand that reaches one.
    const next = all.filter((i) => near[i] && (round < 2 ? onEdge(i) : joined.has(of[i])));
    if (next.length < W) break;
    use = next;
  }
  const off = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    const v = y / h - .5, line = slope.map(([a, b, c, d, e, f]) => [a + c * v + f * v * v, b + e * v, d]);
    for (let x = 0; x < w; x++, i++) {
      const u = x / w - .5;
      let most = 0;
      for (let k = 0; k < 3; k++) { const d = Math.abs(data[i * 4 + k] - line[k][0] - u * (line[k][1] + u * line[k][2])); if (d > most) most = d; }
      off[i] = most;
    }
  }
  return { off, noise };
}

/**
 * The figures in a picture on a plain background, from left to right, as outlines: [{ view, w, h, on, at: [left, top], past }].
 * past: whether it's cut off by the picture's left and right edge.
 * data: its points as red, green, blue, alpha. views: what it shows, from left to right. Throws when they can't be told apart.
 */
export function figures({ data, width: w, height: h }, views) {
  const { off, noise } = backdrop(data, w, h), is = new Uint8Array(w * h), least = Math.max(14, noise * 5);
  for (let i = 0; i < is.length; i++) is[i] = off[i] > least ? 1 : 0;
  // Spots inside a figure that happen to have the background's colour belong to it. A real gap, such as under an arm, is bigger, and
  // all of it is that colour, where light on a grey body only comes close to it.
  const gaps = pieces(is.map((v) => 1 - v), w, h), sum = new Float64Array(gaps.size.length);
  for (let i = 0; i < is.length; i++) sum[gaps.of[i]] += off[i];
  const filled = gaps.size.map((n, id) => id && (n < w * h * .0006 || (n < w * h * .006 && sum[id] / n > Math.max(4, noise * 2))));
  for (let i = 0; i < is.length; i++) if (filled[gaps.of[i]]) is[i] = 1;
  const { of, size } = pieces(is, w, h);
  const big = size.map((n, id) => [n, id]).slice(1).sort((a, b) => b[0] - a[0]).slice(0, views.length);
  if (big.length < views.length || big.at(-1)[0] < big[0][0] * .3) throw new Error(views.length > 1 ? "The figures in this picture touch each other or one is missing. Pick another try." : "No figure found on a plain background. Pick another try.");
  const found = big.map(([, id]) => {
    const b = box({ on: of.map((v) => (v === id ? 1 : 0)), w, h }), W = b[2] - b[0] + 4, H = b[3] - b[1] + 4, on = new Uint8Array(W * H);
    for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) if (of[y * w + x] === id) on[(y - b[1] + 2) * W + x - b[0] + 2] = 1;
    return { w: W, h: H, on, at: [b[0] - 2, b[1] - 2], past: [b[0] < 2, b[2] > w - 2] };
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
  // Two outlines also differ when one just stands another way. Then the same body still fits both well, and nothing is wrong.
  const unsure = (n) => odd[views.indexOf(by(n))] > FINE * .45;
  for (const [a, b, text, most] of [["left", "right", "The two sides differ from each other.", .095], ["front", "back", "The front and the back differ from each other.", .12]])
    if (!out.length && by(a) && by(b) && (unsure(a) || unsure(b)) && apart(by(a), mirrored(by(b))) > most) out.push({ view: b, text });
  return out;
}
