// A weapon or prop, from the file it came in to the shape the person gives it. Nothing in the file is changed: what the person
// does is kept as a short list (see `plain`), and the shape is made from both, every time it's needed. No page code here.
//
// Places are kept in the model's own space: the file's, moved so that its middle is at 0 and made 1 from corner to corner.
// `turn` stands that upright, and `k` is how many metres 1 of it is.

/** What is kept of a model. ops: how it was split up, in order. shape: part → its sliders ("all" for the whole). grabs: what was pulled by hand. */
export const plain = (file, name) => ({ file, name, turn: [0, 0, 0, 1], lean: 0, k: 1, ops: [], parts: [], shape: {}, grabs: [], soft: .02 });
export const MAX_PARTS = 24;
/** The sliders of a part: from, to and where they begin. Those that stretch are powers of 2. */
export const SLIDERS = { long: [-2, 2, 0], wide: [-2, 2, 0], thick: [-4.5, 2, 0], size: [-2, 2, 0], bend: [-1, 1, 0], angle: [-90, 90, 0] };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const at = (p, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];

// --- turning ------------------------------------------------------------------------------------------------

/** Turns are four numbers, [x, y, z, w]. a after b. */
export const after = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
export const about = (axis, degrees) => { const h = (degrees * Math.PI) / 360, s = Math.sin(h); return [...unit(axis).map((v) => v * s), Math.cos(h)]; };
/** As nine numbers: where x, y and z go, one after another. */
export function matrix([x, y, z, w]) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
}
export const turned = (M, [x, y, z]) => [0, 1, 2].map((i) => M[i] * x + M[3 + i] * y + M[6 + i] * z);
export const turnedBack = (M, v) => [0, 1, 2].map((i) => dot(M.slice(i * 3, i * 3 + 3), v));
/** The turn that brings three axes at right angles onto x, y and z. */
function onto(X, Y, Z) {
  const m = [[X[0], X[1], X[2]], [Y[0], Y[1], Y[2]], [Z[0], Z[1], Z[2]]], t = m[0][0] + m[1][1] + m[2][2];
  let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
  else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
  else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s]; }
  return q;
}
/** The turn of a model with its lean, which is about the axis that points at you. */
export const standing = (b) => after(about([0, 0, 1], b.lean || 0), b.turn);

/** The axes along which something lies, longest spread first, from its covariance. */
function axes(C) {
  const a = C.map((r) => [...r]), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let round = 0; round < 24; round++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(a[i][j]) < 1e-14) continue;
    const t = (a[j][j] - a[i][i]) / (2 * a[i][j]), q = Math.sign(t || 1) / (Math.abs(t) + Math.hypot(t, 1)), c = 1 / Math.hypot(q, 1), s = q * c;
    for (let k = 0; k < 3; k++) { const x = a[k][i], y = a[k][j]; a[k][i] = c * x - s * y; a[k][j] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[i][k], y = a[j][k]; a[i][k] = c * x - s * y; a[j][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = V[k][i], y = V[k][j]; V[k][i] = c * x - s * y; V[k][j] = s * x + c * y; }
  }
  return [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]).map((i) => unit([V[0][i], V[1][i], V[2][i]]));
}

// --- the model as it came -----------------------------------------------------------------------------------

/** Numbers every place where points lie on each other, and with normals every smooth spot: points of one place whose normals agree. */
function joined(p, n, normal) {
  const size = 2 ** Math.ceil(Math.log2(n * 2 + 2)), table = new Int32Array(size).fill(-1), place = new Int32Array(n), first = [], K = 1e5, near = (v) => Math.round(v * K);
  for (let i = 0; i < n; i++) {
    const x = near(p[i * 3]), y = near(p[i * 3 + 1]), z = near(p[i * 3 + 2]);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    for (h %= size; ; h = (h + 1) % size) {
      const c = table[h];
      if (c < 0) { table[h] = first.length; place[i] = first.length; first.push(i); break; }
      const f = first[c] * 3;
      if (near(p[f]) === x && near(p[f + 1]) === y && near(p[f + 2]) === z) { place[i] = c; break; }
    }
  }
  const smooth = new Int32Array(n), next = new Int32Array(n).fill(-1), last = new Int32Array(first.length).fill(-1);
  for (let i = 0; i < n; i++) {
    smooth[i] = i;
    if (!normal) continue;
    const [x, y, z] = unit(at(normal, i));
    for (let j = last[place[i]]; j >= 0; j = next[j]) { const q = unit(at(normal, j)); if (q[0] * x + q[1] * y + q[2] * z > .9) { smooth[i] = smooth[j]; break; } }
    if (smooth[i] === i) { next[i] = last[place[i]]; last[place[i]] = i; }
  }
  return { place, places: first.length, smooth };
}

