// The base body: one mesh and one skeleton. shapeOf() moves the skin and the joints together, so the skeleton always fits;
// Rig turns the bones. Nothing is drawn in here, so tests run the same code outside the browser.
//
// The data is made by scripts/body-data.py from MakeHuman's free (CC0) body. It is in decimetres; everything here gives metres,
// with x to the body's own left, y up and z to the front.
import * as T from "../three/three.module.js";

const V3 = T.Vector3, Q = T.Quaternion;
export const mix = (a, b, k) => a + (b - a) * k;
export const ease = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

/** Every slider: its name on the page, its range, and the body it's for when it isn't for both. */
export const SLIDERS = {
  muscle: ["Muscle", -1, 1.6], weight: ["Weight", -1, 1.6], age: ["Age", 0, 1],
  shoulders: ["Shoulder width", -1.5, 2], vshape: ["V shape", -1, 1.5], lats: ["Side muscles", -1, 1.5], twidth: ["Upper body width", -1, 1.5], tdepth: ["Upper body depth", -1, 1.5],
  ttall: ["Upper body length", -1, 1.5], ribs: ["Ribs", -1.5, 1.5], upchest: ["Front width", -1.5, 1.5],
  bsize: ["Size", -1, 2, "Woman"], bfirm: ["Firmness", -1, 1.3, "Woman"], blift: ["Height", -1.5, 1.5, "Woman"], bgap: ["Spacing", -1.5, 1.5, "Woman"], bfull: ["Upper fullness", -1, 1.5, "Woman"],
  pecs: ["Chest muscles", -1, 2, "Man"],
  waist: ["Waist", -1.5, 1.5], waistup: ["Waist height", -1, 1], belly: ["Belly size", -1, 1.5], tone: ["Belly muscles", -1, 1.5],
  hips: ["Hips", -1.5, 1.5], hipw: ["Hip width", -1, 1.5], hipd: ["Hip depth", -1, 1.5], butt: ["Butt", -1, 1.6],
  arms: ["Arm length", -1.5, 1.5], upperarm: ["Upper arms", -1, 1.5], forearm: ["Forearms", -1, 1.5], armmuscle: ["Arm muscles", -1, 1.6], hands: ["Hand size", -.5, 1],
  legs: ["Leg length", -1.5, 1.8], shins: ["Shin length", -1, 1], thigh: ["Thighs", -1, 1.5], calf: ["Calves", -1, 1.5], legmuscle: ["Leg muscles", -1, 1.6], feet: ["Foot size", -.5, 1],
  neck: ["Neck length", -1.5, 1.5], neckw: ["Neck width", -1.5, 1.5], head: ["Head size", -.6, 1], headw: ["Head width", -1, 1], headd: ["Head depth", -1, 1], chin: ["Chin", -1, 1],
};

export function load(meta, buf) {
  const n = meta.verts, m = { n, body: meta.body, tris: meta.tris, bodyTris: meta.bodyTris, bones: meta.bones, parents: meta.parents };
  m.idx = new Uint16Array(buf, meta.index, meta.tris * 3);
  m.si = new Uint8Array(buf, meta.si, n * 4);
  m.sw = new Uint16Array(buf, meta.sw, n * 4);
  m.at = Object.fromEntries(meta.bones.map((b, i) => [b, i]));
  const offset = (o) => o && { d: new Int16Array(buf, o.at, n * 3), j: o.j.flat() };
  m.who = Object.fromEntries(Object.entries(meta.bodies).map(([who, b]) => [who, {
    base: new Float32Array(buf, b.pos, n * 3), j0: b.j0.flat(),
    sliders: Object.fromEntries(Object.entries(b.sliders).map(([k, ends]) => [k, ends.map(offset)])),
    cross: Object.entries(b.cross).map(([k, four]) => [k.split("*"), four.map(offset)]),
  }]));
  m.step = meta.step;
  m.rough = { n, body: m.body, idx: m.idx, bodyTris: m.bodyTris, si: m.si, sw: m.sw };      // before the skin is made finer: enough to fit with
  return softer(denser(finer(m)));
}

