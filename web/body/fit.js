// The first pass: finds the sliders, and then the points, that make a base body fill the outlines of the drawn views. It works like
// a person would: lay the body over the drawing, see where the outline is off, and move what gets it closer, over and over.
//
// A view is { view: "front" | "back" | "left" | "right", w, h, on: Uint8Array } where `on` is 1 inside the figure. Seen from the
// front the body's own left is on the right; "left" is the body's own left side, facing the left edge of the picture.
import { Vector3 } from "../three/three.module.js";
import { WIDE, matrices } from "./helpers.js";
import { SLIDERS, parts, plainly, raw, shapeOf, skin } from "./mesh.js";
import { posed } from "./pose.js";
import * as P from "./points.js";

const STEP = .05;      // how far a slider is moved to see what it does
const joint = (j, i) => new Vector3(j[i * 3], j[i * 3 + 1], j[i * 3 + 2]);
/** Where a point of the body is in a view: across (to the right), from x and z. */
const ACROSS = { front: [1, 0], back: [-1, 0], left: [0, -1], right: [0, 1] };

/** What a mesh covers, as a picture of `w` × `h`. at: [across, down] per point. */
export function cover(at, idx, tris, w, h, on = new Uint8Array(w * h)) {
  for (let i = 0; i < tris * 3; i += 3) {
    const a = idx[i] * 2, b = idx[i + 1] * 2, c = idx[i + 2] * 2;
    const ax = at[a], ay = at[a + 1], bx = at[b], by = at[b + 1], cx = at[c], cy = at[c + 1];
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), low = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - .5));
    for (let y = top; y <= low; y++) {
      const v = y + .5;
      let from = 1e9, to = -1e9;
      const cut = (x0, y0, x1, y1) => { if (y0 <= v !== y1 <= v) { const x = x0 + ((v - y0) / (y1 - y0)) * (x1 - x0); if (x < from) from = x; if (x > to) to = x; } };
      cut(ax, ay, bx, by); cut(bx, by, cx, cy); cut(cx, cy, ax, ay);
      for (let x = Math.max(0, Math.ceil(from - .5)); x <= Math.min(w - 1, Math.floor(to - .5)); x++) on[y * w + x] = 1;
    }
  }
  return on;
}

/** The box around what's on: [left, top, right, bottom], the last two just past it. */
export function box({ on, w, h }) {
  let l = w, t = h, r = 0, b = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[y * w + x]) { if (x < l) l = x; if (x >= r) r = x + 1; if (y < t) t = y; b = y + 1; }
  return r ? [l, t, r, b] : null;
}

// What a view's own pose can do, in degrees: the drawn figures never stand in quite the same way.
const FLAT = [["arm", "l"], ["arm", "r"], ["elbow", "l"], ["elbow", "r"], ["leg", "l"], ["leg", "r"], ["elbowx"]], SIDE = [["armx"], ["elbowx"], ["legx"], ["kneex"], ["lean"], ["neckx"]];
const LOOSE = { arm: 20, elbow: 10, leg: 5, armx: 16, elbowx: 25, legx: 5, kneex: 4, lean: 4, neckx: 8 };
const keys = (view) => (/front|back/.test(view) ? FLAT : SIDE).map((k) => k.join("_"));
const USUAL = { elbowx: -30 };      // figures are drawn in an A-pose, with straighter elbows than the base body's. An arm in front of the body has no outline to tell.
export { posed };

/** Solves A x = b for a symmetric A with a full diagonal (Cholesky). Both are overwritten. */
export function solve(A, b) {
  const n = b.length;
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < j; k++) A[j][j] -= A[j][k] ** 2;
    A[j][j] = Math.sqrt(Math.max(A[j][j], 1e-12));
    for (let i = j + 1; i < n; i++) { let v = A[i][j]; for (let k = 0; k < j; k++) v -= A[i][k] * A[j][k]; A[i][j] = v / A[j][j]; }
  }
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[k][i] * b[k]; b[i] /= A[i][i]; }
  return b;
}