/** Gets a model that was read ready for everything below. Adds u: its points in its own space, mid: the middle of each triangle there, area, unit: the file's units in 1. */
export function ready(model) {
  const { n, p, idx } = model, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], t = idx.length / 3;
  for (const v of idx) for (let z = 0; z < 3; z++) { lo[z] = Math.min(lo[z], p[v * 3 + z]); hi[z] = Math.max(hi[z], p[v * 3 + z]); }
  const long = Math.hypot(...minus(hi, lo)) || 1, middle = lo.map((v, z) => (v + hi[z]) / 2), u = new Float32Array(n * 3), mid = new Float32Array(t * 3), area = new Float32Array(t);
  for (let i = 0; i < n * 3; i++) u[i] = (p[i] - middle[i % 3]) / long;
  for (let i = 0; i < t; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => at(u, idx[i * 3 + k]));
    for (let z = 0; z < 3; z++) mid[i * 3 + z] = (a[z] + b[z] + c[z]) / 3;
    area[i] = Math.hypot(...cross(minus(b, a), minus(c, a))) / 2;
  }
  return Object.assign(model, { u, mid, area, unit: long, tris: t, ...joined(u, n, model.normal) });
}

/** Smooth normals for the points where they are now, sharp where the file had them sharp. */
export function normals({ n, idx, smooth }, p) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const v of [idx[i], idx[i + 1], idx[i + 2]]) { const s = smooth[v] * 3; out[s] += x; out[s + 1] += y; out[s + 2] += z; }
  }
  for (let i = 0; i < n; i++) if (smooth[i] === i) { const k = i * 3, l = Math.hypot(out[k], out[k + 1], out[k + 2]); if (l) { out[k] /= l; out[k + 1] /= l; out[k + 2] /= l; } else out[k + 1] = 1; }
  for (let i = 0; i < n; i++) if (smooth[i] !== i) { const s = smooth[i] * 3; out[i * 3] = out[s]; out[i * 3 + 1] = out[s + 1]; out[i * 3 + 2] = out[s + 2]; }
  return out;
}

/** What a model looks like from the side it's widest: a grid of 1 and 0, as high as its longest side. */
export function outline({ u, mid, tris }, M, size = 48) {
  const q = new Float32Array(tris * 2), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < tris; i++) { const v = turned(M, at(mid, i)); for (const z of [0, 1]) { q[i * 2 + z] = v[z]; lo[z] = Math.min(lo[z], v[z]); hi[z] = Math.max(hi[z], v[z]); } }
  const k = (size - 1) / (Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1), out = new Uint8Array(size * size), put = (x, y) => { out[Math.round((hi[1] - y) * k + (size - 1 - (hi[1] - lo[1]) * k) / 2) * size + Math.round((x - lo[0]) * k + (size - 1 - (hi[0] - lo[0]) * k) / 2)] = 1; };
  for (let i = 0; i < tris; i++) put(q[i * 2], q[i * 2 + 1]);
  return out;
}

/**
 * The turn that stands a model up: something long with its length up and its flat side towards you, anything else as the file has it.
 * drawn: the outline of the side view, as outline() gives it, to tell which end is up. Without one, the end that's wider is.
 */