/** Splits every face of the skin in four and rounds it, so a shape has enough points to hold a curve. The eyes stay as they are. */
function finer(m) {
  const n = m.body, quads = m.bodyTris / 2, edges = new Map(), faces = [], at = [], w = [], start = [0], idx = [];
  const E = [], VF = Array.from({ length: n }, () => []), VE = Array.from({ length: n }, () => []);
  const key = (a, b) => (a < b ? a * n + b : b * n + a);
  for (let f = 0; f < quads; f++) {
    const i = f * 6, q = [m.idx[i], m.idx[i + 1], m.idx[i + 2], m.idx[i + 5]];
    faces.push(q);
    q.forEach((a, k) => {
      const b = q[(k + 1) % 4];
      let e = edges.get(key(a, b));
      if (e === undefined) { e = E.length; edges.set(key(a, b), e); E.push([a, b, []]); VE[a].push(e); VE[b].push(e); }
      E[e][2].push(f);
      VF[a].push(f);
    });
  }
  const row = (o) => { for (const [k, v] of o) { at.push(k); w.push(v); } start.push(at.length); };
  const add = (o, k, v) => o.set(k, (o.get(k) || 0) + v);
  for (let v = 0; v < n; v++) {
    const o = new Map(), c = VF[v].length;
    if (VE[v].length !== c || c < 3) add(o, v, 1);
    else {
      add(o, v, (c - 3) / c);
      for (const f of VF[v]) for (const a of faces[f]) add(o, a, .25 / (c * c));
      for (const e of VE[v]) for (const a of E[e].slice(0, 2)) add(o, a, 1 / (c * c));
    }
    row(o);
  }
  for (const [a, b, f] of E) {
    const o = new Map();
    if (f.length < 2) { add(o, a, .5); add(o, b, .5); } else {
      add(o, a, .25); add(o, b, .25);
      for (const g of f) for (const c of faces[g]) add(o, c, .0625);
    }
    row(o);
  }
  for (const q of faces) row(new Map(q.map((a) => [a, .25])));
  const body = n + E.length + quads, N = body + m.n - n, mid = (a, b) => n + edges.get(key(a, b));
  faces.forEach((q, f) => q.forEach((a, k) => { const c = n + E.length + f, b = mid(a, q[(k + 1) % 4]), d = mid(q[(k + 3) % 4], a); idx.push(a, b, c, a, c, d); }));
  const bodyTris = idx.length / 3;
  for (let i = m.bodyTris * 3; i < m.tris * 3; i++) idx.push(m.idx[i] - n + body);
  for (let v = n; v < m.n; v++) row([[v, 1]]);
  const { si, sw } = weigh(N, (v, add4) => { for (let k = start[v]; k < start[v + 1]; k++) add4(at[k], w[k]); }, m);
  const fine = (p) => {
    const o = new Float32Array(N * 3);
    for (let v = 0; v < N; v++) for (let k = start[v]; k < start[v + 1]; k++) for (let z = 0; z < 3; z++) o[v * 3 + z] += p[at[k] * 3 + z] * w[k];
    return o;
  };
  return Object.assign(m, { n: N, body, idx: new Uint32Array(idx), tris: idx.length / 3, bodyTris, si, sw, fine });
}

/** The four strongest bones of every new point, from the old points it's made of. */
function weigh(N, each, m) {
  const si = new Uint8Array(N * 4), sw = new Uint16Array(N * 4), sum = new Float64Array(m.bones.length);
  for (let v = 0; v < N; v++) {
    const on = new Set();
    each(v, (from, k) => { for (let z = 0; z < 4; z++) { const x = m.sw[from * 4 + z], b = m.si[from * 4 + z]; if (x) { sum[b] += x * k; on.add(b); } } });
    const best = [...on].sort((a, b) => sum[b] - sum[a]).slice(0, 4), all = best.reduce((a, b) => a + sum[b], 0);
    best.forEach((b, z) => { si[v * 4 + z] = b; sw[v * 4 + z] = Math.round((sum[b] / all) * 65535); });
    for (const b of on) sum[b] = 0;
  }
  return { si, sw };
}