/** The skin points that make the outline of a posed body in a view, with the way out there. at: [across, down] in picture points. */
function rim(at, pos, idx, tris, n, view, w, h) {
  const [ax, az] = ACROSS[view], on = cover(at, idx, tris, w, h), faces = new Uint8Array(n), N = new Float32Array(n * 2);
  for (let i = 0; i < tris * 3; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2], x1 = at[b * 2] - at[a * 2], y1 = at[b * 2 + 1] - at[a * 2 + 1], x2 = at[c * 2] - at[a * 2], y2 = at[c * 2 + 1] - at[a * 2 + 1];
    const side = x1 * y2 - y1 * x2 > 0 ? 1 : 2, p = pos, u = [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]], v = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    for (const q of [a, b, c]) { faces[q] |= side; N[q * 2] += nx * ax + nz * az; N[q * 2 + 1] -= ny; }
  }
  const list = [];
  for (let i = 0; i < n; i++) {
    if (faces[i] !== 3) continue;
    const l = Math.hypot(N[i * 2], N[i * 2 + 1]);
    if (!l) continue;
    const nx = N[i * 2] / l, ny = N[i * 2 + 1] / l, x = Math.floor(at[i * 2] + nx * 2.2), y = Math.floor(at[i * 2 + 1] + ny * 2.2);
    if (x < 0 || y < 0 || x >= w || y >= h || !on[y * w + x]) list.push([i, nx, ny]);
  }
  return { list, on };
}
/** Whether a place is where the picture's edge cuts the figure off. Nobody knows how it goes on there. */
const beyond = ({ w, past }, x) => !!past && ((past[0] && x < 5) || (past[1] && x > w - 5));
/** Whether what's drawn beside the neck can be hair, which would make the neck too thick: anywhere but at the throat. d: how far out it is. */
const mayBeHair = (v, nx, d) => d > 0 && nx * ACROSS[v.view][1] < .3;
/** How far the drawn outline is from a place, along (nx, ny): more than 0 when it lies further out. null: none within `far`. */
function gap({ on, w, h }, x, y, nx, ny, far) {
  const is = (d) => { const X = Math.floor(x + nx * d), Y = Math.floor(y + ny * d); return X >= 0 && Y >= 0 && X < w && Y < h && on[Y * w + X] === 1; };
  const inside = is(0), step = inside ? .5 : -.5;
  for (let d = step; Math.abs(d) <= far; d += step) if (is(d) !== inside) return d - step / 2;
  return null;
}

const ARMS = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/;
/** The triangles that are on an arm, or those that aren't. on: whether a point is on one. */
const onArms = (idx, tris, on, want) => { const out = []; for (let i = 0; i < tris * 3; i += 3) if ((on(idx[i]) && on(idx[i + 1]) && on(idx[i + 2])) === want) out.push(idx[i], idx[i + 1], idx[i + 2]); return Uint32Array.from(out); };
const ENDS = /^(hand|thumb|index|middle|ring|pinky|foot|ball)/;
/** The share of a drawn figure and the body laid over it that only one of them covers. Hands and feet don't count: no two drawings hold them alike. */
function oddity(v, on, at, n, isEnd) {
  const out = new Uint8Array(on.length), r = Math.round(v.tall * .02);
  for (let i = 0; i < n; i++) {
    if (!isEnd(i)) continue;
    const X = Math.round(at[i * 2]), Y = Math.round(at[i * 2 + 1]);
    for (let y = Math.max(0, Y - r); y <= Math.min(v.h - 1, Y + r); y += 2) for (let x = Math.max(0, X - r); x <= Math.min(v.w - 1, X + r); x++) { out[y * v.w + x] = 1; if (y + 1 < v.h) out[(y + 1) * v.w + x] = 1; }
  }
  let odd = 0, all = 0;
  for (let i = 0; i < on.length; i++) { if (out[i]) continue; if (on[i] || v.on[i]) all++; if (on[i] !== v.on[i]) odd++; }
  return odd / all;
}
/** The middle of what's on in one column. */
function tipOf({ on, w, h }, x) {
  let sum = 0, n = 0;
  for (let y = 0; y < h; y++) if (on[y * w + x]) { sum += y + .5; n++; }
  return [x + .5, sum / n];
}

// Sliders the outlines say nothing about stay as they are.
const LEFT_ALONE = ["age", "bfirm", "chin", "tone", "pecs"];
const SMALL = { feet: .25, hands: .15, head: .2, headw: .3, headd: .3, shins: .3, weight: .7, muscle: .6, shoulders: .8, legs: .8 };      // how far a slider usually goes
const settings = (who) => Object.keys(SLIDERS).filter((k) => !LEFT_ALONE.includes(k) && (!SLIDERS[k][3] || SLIDERS[k][3] === who));