export function upright(model, drawn = null) {
  const { mid, area, tris } = model, C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], m = [0, 0, 0];
  let all = 0;
  for (let i = 0; i < tris; i++) { all += area[i]; for (let z = 0; z < 3; z++) m[z] += mid[i * 3 + z] * area[i]; }
  for (let z = 0; z < 3; z++) m[z] /= all || 1;
  for (let i = 0; i < tris; i++) { const d = minus(at(mid, i), m); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b] * area[i]; }
  const ends = (X) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < tris; i++) { const v = at(mid, i); X.forEach((x, z) => { const d = dot(x, v); lo[z] = Math.min(lo[z], d); hi[z] = Math.max(hi[z], d); }); } return lo.map((v, z) => hi[z] - v); };
  const own = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], lying = axes(C), a = ends(own), b = ends(lying);
  // The file's own axes, unless the model lies askew in it.
  let X = b[0] * b[1] * b[2] < a[0] * a[1] * a[2] * .8 ? lying : own;
  const e = X === own ? a : b, order = [0, 1, 2].sort((i, j) => e[j] - e[i]);
  if (e[order[0]] < e[order[1]] * 1.3) { if (X === own) return [0, 0, 0, 1]; X = own; return [0, 0, 0, 1]; }
  const Y = X[order[0]], Z = X[order[2]], W = cross(Y, Z), ways = [[W, Y, Z], [W.map((v) => -v), Y.map((v) => -v), Z], [W.map((v) => -v), Y, Z.map((v) => -v)], [W, Y.map((v) => -v), Z.map((v) => -v)]].map((w) => onto(...w));
  const score = (turn) => {
    const M = matrix(turn);
    if (drawn) { const o = outline(model, M); let both = 0, either = 0; for (let i = 0; i < o.length; i++) { both += o[i] & drawn[i]; either += o[i] | drawn[i]; } return both / either; }
    let up = 0, down = 0, over = 0, under = 0;
    for (let i = 0; i < tris; i++) { const v = turned(M, at(mid, i)), far = Math.abs(v[0]) * area[i]; if (v[1] > 0) { up += far; over += area[i]; } else { down += far; under += area[i]; } }
    return up / (over || 1) - down / (under || 1) + turn[3] ** 2 * 1e-3;
  };
  return ways.map((w) => [score(w), w]).reduce((x, y) => (y[0] > x[0] + 1e-9 ? y : x))[1].map((v) => Math.round(v * 1e6) / 1e6);
}

// --- parts ----------------------------------------------------------------------------------------------------

/** The parts a file comes with: its meshes, or what has a material of its own, if that makes sense of it. */
export function firstParts({ pieces, tris }) {
  const names = new Set(pieces.map((q) => q.name)), key = (q) => (names.size > 1 ? q.name : q.material), all = [...new Set(pieces.map(key))];
  if (all.length < 2 || all.length > 12) return { parts: [{ id: 1, name: "Whole model" }], label: new Uint8Array(tris).fill(1) };
  const label = new Uint8Array(tris);
  for (const q of pieces) label.fill(all.indexOf(key(q)) + 1, q.from, q.to);
  return { parts: all.map((k, i) => ({ id: i + 1, name: names.size > 1 && k ? String(k).slice(0, 30) : `Part ${i + 1}` })), label };
}