// How far apart two points of the skin may be, in millimetres on a body of average height, so muscles and bones can show under it.
const CLOSE = [[/^(pelvis|spine|clavicle|neck)/, 8], [/^(upperarm|lowerarm)/, 8.5], [/^(thigh|calf)/, 11]];
/** Splits the long edges of trunk, arms and legs until the points are close enough. Hands, feet and head have theirs close already. */
function denser(m) {
  const place = m.bones.map((b) => CLOSE.findIndex(([r]) => r.test(b)));
  for (let round = 0; round < 3; round++) {
    const n = m.body, far = new Float32Array(n);      // how long an edge at a point may be; 0: as it is
    for (let i = 0; i < n; i++) {
      const w = [0, 0, 0];
      for (let z = 0; z < 4; z++) if (place[m.si[i * 4 + z]] >= 0) w[place[m.si[i * 4 + z]]] += m.sw[i * 4 + z];
      const o = w.indexOf(Math.max(...w));
      if (w[0] + w[1] + w[2] > 32767) far[i] = CLOSE[o][1] / 100;      // in decimetres, like the data
    }
    const both = Object.values(m.who).map((b) => m.fine(b.base)), count = m.body;
    const long = (a, b) => far[a] > 0 && far[b] > 0 && both.some((p) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > Math.max(far[a], far[b]));
    split(m, long);
    if (m.body === count) break;
  }
  // Small forms need more: [centimetres from the middle, height from the hip joint (0) to the neck (1), how far around it in centimetres, millimetres between points].
  const { base, j0 } = m.who.Man, J = (b, z) => j0[m.at[b] * 3 + z], y0 = J("thigh_l", 1), tall = J("neck_01", 1) - y0, wide = J("upperarm_l", 0) / .158;
  const spots = [[NIPPLE[0], NIPPLE[1], 3.6, 2], [0, .229, 2.4, 2.4]].map(([x, y, around, close]) => [(x / 100) * wide, y0 + y * tall, around / 10, close / 100]);
  for (let round = 0; round < 3; round++) {
    const p = m.fine(base), front = J("spine_03", 2), count = m.body, limit = new Float32Array(count);
    for (let i = 0; i < count; i++) for (const [x, y, around, close] of spots) if (p[i * 3 + 2] > front && Math.hypot(Math.abs(p[i * 3]) - x, p[i * 3 + 1] - y) < around) limit[i] = close;
    split(m, (a, b) => { const most = limit[a] || limit[b]; return most > 0 && Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > most; });
    if (m.body === count) break;
  }
  return m;
}
/** Where a man's nipples are: centimetres from the middle, and how high from the hip joint (0) to the bottom of the neck (1). */
export const NIPPLE = [10.4, .69];
/** Puts a point on every edge that asks for one. It lies on the curve the skin has there, so a split face gets round and not flat. */
function split(m, long) {
  const n = m.body, I = m.idx;
  const ends = [], ids = new Map(), key = (a, b) => (a < b ? a * n + b : b * n + a), idx = [];
  for (let i = 0; i < m.bodyTris * 3; i += 3) for (let k = 0; k < 3; k++) {
    const a = I[i + k], b = I[i + ((k + 1) % 3)];
    if (ids.has(key(a, b))) continue;
    if (long(a, b)) { ids.set(key(a, b), n + ends.length); ends.push([a, b]); }
  }
  if (!ends.length) return m;
  for (let i = 0; i < m.bodyTris * 3; i += 3) {
    let t = [I[i], I[i + 1], I[i + 2]], e = t.map((a, k) => ids.get(key(a, t[(k + 1) % 3])));
    const split = e.filter((x) => x !== undefined).length;
    if (!split) idx.push(...t);
    else if (split === 3) idx.push(t[0], e[0], e[2], e[0], t[1], e[1], e[2], e[1], t[2], e[0], e[1], e[2]);
    else {      // next to a split face: join up with its halved edges
      while (split === 1 ? e[0] === undefined : e[2] !== undefined) { t = [t[1], t[2], t[0]]; e = [e[1], e[2], e[0]]; }
      if (split === 1) idx.push(t[0], e[0], t[2], e[0], t[1], t[2]); else idx.push(e[0], t[1], e[1], t[0], e[0], e[1], t[0], e[1], t[2]);
    }
  }
  const body = n + ends.length, N = body + m.n - n, bodyTris = idx.length / 3, first = m.fine;
  // Only the faces around the halved edges say how the skin curves there.
  const touched = new Uint8Array(n), by = [];
  for (const [a, b] of ends) touched[a] = touched[b] = 1;
  for (let i = 0; i < m.bodyTris * 3; i += 3) if (touched[I[i]] || touched[I[i + 1]] || touched[I[i + 2]]) by.push(I[i], I[i + 1], I[i + 2]);
  const old = { idx: Uint32Array.from(by), tris: by.length / 3 };
  for (let i = m.bodyTris * 3; i < m.tris * 3; i++) idx.push(I[i] - n + body);
  const { si, sw } = weigh(N, (v, add4) => { if (v < n) add4(v, 1); else if (v < body) ends[v - n].forEach((a) => add4(a, .5)); else add4(v - body + n, 1); }, m);
  const fine = (p) => {
    const f = first(p), o = new Float32Array(N * 3);
    o.set(f.subarray(0, n * 3));
    o.set(f.subarray(n * 3), body * 3);
    const out = normals(old, f);
    ends.forEach(([a, b], q) => {
      const x = f[b * 3] - f[a * 3], y = f[b * 3 + 1] - f[a * 3 + 1], z = f[b * 3 + 2] - f[a * 3 + 2], limit = Math.hypot(x, y, z) * .8;
      const A = Math.max(-limit, Math.min(limit, x * out[a * 3] + y * out[a * 3 + 1] + z * out[a * 3 + 2])), B = -Math.max(-limit, Math.min(limit, x * out[b * 3] + y * out[b * 3 + 1] + z * out[b * 3 + 2]));
      for (let k = 0; k < 3; k++) o[(n + q) * 3 + k] = (f[a * 3 + k] + f[b * 3 + k]) / 2 - (A * out[a * 3 + k] + B * out[b * 3 + k]) / 8;
    });
    return o;
  };
  return Object.assign(m, { n: N, body, idx: new Uint32Array(idx), tris: idx.length / 3, bodyTris, si, sw, fine });
}