/**
 * Fits a body to the views. start: sliders to begin from; keep: sliders that stay as they are given. Gives { sliders, views, off }:
 * each view with its pose, place and size, `off`, how far its outline is off on average in parts of the body's height, and `odd`, the
 * part of the drawing and the body together that only one of them covers.
 */
export function fit(m, who, views, { start = {}, keep = {}, rounds = 14 } = {}) {
  const own = m.who[who], rough = m.rough, names = settings(who).filter((k) => !(k in keep)), x = { ...Object.fromEntries(names.map((k) => [k, 0])), ...start, ...keep };
  const first = raw(m, who, x), heightOf = (p) => { let a = 1e9, b = -1e9; for (let i = 1; i < rough.body * 3; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return b - a; };
  const seen = views.map((v) => {
    const b = box(v), scale = (b[3] - b[1]) / heightOf(first.p);
    return { ...v, b, tall: b[3] - b[1], scale, begin: scale, dx: 0, dy: 0, pose: Object.fromEntries(keys(v.view).map((k) => [k, USUAL[k] || 0])) };
  });
  for (const v of seen) { let sum = 0, n = 0; for (let y = v.b[1]; y < v.b[1] + v.tall * .5; y++) for (let q = v.b[0]; q < v.b[2]; q++) if (v.on[y * v.w + q]) { sum += q; n++; } v.cx = sum / n; }

  const hand = m.bones.map((b) => /^(hand|thumb|index|middle|ring|pinky)/.test(b)), ends = m.bones.map((b) => ENDS.test(b)), neck = m.bones.map((b) => /^neck/.test(b)), isArm = (i) => ARMS.test(m.bones[rough.si[i * 4]]);
  const arms = onArms(rough.idx, rough.bodyTris, isArm, true), trunk = onArms(rough.idx, rough.bodyTris, isArm, false);
  for (const v of seen) v.tips = /front|back/.test(v.view) ? [[-1, tipOf(v, v.b[0])], [1, tipOf(v, v.b[2] - 1)]].filter(([way, [, y]]) => !v.past?.[way < 0 ? 0 : 1] && y > v.b[1] + v.tall * .25 && y < v.b[1] + v.tall * .7) : [];

  const bodyOf = (p, j) => ({ p, head: m.bones.map((_, i) => joint(j, i)) });
  const draw = (v, q, n) => {      // posed points to the picture
    const [ax, az] = ACROSS[v.view], at = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { at[i * 2] = v.cx + v.dx + v.scale * (q[i * 3] * ax + q[i * 3 + 2] * az - v.mid); at[i * 2 + 1] = v.b[3] + v.dy - v.scale * (q[i * 3 + 1] - v.low); }
    return at;
  };
  /**
   * Where to begin in a side view: how the arms are held, and how far the body is to one side, whatever covers the drawing best. An arm
   * held out in front puts the middle of a figure too far forward, and a fit that begins there makes the belly grow into the drawn arm.
   */
  const reach = (v, s) => {
    let least = 1e9, found;
    const put = (pose) => draw(v, skin(p, rough.si, rough.sw, plainly(m, s, posed(m, s, pose)), rough.body), rough.body), rest = cover(put(v.pose), trunk, trunk.length / 3, v.w, v.h);
    const top = Math.round(v.b[1] + v.tall * .12), low = Math.round(v.b[1] + v.tall * .65), step = v.tall * .01;
    for (const armx of [-20, -10, 0, 10, 20]) for (const elbowx of [-45, -30, -15, 0, 15]) {
      const pose = { ...v.pose, armx, elbowx }, on = cover(put(pose), arms, arms.length / 3, v.w, v.h, rest.slice());
      for (let way = -8; way <= 8; way++) {
        const aside = Math.round(way * step);
        let odd = 0;
        for (let y = top; y < low; y += 3) for (let x = 0; x < v.w; x += 2) { const q = x - aside; if ((q >= 0 && q < v.w ? on[y * v.w + q] : 0) !== v.on[y * v.w + x]) odd++; }
        if (odd < least) { least = odd; found = [pose, aside]; }
      }
    }
    v.pose = found[0]; v.usual = { ...found[0] }; v.cx += found[1];
  };
  let p, j;
  for (let round = 0; round < rounds; round++) {
    ({ p, j } = raw(m, who, x));
    const s = bodyOf(p, j), far = round < 4 ? .07 : round < 8 ? .04 : .025, list = [];
    const all = names.length + seen.reduce((a, v) => a + keys(v.view).length + 3, 0), A = Array.from({ length: all }, () => new Float64Array(all)), g = new Float64Array(all);
    let first = names.length;
    for (const v of seen) {
      const pose = keys(v.view);
      let M = plainly(m, s, posed(m, s, v.pose)), q = skin(p, rough.si, rough.sw, M, rough.body);
      if (v.low === undefined) { v.low = 1e9; for (let i = 1; i < q.length; i += 3) v.low = Math.min(v.low, q[i]); const [ax, az] = ACROSS[v.view]; v.mid = s.head[m.at.spine_03].x * ax + s.head[m.at.spine_03].z * az; if (ACROSS[v.view][1]) { reach(v, s); M = plainly(m, s, posed(m, s, v.pose)); q = skin(p, rough.si, rough.sw, M, rough.body); } }
      const at = draw(v, q, rough.body), { list: edge } = rim(at, q, rough.idx, rough.bodyTris, rough.body, v.view, v.w, v.h);
      const hits = [];      // [skin point, the way to move it, how far, how much it counts]
      for (const [e, [i, nx, ny]] of edge.entries()) { if (e % 3 !== round % 3 || beyond(v, at[i * 2])) continue; const d = gap(v, at[i * 2], at[i * 2 + 1], nx, ny, far * v.tall); if (d !== null) hits.push([i, nx, ny, d / v.tall, hand[rough.si[i * 4]] ? (round < 9 ? 0 : .2) : neck[rough.si[i * 4]] && mayBeHair(v, nx, d) ? .1 : 1]); }
      for (const [way, [X, Y]] of v.tips) {      // the finger tips say where an arm ends, which its outline alone doesn't
        let tip = 0;
        for (let i = 0; i < rough.body; i++) if (at[i * 2] * way > at[tip * 2] * way) tip = i;
        if (hand[rough.si[tip * 4]]) hits.push([tip, 1, 0, (X - at[tip * 2]) / v.tall, 12], [tip, 0, 1, (Y - at[tip * 2 + 1]) / v.tall, 12]);
      }
      const only = Int32Array.from(hits, (e) => e[0]), cols = [], [ax, az] = ACROSS[v.view], unit = v.scale / v.tall;
      const column = (q2, step) => Float64Array.from(hits, ([i, nx, ny], k) => (unit * ((q2[k * 3] - q[i * 3]) * ax * nx + (q2[k * 3 + 2] - q[i * 3 + 2]) * az * nx - (q2[k * 3 + 1] - q[i * 3 + 1]) * ny)) / step);
      for (const [c, k] of names.entries()) cols.push([c, column(nudged(k, v, only), STEP)]);
      pose.forEach((k, c) => cols.push([first + c, column(skin(p, rough.si, rough.sw, plainly(m, s, posed(m, s, { ...v.pose, [k]: v.pose[k] + 1 })), 0, new Float32Array(only.length * 3), only), 1)]));
      const c0 = first + pose.length;
      cols.push([c0, Float64Array.from(hits, ([, nx]) => nx)], [c0 + 1, Float64Array.from(hits, ([, , ny]) => ny)]);
      cols.push([c0 + 2, Float64Array.from(hits, ([i, nx, ny]) => ((at[i * 2] - v.cx - v.dx) * nx + (at[i * 2 + 1] - v.b[3] - v.dy) * ny) / v.tall)]);
      const give = 30 / Math.max(30, hits.length), tight = far * .45;      // every view counts the same, and what's far off counts less: hair, a hem, a mistake
      for (const [k, [, , , d, much]] of hits.entries()) {
        const w = (much * give / .002 ** 2) / (1 + (d / (much > 1 ? .1 : tight)) ** 2) ** 2;
        for (const [a, ca] of cols) { const t = ca[k] * w; if (!t) continue; g[a] += t * d; for (const [b, cb] of cols) { if (b > a) break; A[a][b] += t * cb[k]; } }
      }
      list.push([v, pose, first]);
      first += pose.length + 3;
    }
    // What's usual: small settings, and a pose like the one asked for.
    const calm = (i, now, usual) => { A[i][i] += 1 / usual ** 2; g[i] -= now / usual ** 2; };
    names.forEach((k, i) => calm(i, x[k] - (start[k] || 0), (SMALL[k] ?? .5)));
    for (const [v, pose, at] of list) {
      pose.forEach((k, i) => calm(at + i, v.pose[k] - ((v.usual || USUAL)[k] || 0), LOOSE[k.split("_")[0]]));
      calm(at + pose.length, v.dx / v.tall, .02); calm(at + pose.length + 1, v.dy / v.tall, .2); calm(at + pose.length + 2, v.scale / v.begin - 1, .2);
    }
    const d = solve(A, g);
    names.forEach((k, i) => { x[k] = Math.min(SLIDERS[k][2], Math.max(SLIDERS[k][1], x[k] + d[i])); });
    for (const [v, pose, at] of list) {
      pose.forEach((k, i) => { v.pose[k] += Math.min(12, Math.max(-12, d[at + i])); });
      v.dx += d[at + pose.length] * v.tall; v.dy += d[at + pose.length + 1] * v.tall; v.scale *= 1 + Math.min(.05, Math.max(-.05, d[at + pose.length + 2]));
    }
  }
  ({ p, j } = raw(m, who, x));
  const s = bodyOf(p, j);
  for (const v of seen) {      // how well it fits: how far the outline is off, and which part of the drawing and the body together don't overlap
    const q = skin(p, rough.si, rough.sw, plainly(m, s, posed(m, s, v.pose)), rough.body), at = draw(v, q, rough.body), { list, on } = rim(at, q, rough.idx, rough.bodyTris, rough.body, v.view, v.w, v.h);
    let sum = 0, n = 0;
    for (const [i, nx, ny] of list) { if (hand[rough.si[i * 4]] || beyond(v, at[i * 2])) continue; sum += Math.min(.06, Math.abs(gap(v, at[i * 2], at[i * 2 + 1], nx, ny, .06 * v.tall) ?? .06 * v.tall) / v.tall); n++; }
    const odd = oddity(v, on, at, rough.body, (i) => ends[rough.si[i * 4]]);
    Object.assign(v, { off: sum / n, odd });
  }
  const sliders = Object.fromEntries(Object.entries(x).filter(([, v]) => Math.abs(v) >= .01).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  return { sliders, views: seen, off: seen.reduce((a, v) => a + v.off, 0) / seen.length };

  /** The seen points with one slider a little further, posed. */
  function nudged(k, v, only) {
    const now = parts(own, { ...x }), next = parts(own, { ...x, [k]: x[k] + STEP }), change = new Map();
    for (const [o, a] of next) change.set(o, a);
    for (const [o, a] of now) change.set(o, (change.get(o) || 0) - a);
    const n = rough.n, near = new Float32Array(only.length * 3), j2 = Float32Array.from(j);
    only.forEach((i, e) => { for (let z = 0; z < 3; z++) near[e * 3 + z] = p[i * 3 + z]; });
    for (const [o, a] of change) {
      if (!a) continue;
      only.forEach((i, e) => { for (let z = 0; z < 3; z++) near[e * 3 + z] += o.d[z * n + i] * a * m.step; });
      for (let i = 0; i < j2.length; i++) j2[i] += o.j[i] * a;
    }
    const s = bodyOf(p, j2), M = plainly(m, s, posed(m, s, v.pose)).map((a) => a.elements), out = new Float32Array(only.length * 3);
    only.forEach((i, e) => {
      const X = near[e * 3], Y = near[e * 3 + 1], Z = near[e * 3 + 2];
      for (let f = 0; f < 4; f++) {
        const w = rough.sw[i * 4 + f] / 65535, q = M[rough.si[i * 4 + f]];
        if (w) for (let z = 0; z < 3; z++) out[e * 3 + z] += w * (q[z] * X + q[4 + z] * Y + q[8 + z] * Z + q[12 + z]);
      }
    });
    return out;
  }
}
/**
 * What the sliders can't reach: pulls the points on the outline, as little and as evenly as will do. Gives { points, off, odd, places }.
 * A place says where the body lies in a view: picture points per metre (k), where its middle (x) and the ground (y) are, and its pose.
 */
export function refine(m, who, found, { rounds = 4 } = {}) {
  const S = shapeOf(m, who, found.sliders), C = P.chart(m, S), vals = P.noPoints(), slots = Object.entries(vals).flatMap(([k, l]) => l.map((_, i) => [k, i])), far = .03;
  const skip = m.bones.map((b) => /^(hand|thumb|index|middle|ring|pinky|foot|ball|head)/.test(b));
  const views = found.views.map((v) => {
    const M = matrices(m, S, posed(m, S, v.pose)), [ax, az] = ACROSS[v.view];
    return { ...v, M, ax, az, scale: v.scale / S.k, low: (v.low - S.low) * S.k, mid: v.mid * S.k };
  });
  const place = (v, q) => { const n = q.length / 3, at = new Float32Array(n * 2); for (let i = 0; i < n; i++) { at[i * 2] = v.cx + v.dx + v.scale * (q[i * 3] * v.ax + q[i * 3 + 2] * v.az - v.mid); at[i * 2 + 1] = v.b[3] + v.dy - v.scale * (q[i * 3 + 1] - v.low); } return at; };
  const carried = (v, near, only) => {      // these skin points, moved by the bones
    const out = new Float32Array(only.length * 3);
    for (let e = 0; e < only.length; e++) for (let f = only[e] * WIDE; f < (only[e] + 1) * WIDE; f++) {
      const w = m.hw[f] / 65535, q = v.M[m.hi[f]].elements;
      if (w) for (let z = 0; z < 3; z++) out[e * 3 + z] += w * (q[z] * near[e * 3] + q[4 + z] * near[e * 3 + 1] + q[8 + z] * near[e * 3 + 2] + q[12 + z]);
    }
    return out;
  };
  const off = [], odd = [], isEnd = (i) => ENDS.test(m.bones[m.si[i * 4]]), isNeck = (i) => /^neck/.test(m.bones[m.si[i * 4]]);
  for (let round = 0; round <= rounds; round++) {
    const now = { ...S, p: P.pull(m, S, vals, C) }, n = slots.length, A = Array.from({ length: n }, () => new Float64Array(n)), g = new Float64Array(n);
    for (const [w, v] of views.entries()) {
      const q = skin(now.p, m.hi, m.hw, v.M, m.body), at = place(v, q), { list, on } = rim(at, q, m.idx, m.bodyTris, m.body, v.view, v.w, v.h), hits = [];
      let sum = 0;
      for (const [i, nx, ny] of list) { if (skip[m.si[i * 4]] || beyond(v, at[i * 2])) continue; const d = gap(v, at[i * 2], at[i * 2 + 1], nx, ny, far * v.tall); sum += Math.abs(d ?? far * v.tall); hits.push([i, nx, ny, d, isNeck(i) && d !== null && mayBeHair(v, nx, d) ? .1 : 1]); }
      off[w] = sum / hits.length / v.tall;
      if (round === rounds) { odd[w] = oddity(v, on, at, m.body, isEnd); continue; }
      const some = hits.filter(([, , , d], k) => d !== null && k % 3 === round % 3), only = Int32Array.from(some, (e) => e[0]), base = P.pull(m, S, vals, C, only), give = 1 / Math.max(20, some.length);
      const rows = slots.map(([k, i]) => {
        const next = P.pull(m, S, { ...vals, [k]: vals[k].map((x, e) => (e === i ? x + .5 : x)) }, C, only), d = next.map((x, e) => x - base[e]), turned = new Float64Array(some.length);
        let any = false;
        for (let e = 0; e < some.length; e++) {
          if (!d[e * 3] && !d[e * 3 + 1] && !d[e * 3 + 2]) continue;
          any = true;
          for (let f = only[e] * WIDE; f < (only[e] + 1) * WIDE; f++) {
            const w = m.hw[f] / 65535, q = v.M[m.hi[f]].elements, x = d[e * 3], y = d[e * 3 + 1], z = d[e * 3 + 2];
            if (w) turned[e] += 2 * w * (((q[0] * x + q[4] * y + q[8] * z) * v.ax + (q[2] * x + q[6] * y + q[10] * z) * v.az) * some[e][1] - (q[1] * x + q[5] * y + q[9] * z) * some[e][2]);
          }
        }
        return any ? turned : null;
      });
      const unit = v.scale;      // everything in centimetres
      some.forEach(([, , , d, much], e) => {
        const t = (d / unit) * 100, w = (much * give * 400) /(1 + (t / 2.5) ** 2) ** 2;
        for (let a = 0; a < n; a++) { const x = rows[a]?.[e] * 100; if (!x) continue; g[a] += w * x * t; for (let b = 0; b <= a; b++) { const y = rows[b]?.[e] * 100; if (y) A[a][b] += w * x * y; } }
      });
    }
    if (round === rounds) break;
    const pair = (a, b, k, usual) => {      // these two like to be alike: value a = k · value b
      const r = vals[slots[a][0]][slots[a][1]] - k * vals[slots[b][0]][slots[b][1]], w = 1 / usual ** 2, [hi, lo] = a > b ? [a, b] : [b, a];
      A[a][a] += w; A[b][b] += w * k * k; A[hi][lo] -= w * k; g[a] -= w * r; g[b] += w * k * r;
    };
    slots.forEach(([k, i], a) => {
      const usual = /^neck/.test(k) ? 1 : 2.5;
      A[a][a] += 1 / usual ** 2; g[a] -= vals[k][i] / usual ** 2;
      if (i) pair(a, a - 1, 1, 1.2);
      else if (k === "neckfront" || k === "neckback") pair(a, slots.findIndex(([x]) => x === k.slice(4)), 1, .3);      // no step where the neck begins
      if (k === "armfront" || k === "armback") { const on = (q) => slots.findIndex(([x, e]) => x === q && e === i); pair(a, on("armtop"), .7, .6); pair(a, on("armunder"), .7, .6); }
    });
    solve(A, g);
    slots.forEach(([k, i], a) => { vals[k][i] = Math.min(6, Math.max(-6, vals[k][i] + g[a])); });
  }
  for (const l of Object.values(vals)) l.forEach((v, i) => { l[i] = Math.round(v * 100) / 100; });
  const places = Object.fromEntries(views.map((v) => [v.view, { k: v.scale, x: v.cx + v.dx - v.scale * v.mid, y: v.b[3] + v.dy + v.scale * v.low, pose: Object.fromEntries(Object.entries(v.pose).map(([k, a]) => [k, Math.round(a * 10) / 10])) }]));
  return { points: vals, off, odd, places };
}

/** How the drawn figures stand, for a body that keeps its shape: the places of refine(), with the pose in each view. */
export function stances(m, who, views, sliders) {
  const keep = { ...Object.fromEntries(settings(who).map((k) => [k, 0])), ...sliders };
  return refine(m, who, fit(m, who, views, { keep }), { rounds: 0 }).places;
}

// Builds to begin from. What a build changes isn't the same everywhere, so beginning near the right one finds the better fit.
const STARTS = [{}, { muscle: 1, shoulders: .4 }, { weight: 1 }, { muscle: 1.1, weight: .8, shoulders: .4 }, { weight: -.6, muscle: -.3 }];
/** The best fit, from every start: the one that covers the drawings best. How far its outline is off says less, because an arm in front of the body has none. each: called after every one, with how many are done. */
export function best(m, who, views, each = () => {}) {
  return STARTS.map((start, i) => { const r = fit(m, who, views, { start }); each(i + 1); return r; }).map((r) => [r, r.views.reduce((a, v) => a + v.odd, 0)]).reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}
export const STEPS = STARTS.length + 4;
/**
 * A few first tries to pick from: [{ name, sliders, points, off }], the one closest to the views first. An outline doesn't say what is
 * muscle and what is softness under the skin, so there is one with more of each. Also gives `odd` per view, to check the views with.
 */
export function firstTries(m, who, views, each = () => {}) {
  const near = best(m, who, views, each), at = (k) => near.sliders[k] || 0, held = (k, v) => Math.min(SLIDERS[k][2], Math.max(SLIDERS[k][1], v));
  let n = STARTS.length;
  const done = (name, r) => { const q = refine(m, who, r); each(++n); return { name, sliders: r.sliders, points: q.points, off: q.off, odd: q.odd, places: q.places }; };
  const closest = done("From your pictures", near);
  const more = fit(m, who, views, { start: near.sliders, keep: { muscle: held("muscle", at("muscle") + .7), weight: held("weight", at("weight") - .3) } });
  const less = fit(m, who, views, { start: near.sliders, keep: { muscle: held("muscle", at("muscle") - .7), weight: held("weight", at("weight") + .3) } });
  each(++n);
  const tries = [closest, { name: "Smoother", sliders: near.sliders, points: P.noPoints(), off: near.views.map((v) => v.off), places: closest.places }, { ...done("More muscle", more), details: { definition: 1 } }, done("Softer", less)];
  return { tries: tries.map(({ odd, ...t }) => t), odd: closest.odd };
}