/** How much of each part there is, and where: { count, c: its middle, X: its axes, e: how long it is along them }. */
function measure({ mid, area }, label, id) {
  const m = [0, 0, 0], C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let count = 0, all = 0;
  for (let i = 0; i < label.length; i++) if (label[i] === id) { count++; all += area[i]; for (let z = 0; z < 3; z++) m[z] += mid[i * 3 + z] * area[i]; }
  if (!count) return null;
  for (let z = 0; z < 3; z++) m[z] /= all || 1;
  for (let i = 0; i < label.length; i++) if (label[i] === id) { const x = mid[i * 3] - m[0], y = mid[i * 3 + 1] - m[1], z = mid[i * 3 + 2] - m[2], a = area[i]; C[0][0] += x * x * a; C[0][1] += x * y * a; C[0][2] += x * z * a; C[1][1] += y * y * a; C[1][2] += y * z * a; C[2][2] += z * z * a; }
  C[1][0] = C[0][1]; C[2][0] = C[0][2]; C[2][1] = C[1][2];
  const lo = [9, 9, 9], hi = [-9, -9, -9], X = axes(C).map((v) => { const big = [0, 1, 2].reduce((a, b) => (Math.abs(v[b]) > Math.abs(v[a]) + 1e-6 ? b : a)); return v[big] < 0 ? v.map((w) => -w) : v; });
  for (let i = 0; i < label.length; i++) if (label[i] === id) { const v = at(mid, i); X.forEach((x, z) => { const d = dot(x, v); lo[z] = Math.min(lo[z], d); hi[z] = Math.max(hi[z], d); }); }
  return { count, c: m, X, lo, e: hi.map((v, z) => v - lo[z]) };
}

/** The pieces of a part that hang together by themselves: a number per triangle of it, and how many triangles each has. */
function loose({ idx, place, places }, label, id) {
  const up = Int32Array.from({ length: places }, (_, i) => i), top = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t < label.length; t++) if (label[t] === id) { const a = top(place[idx[t * 3]]), b = top(place[idx[t * 3 + 1]]), c = top(place[idx[t * 3 + 2]]); up[b] = a; up[top(c)] = a; }
  const of = new Int32Array(label.length).fill(-1), size = new Map();
  for (let t = 0; t < label.length; t++) if (label[t] === id) { of[t] = top(place[idx[t * 3]]); size.set(of[t], (size.get(of[t]) || 0) + 1); }
  return { of, size };
}
/** The pieces that are big enough to be parts, biggest first. */
export function bigLoose(model, label, id) {
  const { of, size } = loose(model, label, id);
  let all = 0;
  for (const v of size.values()) all += v;
  return { of, big: [...size].filter(([, v]) => v >= Math.max(20, all * .004)).sort((a, b) => b[1] - a[1]).map(([k]) => k) };
}

/**
 * After a straight cut, what hangs past it goes with what it hangs on: the tip of a curved blade that reaches down beside the shaft is still the
 * blade. Of each side the piece that reaches furthest along the cut's way stays; others that touch the other side go there.
 */
function tidy(model, label, { part, to, axis }) {
  const { idx, place, places, mid } = model;
  for (const [id, other] of [[part, to], [to, part]]) {
    const { of, size } = loose(model, label, id);
    if (size.size < 2) continue;
    const ends = new Map([...size.keys()].map((k) => [k, [Infinity, -Infinity]])), touched = new Uint8Array(places), go = new Set();
    for (let t = 0; t < label.length; t++) {
      if (label[t] === other) for (let c = t * 3; c < t * 3 + 3; c++) touched[place[idx[c]]] = 1;
      if (of[t] >= 0) { const e = ends.get(of[t]), d = dot(axis, at(mid, t)); e[0] = Math.min(e[0], d); e[1] = Math.max(e[1], d); }
    }
    const main = [...ends].reduce((a, b) => (b[1][1] - b[1][0] > a[1][1] - a[1][0] ? b : a))[0];
    for (let t = 0; t < label.length; t++) if (of[t] >= 0 && of[t] !== main && [0, 1, 2].some((c) => touched[place[idx[t * 3 + c]]])) go.add(of[t]);
    if (go.size) for (let t = 0; t < label.length; t++) if (go.has(of[t])) label[t] = other;
  }
}