/** The neighbours of every skin point, one list after the other: those of point i are to[from[i]] up to to[from[i + 1]]. */
export function around(m) {
  if (m.around) return m.around;
  const n = m.body, I = m.idx, end = m.bodyTris * 3, from = new Uint32Array(n + 1), to = new Uint32Array(end), at = new Uint32Array(n);
  for (let i = 0; i < end; i++) from[I[i] + 1] += 1;
  for (let i = 0; i < n; i++) from[i + 1] += from[i];
  // The skin is closed, so the next corner in each face around a point is each of its neighbours, once.
  for (let i = 0; i < end; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k]; to[from[a] + at[a]++] = I[i + ((k + 1) % 3)]; }
  return (m.around = { from, to });
}
/** Evens out a number that each of these skin points has, by `much` of the way to its neighbours' mean, `times` over. */
export function even(m, v, times, much = .5, list = null) {
  const { from, to } = around(m), n = list ? list.length : m.body, next = new Float32Array(n);
  for (let t = 0; t < times; t++) {
    for (let k = 0; k < n; k++) { const i = list ? list[k] : k, a = from[i], b = from[i + 1]; let sum = 0; for (let q = a; q < b; q++) sum += v[to[q]]; next[k] = b > a ? v[i] + (sum / (b - a) - v[i]) * much : v[i]; }
    for (let k = 0; k < n; k++) v[list ? list[k] : k] = next[k];
  }
  return v;
}
/** The base body's elbows go from one bone to the next within two centimetres, which creases the skin. This makes it a gentle change. */
function softer(m) {
  for (const h of ["l", "r"]) {
    const a = m.at["upperarm_" + h], b = m.at["lowerarm_" + h], low = new Float32Array(m.body), list = [], past = m.bones.map((_, i) => { for (let k = i; k >= 0; k = m.parents[k]) if (k === b) return true; return false; });
    for (let i = 0; i < m.body; i++) {
      let both = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) { if (past[m.si[k]]) low[i] += m.sw[k] / 65535; if (m.si[k] === a || m.si[k] === b) both += m.sw[k]; }
      if (both > 65000) list.push(i);
    }
    even(m, low, 30, .6, list);
    for (const i of list) { const w = Math.round(Math.min(1, Math.max(0, low[i])) * 65535); m.si.set([a, b, 0, 0], i * 4); m.sw.set([65535 - w, w, 0, 0], i * 4); }
  }
  return m;
}

const pos = (x) => Math.max(0, x);
/** What each offset of a body counts for with these sliders: [[offset, how much], …]. */
export function parts(own, sliders) {
  const list = [], v = (k) => sliders[k] || 0;
  for (const [k, [more, less]] of Object.entries(own.sliders)) {
    const x = v(k);
    if (x) list.push(x > 0 || !less ? [more, x] : [less, -x]);
  }
  for (const [[a, b], four] of own.cross) {
    const A = [pos(v(a)), pos(-v(a))], B = [pos(v(b)), pos(-v(b))];
    four.forEach((o, i) => { const k = A[i >> 1] * B[i & 1]; if (k) list.push([o, k]); });
  }
  return list;
}