/** One step of splitting up, done to `label` itself. */
function step(model, label, op) {
  const { mid } = model;
  if (op.do === "cut") {
    const [x, y, z] = op.axis;
    for (let t = 0; t < label.length; t++) if (label[t] === op.part && mid[t * 3] * x + mid[t * 3 + 1] * y + mid[t * 3 + 2] * z > op.at) label[t] = op.to;
    tidy(model, label, op);
  } else if (op.do === "paint") {
    const r = op.r * op.r, lo = [0, 1, 2].map((z) => Math.min(...op.at.map((p) => p[z])) - op.r), hi = [0, 1, 2].map((z) => Math.max(...op.at.map((p) => p[z])) + op.r);
    for (let t = 0; t < label.length; t++) {
      const x = mid[t * 3], y = mid[t * 3 + 1], z = mid[t * 3 + 2];
      if (label[t] === op.to || x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) continue;
      for (const [a, b, c] of op.at) if ((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 < r) { label[t] = op.to; break; }
    }
  } else if (op.do === "join") { for (let t = 0; t < label.length; t++) if (label[t] === op.part) label[t] = op.to; }
  else if (op.do === "loose") {
    // The biggest stays this part, the next ones become parts, and crumbs go with the nearest of them.
    const { of, big } = bigLoose(model, label, op.part), ids = new Map(big.slice(0, op.to.length + 1).map((k, i) => [k, i ? op.to[i - 1] : op.part])), c = new Map(), n = new Map();
    for (let t = 0; t < label.length; t++) if (of[t] >= 0) { const v = c.get(of[t]) || [0, 0, 0]; for (let z = 0; z < 3; z++) v[z] += mid[t * 3 + z]; c.set(of[t], v); n.set(of[t], (n.get(of[t]) || 0) + 1); }
    for (const [k, v] of c) c.set(k, v.map((x) => x / n.get(k)));
    const some = [];
    for (let t = 0; t < label.length; t++) if (ids.has(of[t]) && t % 7 === 0) some.push(t);
    for (const k of c.keys()) if (!ids.has(k)) { let near = Infinity, best = op.part; for (const t of some) { const d = Math.hypot(...minus(at(mid, t), c.get(k))); if (d < near) { near = d; best = ids.get(of[t]); } } ids.set(k, best); }
    for (let t = 0; t < label.length; t++) if (of[t] >= 0) label[t] = ids.get(of[t]);
  }
}
const done = new WeakMap();       // model → { ops, label }, so that one more step doesn't start from the beginning
/** Which part each triangle belongs to after these steps. Not to be written in. trying: a last step that isn't kept yet, such as a cut while its slider moves. */
export function labels(model, ops, trying = null) {
  if (trying) { const label = labels(model, ops).slice(); step(model, label, trying); return label; }
  const was = done.get(model), on = was && was.ops.length <= ops.length && was.ops.every((o, i) => o === ops[i] || JSON.stringify(o) === JSON.stringify(ops[i]));
  if (on && was.ops.length === ops.length) return was.label;
  const label = on ? was.label.slice() : (model.first ??= firstParts(model)).label.slice();
  for (const op of ops.slice(on ? was.ops.length : 0)) step(model, label, op);
  done.set(model, { ops, label });
  return label;
}

/** How the parts hang together: id → { count, c, X, e, J: where it's joined, up: the part it's joined to, or null }, the one everything hangs on first. */
function tree(model, label, parts) {
  const { idx, place, places, mid } = model, all = new Map();
  for (const { id } of parts) { const m = measure(model, label, id); if (m) all.set(id, m); }
  const mask = new Uint32Array(places), bit = new Map([...all.keys()].map((id, i) => [id, i])), ids = [...all.keys()];
  for (let t = 0; t < label.length; t++) { const b = 1 << bit.get(label[t]); for (let c = t * 3; c < t * 3 + 3; c++) mask[place[idx[c]]] |= b; }
  const seam = [], seen = new Uint8Array(places), links = new Map(), key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
  for (let i = 0; i < idx.length; i++) {
    const v = place[idx[i]], m = mask[v];
    if (seen[v] || !(m & (m - 1))) continue;
    seen[v] = 1;
    const on = ids.filter((_, k) => m & (1 << k)), p = at(model.u, idx[i]);
    seam.push({ v, p, on });
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) { const k = key(on[a], on[b]), l = links.get(k) || { n: 0, p: [0, 0, 0] }; l.n++; l.p = plus(l.p, p); links.set(k, l); }
  }
  for (const l of links.values()) l.p = l.p.map((v) => v / l.n);
  const root = ids.reduce((a, b) => (all.get(b).e[0] > all.get(a).e[0] ? b : a), ids[0]), order = [], left = new Set(ids);
  const hang = (id, up, J) => { Object.assign(all.get(id), { up, J }); left.delete(id); order.push(id); };
  if (ids.length) hang(root, null, all.get(root).c);
  let some = null;
  while (left.size) {
    let best = null;
    for (const a of order) for (const b of left) { const l = links.get(key(a, b)); if (l && (!best || l.n > best.n)) best = { n: l.n, a, b, p: l.p }; }
    if (!best) {
      // Parts that only touch, or float: joined where they come nearest.
      some ??= new Map(ids.map((id) => { const out = [], every = Math.max(1, Math.floor(all.get(id).count / 300)); let k = 0; for (let t = 0; t < label.length; t++) if (label[t] === id && k++ % every === 0) out.push(at(mid, t)); return [id, out]; }));
      let near = Infinity;
      for (const a of order) for (const b of left) for (const p of some.get(a)) for (const q of some.get(b)) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < near) { near = d; best = { a, b, p: plus(p, minus(q, p), .5) }; } }
    }
    hang(best.b, best.a, best.p);
  }
  return { all, order, seam };
}

/** Near a seam a point follows both parts, so nothing tears: [point, its part, how much, …], for the points where that is more than one. */
function blend({ n, u, place }, own, { seam }, soft) {
  const r = Math.max(soft, 1e-4), cells = new Map(), key = (x, y, z) => x * 73856093 + y * 19349663 + z * 83492791, cell = (v) => Math.floor(v / r), out = new Map();
  // One of many seam points that lie close together is enough, but the seam itself is in whole.
  const few = new Map(), fine = r / 5;
  for (const s of seam) { const k = s.p.map((v) => Math.floor(v / fine)).join() + "|" + s.on.join(); if (!few.has(k)) few.set(k, s); }
  for (const s of few.values()) { const k = key(...s.p.map(cell)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s); }
  const exact = new Map(seam.map((s) => [s.v, s.on]));
  if (!cells.size) return out;
  for (let i = 0; i < n; i++) {
    if (!own[i]) continue;
    const p = at(u, i), c = p.map(cell);
    let w = null;
    for (const id of exact.get(place[i]) || []) (w ??= new Map()).set(id, 1);
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const s of cells.get(key(c[0] + x, c[1] + y, c[2] + z)) || []) {
      const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) / r;
      if (d >= 1) continue;
      const f = (1 - d) ** 2 * (1 + 2 * d);
      for (const id of s.on) { w ??= new Map(); if ((w.get(id) || 0) < f) w.set(id, f); }
    }
    if (!w) continue;
    w.set(own[i], 1);
    if (w.size > 1) { let sum = 0; for (const f of w.values()) sum += f; out.set(i, [...w].map(([id, f]) => [id, f / sum])); }
  }
  return out;
}

/** Which part a point belongs to: that of one of its triangles. */
function owners({ n, idx }, label) { const own = new Uint8Array(n); for (let t = 0; t < label.length; t++) own[idx[t * 3]] = own[idx[t * 3 + 1]] = own[idx[t * 3 + 2]] = label[t]; return own; }

// --- the shape it's given ---------------------------------------------------------------------------------------

/** What the sliders of a part do to a place: along its own axes, from where it's joined. Gives a function, and how vectors turn. */
function moved(part, s = {}, shift = [0, 0, 0]) {
  const { X: [L, W, H], J, c, e } = part, all = 2 ** (s.size || 0), round = isRound(part), k = [2 ** (s.long || 0) * all, 2 ** (round ? s.thick || 0 : s.wide || 0) * all, 2 ** (s.thick || 0) * all], way = dot(minus(c, J), L) < 0 ? -1 : 1, a = ((s.angle || 0) * way * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), bend = (s.bend || 0) / (e[0] || 1);
  return ([x, y, z]) => {
    x -= J[0]; y -= J[1]; z -= J[2];
    const l0 = x * L[0] + y * L[1] + z * L[2], l = l0 * k[0], w = (x * W[0] + y * W[1] + z * W[2]) * k[1], h = (x * H[0] + y * H[1] + z * H[2]) * k[2] + bend * l0 * l0 * k[0], a1 = l * C - w * S, b1 = l * S + w * C;
    return [0, 1, 2].map((i) => J[i] + shift[i] + a1 * L[i] + b1 * W[i] + h * H[i]);
  };
}
/** Whether a part is about as thick as it's wide, such as a shaft. Then one slider does for both. */
export const isRound = ({ e }) => e[1] < e[2] * 1.5;