/** The points as the data has them, in decimetres, and the joints: first where each bone starts, then where it ends. */
export function raw(m, who, sliders) {
  const own = m.who[who], p = Float32Array.from(own.base), j = Float32Array.from(own.j0), n = p.length / 3;
  for (const [o, k] of parts(own, sliders)) {
    const s = k * m.step;
    for (let z = 0; z < 3; z++) for (let i = 0, a = z * n; i < n; i++, a++) p[i * 3 + z] += o.d[a] * s;
    for (let i = 0; i < j.length; i++) j[i] += o.j[i] * k;
  }
  return { p, j };
}

/** A body for these sliders, standing on the ground, `tall` metres from its soles to the top of its head. */
export function shapeOf(m, who, sliders, tall = 1.75) {
  const { p: q, j } = raw(m, who, sliders);
  return { ...stood(m, m.fine(q), j, m.body, tall), tall };
}
export function stood(m, p, j, body, tall) {
  let low = 1e9, high = -1e9;
  for (let i = 1; i < body * 3; i += 3) { low = Math.min(low, p[i]); high = Math.max(high, p[i]); }
  const k = tall / (high - low), N = m.bones.length;
  for (const a of [p, j]) for (let i = 0; i < a.length; i += 3) { a[i] *= k; a[i + 1] = (a[i + 1] - low) * k; a[i + 2] *= k; }
  const joint = (i) => new V3(j[i * 3], j[i * 3 + 1], j[i * 3 + 2]);
  const head = m.bones.map((_, i) => joint(i));
  head[0].set(0, 0, 0);
  return { p, head, tail: m.bones.map((_, i) => joint(N + i)), k, low };
}

export function normals(m, p) {
  const N = new Float32Array(p.length), I = m.idx;
  for (let i = 0; i < m.tris * 3; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2];
    const x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
    for (const v of [a, b, c]) { N[v] += x; N[v + 1] += y; N[v + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}

const AXES = { x: new V3(1, 0, 0), y: new V3(0, 1, 0), z: new V3(0, 0, 1) };
export const turn = (axis, degrees) => new Q().setFromAxisAngle(AXES[axis], (degrees * Math.PI) / 180);

/** Turns bones. q is how a bone is turned from rest against the one before it, w against the world. */
export class Rig {
  constructor(m, s) {
    this.m = m;
    this.s = s;
    this.q = m.bones.map(() => new Q());
    this.w = m.bones.map(() => new Q());
    this.move = new V3();
  }

  set(bone, q) { this.q[this.m.at[bone]].copy(q); return this; }

  world() { this.m.parents.forEach((p, i) => { this.w[i].copy(this.q[i]); if (p >= 0) this.w[i].premultiply(this.w[p]); }); return this; }

  local() { this.m.parents.forEach((p, i) => { this.q[i].copy(this.w[i]); if (p >= 0) this.q[i].premultiply(this.w[p].clone().invert()); }); return this; }

  /** Where every joint is now. */
  places() {
    const out = [];
    this.m.parents.forEach((p, i) => { out.push(p >= 0 ? this.s.head[i].clone().sub(this.s.head[p]).applyQuaternion(this.w[p]).add(out[p]) : this.s.head[i].clone().add(this.move)); });
    return out;
  }
}

/** What every bone does to a point at rest. The helper bones come from helpers.js. */
export function plainly(m, s, r) {
  r.world();
  const at = r.places();
  return m.bones.map((_, i) => carry(r.w[i], s.head[i], at[i]));
}
/** Turns by q (and grows by k) around a place at rest, which ends up at `to`. */
export const carry = (q, from, to, k = 1) => new T.Matrix4().compose(to.clone().sub(from.clone().multiplyScalar(k).applyQuaternion(q)), q, new V3(k, k, k));

/** The skin as the bones carry it. si, sw: the bones of each point and how much each counts, as many as there are. `only`: just these points. */
export function skin(p, si, sw, M, n, out = new Float32Array(n * 3), only = null) {
  const e = M.map((x) => x.elements), count = only ? only.length : n, wide = (si.length / p.length) * 3;
  for (let k = 0; k < count; k++) {
    const i = only ? only[k] : k, x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    let a = 0, b = 0, c = 0;
    for (let f = i * wide; f < (i + 1) * wide; f++) {
      const w = sw[f] / 65535;
      if (!w) continue;
      const q = e[si[f]];
      a += w * (q[0] * x + q[4] * y + q[8] * z + q[12]);
      b += w * (q[1] * x + q[5] * y + q[9] * z + q[13]);
      c += w * (q[2] * x + q[6] * y + q[10] * z + q[14]);
    }
    out[k * 3] = a; out[k * 3 + 1] = b; out[k * 3 + 2] = c;
  }
  return out;
}