/** Makes the shape of a model, and remembers what doesn't change from one slider to the next. */
export class Shaper {
  constructor(model) { this.model = model; }
  /** What the parts are, for b: see tree(). */
  parts(b) {
    const label = labels(this.model, b.ops);
    if (this.label !== label) { this.label = label; this.tree = tree(this.model, label, b.parts); this.own = owners(this.model, label); this.soft = null; }
    return this.tree;
  }
  /**
   * { p: the points in metres, standing on the ground, size: [wide, high, thick] in metres, M: how it's turned, z: how much bigger it is each way, move: [x, y, z] }.
   * The last three are what turns a place of the model's own space into one on the ground, for what is pulled by hand.
   */
  build(b) {
    const { model } = this, { n, u } = model, { all, order } = this.parts(b), s = b.shape || {}, q = new Float32Array(u), still = !order.some((id) => s[id] && Object.values(s[id]).some(Boolean));
    if (!still) {
      if (this.soft !== b.soft) { this.soft = b.soft; this.near = blend(model, this.own, this.tree, b.soft); }
      const f = new Map();
      for (const id of order) { const part = all.get(id), up = f.get(part.up); f.set(id, moved(part, s[id], up ? minus(up(part.J), part.J) : [0, 0, 0])); }
      const list = []; for (const [id, g] of f) list[id] = g;
      for (let i = 0; i < n; i++) {
        if (!this.own[i]) continue;
        const w = this.near.get(i), p = at(u, i);
        if (!w) { const v = list[this.own[i]](p); q[i * 3] = v[0]; q[i * 3 + 1] = v[1]; q[i * 3 + 2] = v[2]; continue; }
        let x = 0, y = 0, z = 0;
        for (const [id, f1] of w) { const v = list[id](p); x += v[0] * f1; y += v[1] * f1; z += v[2] * f1; }
        q[i * 3] = x; q[i * 3 + 1] = y; q[i * 3 + 2] = z;
      }
    }
    for (const g of b.grabs) for (let i = 0; i < n; i++) {
      const d = ((u[i * 3] - g.at[0]) ** 2 + (u[i * 3 + 1] - g.at[1]) ** 2 + (u[i * 3 + 2] - g.at[2]) ** 2) / (g.r * g.r);
      if (d < 1) { const f = (1 - d) ** 2; q[i * 3] += g.by[0] * f; q[i * 3 + 1] += g.by[1] * f; q[i * 3 + 2] += g.by[2] * f; }
    }
    const M = matrix(standing(b)), a = s.all || {}, z = [a.wide || 0, a.long || 0, a.thick || 0].map((v) => 2 ** v * b.k), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], own = this.own;
    for (let i = 0; i < n; i++) {
      const x = q[i * 3], y = q[i * 3 + 1], w = q[i * 3 + 2];
      for (let c = 0; c < 3; c++) { const v = (M[c] * x + M[3 + c] * y + M[6 + c] * w) * z[c]; q[i * 3 + c] = v; if (own[i]) { if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    }
    const move = [-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2];
    for (let i = 0; i < n * 3; i++) q[i] += move[i % 3];
    return { p: q, size: hi.map((v, c) => v - lo[c]), M, z, move };
  }
}
/** A way on the ground, such as how far the pointer went, in the model's own space. */
export const inside = ({ M, z }, v) => turnedBack(M, v.map((x, c) => x / z[c]));
/** How long it is: its longest side. */
export const longest = (size) => Math.max(...size);
