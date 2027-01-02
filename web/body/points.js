// Points on the outline of a body. Each one moves the skin of its own stretch in or out, in centimetres. Lines run from the
// neck over the hip to the ankle, along the arms and up the neck; both sides of the body follow.
import * as T from "../three/three.module.js";
import { NIPPLE, mix, ease, normals } from "./mesh.js";

const V3 = T.Vector3;
// Where a point sits on its line: 1 is the bottom of the neck, 0 the hip joint, -1 the knee, -2 the ankle. On an arm 0 is the
// shoulder, 1 the elbow, 2 the wrist. On the neck 0 is its bottom, 1 the head.
export const LINES = {
  side: [["Under the arm", .78], ["Ribs", .64], ["Lower ribs", .52], ["Waist", .40], ["Above the hip bone", .29], ["Hip bone", .17], ["Upper hip", .05], ["Widest hip", -.12], ["Outer thigh", -.30], ["Mid thigh", -.52], ["Above the knee", -.78], ["Knee", -1.0], ["Below the knee", -1.14], ["Calf", -1.33], ["Lower calf", -1.6], ["Ankle", -1.9]],
  inner: [["Top of the inner thigh", -.10], ["Inner thigh", -.30], ["Mid inner thigh", -.52], ["Above the knee", -.78], ["Knee", -1.0], ["Below the knee", -1.14], ["Calf", -1.33], ["Lower calf", -1.6], ["Ankle", -1.9]],
  front: [["Collarbones", .97], ["Upper chest", .86], ["Chest", .72], ["Below the chest", .58], ["Upper belly", .47], ["Belly button", .34], ["Lower belly", .20], ["Pubic bone", .04], ["Top of the thigh", -.16], ["Front of the thigh", -.42], ["Above the knee", -.78], ["Kneecap", -1.0], ["Shin top", -1.18], ["Shin", -1.45], ["Lower shin", -1.75], ["Ankle", -1.95]],
  back: [["Bottom of the neck", .98], ["Shoulder blades", .84], ["Upper back", .68], ["Middle back", .54], ["Small of the back", .40], ["Lower back", .27], ["Top of the butt", .13], ["Butt", -.02], ["Under the butt", -.18], ["Back of the thigh", -.42], ["Lower thigh", -.75], ["Back of the knee", -1.0], ["Top of the calf", -1.18], ["Calf", -1.36], ["Lower calf", -1.65], ["Heel tendon", -1.93]],
  armtop: [["Shoulder", .06], ["Upper arm", .32], ["Mid upper arm", .6], ["Elbow", 1], ["Forearm", 1.25], ["Lower forearm", 1.6], ["Wrist", 1.95]],
  armunder: [["Armpit", .12], ["Upper arm", .35], ["Mid upper arm", .62], ["Elbow", 1], ["Forearm", 1.25], ["Lower forearm", 1.6], ["Wrist", 1.95]],
  armfront: [["Shoulder front", .06], ["Biceps", .42], ["Lower biceps", .7], ["Elbow", 1], ["Forearm", 1.25], ["Lower forearm", 1.6], ["Wrist", 1.95]],
  armback: [["Shoulder back", .06], ["Triceps", .42], ["Lower triceps", .7], ["Elbow", 1], ["Forearm", 1.25], ["Lower forearm", 1.6], ["Wrist", 1.95]],
  neckside: [["Neck, bottom", .12], ["Neck, middle", .5], ["Neck, top", .9]],
  neckfront: [["Throat, bottom", .12], ["Throat", .5], ["Under the chin", .9]],
  neckback: [["Neck, bottom", .12], ["Neck, middle", .5], ["Neck, top", .9]],
};
export const MOST = 9;      // centimetres a point can be pulled
export const noPoints = () => Object.fromEntries(Object.entries(LINES).map(([k, l]) => [k, l.map(() => 0)]));

/** A smooth curve through the values on one line that never overshoots between two points, or null when all are 0. */
function curve(line, values) {
  if (!values || values.every((v) => !v)) return null;
  const order = [...line.keys()].sort((a, b) => line[a][1] - line[b][1]), x = order.map((i) => line[i][1]), y = order.map((i) => values[i] || 0), n = x.length;
  const d = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
  const t = y.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (q) => {
    if (q <= x[0]) return y[0] * ease(1 - (x[0] - q) / .22);
    if (q >= x[n - 1]) return y[n - 1] * ease(1 - (q - x[n - 1]) / .22);
    let i = 0;
    while (q > x[i + 1]) i++;
    const h = x[i + 1] - x[i], u = (q - x[i]) / h, a = u * u, b = a * u;
    return (2 * b - 3 * a + 1) * y[i] + (b - 2 * a + u) * h * t[i] + (3 * a - 2 * b) * y[i + 1] + (b - a) * h * t[i + 1];
  };
}

// How much one line follows another at the same height, so a pulled body stays round instead of getting a dent or a fin.
const WITH = { side: { front: .4, back: .4, inner: .25 }, inner: { front: .35, back: .35, side: .2 }, front: { side: .4, inner: .3, back: .1 }, back: { side: .4, inner: .3, front: .1 } };
for (const [limb, lines] of [["arm", ["top", "front", "under", "back"]], ["neck", ["side", "front", "back"]]])
  for (const a of lines) WITH[limb + a] = Object.fromEntries(lines.filter((b) => b !== a).map((b) => [limb + b, limb === "arm" && Math.abs(lines.indexOf(a) - lines.indexOf(b)) === 2 ? .2 : .45]));
const along = (k, t) => (/^arm/.test(k) ? t * 27 : /^neck/.test(k) ? t * 11 : t > 0 ? t * 53 : t * 44);      // centimetres

/**
 * Pulls one point by d centimetres and lets what's around it follow: less the further away, over `reach` centimetres.
 * Locked points stay, and what's close to them follows less. from: the points before the pull; lock: { side: [numbers], … }.
 */
export function spread(from, line, i, d, reach, lock = {}) {
  const out = { ...from }, c = along(line, LINES[line][i][1]), L = Math.max(.5, reach);
  const calm = (k, x) => {
    let w = 1;
    for (const q of [k, ...Object.keys(WITH[k])]) for (const j of lock[q] || []) {
      const e = (x - along(q, LINES[q][j][1])) / (Math.min(L, 11) * .7);
      w = Math.min(w, 1 - (q === k ? 1 : WITH[k][q]) * Math.exp((-e * e) / 2));
    }
    return w;
  };
  for (const [k, f] of [[line, 1], ...Object.entries(WITH[line])]) out[k] = LINES[k].map(([, t], j) => {
    const v = from[k]?.[j] || 0;
    if (lock[k]?.includes(j)) return v;
    const x = along(k, t), e = (x - c) / L, w = f * (k === line && j === i ? 1 : Math.exp((-e * e) / 2) * calm(k, x));
    return w < .01 ? v : Math.round(Math.max(-MOST, Math.min(MOST, v + d * w)) * 100) / 100;
  });
  return out;
}

const TRUNK = 0, LEG = 1, ARM = 2, NECK = 3;
export const ARM_PART = ARM;
export const PARTS = 4;
/** For each skin point: how much it belongs to the trunk, leg, arm and neck (W), where along each it is (s), and which way is out (D). */
export function chart(m, S) {
  const J = (b) => S.head[m.at[b]], n = m.body;
  const part = m.bones.map((b) => (/^(pelvis|spine|clavicle)/.test(b) ? TRUNK : /^(thigh|calf)/.test(b) ? LEG : /^(foot|ball)/.test(b) ? 4 : /^(upperarm|lowerarm)/.test(b) ? ARM : /^neck/.test(b) ? NECK : 5));
  const W = new Float32Array(n * PARTS), s = new Float32Array(n * PARTS), D = [0, 1, 2, 3].map(() => new Float32Array(n * 3));
  const hip = J("thigh_l"), top = J("neck_01"), pz = J("pelvis").z, cz = J("spine_03").z, skull = J("head"), p = new V3();
  const limb = (A, B, C) => {
    const u = B.clone().sub(A), lu = u.length(), v = C.clone().sub(B), lv = v.length();
    u.divideScalar(lu); v.divideScalar(lv);
    const t1 = p.clone().sub(A).dot(u) / lu, t2 = p.clone().sub(B).dot(v) / lv, k = ease((t2 + .12) / .24);
    const c = A.clone().addScaledVector(u, t1 * lu).lerp(B.clone().addScaledVector(v, t2 * lv), k), axis = u.lerp(v, k).normalize(), r = p.clone().sub(c);
    r.addScaledVector(axis, -r.dot(axis));
    return [mix(Math.min(t1, 1.1), 1 + Math.max(t2, -.1), k), r.normalize()];
  };
  const flat = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, 0, z / l]; };
  for (let i = 0; i < n; i++) {
    p.set(S.p[i * 3], S.p[i * 3 + 1], S.p[i * 3 + 2]);
    const h = p.x < 0 ? "r" : "l", w = W.subarray(i * PARTS, i * PARTS + PARTS);
    let foot = 0;
    for (let z = 0; z < 4; z++) { const o = part[m.si[i * 4 + z]], k = m.sw[i * 4 + z] / 65535; if (o < 4) w[o] += k; else if (o === 4) foot += k; }
    w[LEG] += foot * ease((p.y - J("foot_" + h).y + .03) / .06);
    const up = (s[i * PARTS] = (p.y - hip.y) / (top.y - hip.y));
    // Toward the neck the middle of the trunk comes forward, or the skin at the back of it would count as front.
    if (w[TRUNK]) D[TRUNK].set(flat(p.x, p.z - mix(mix(pz, cz, ease(up / .7)) - .01, top.z + .02, ease((up - .7) / .25))), i * 3);
    if (w[LEG]) { const [t, r] = limb(J("thigh_" + h), J("calf_" + h), J("foot_" + h)); s[i * PARTS + LEG] = p.y > hip.y ? up : -t; D[LEG].set(r.toArray(), i * 3); }
    if (w[ARM]) { const [t, r] = limb(J("upperarm_" + h), J("lowerarm_" + h), J("hand_" + h)); s[i * PARTS + ARM] = t; D[ARM].set(r.toArray(), i * 3); }
    if (w[NECK]) { const t = (s[i * PARTS + NECK] = (p.y - top.y) / (skull.y - top.y)); D[NECK].set(flat(p.x, p.z - mix(top.z, skull.z, t)), i * 3); }
  }
  return { W, s, D };
}

/** The skin with these points pulled: { side: [centimetres per point], … }. `only`: just these skin points, in that order. */
export function pull(m, S, vals, C, only = null) {
  const f = Object.fromEntries(Object.entries(LINES).map(([k, l]) => [k, curve(l, vals[k])]));
  const out = only ? new Float32Array(only.length * 3) : S.p.slice(), at = (g, t) => (g ? g(t) : 0) / 100;
  for (let k = 0; k < (only ? only.length : m.body); k++) {
    const i = only ? only[k] : k, X = S.p[i * 3], sg = X < 0 ? -1 : 1;
    let x = 0, y = 0, z = 0;
    const lay = (o, outer, inner, front, back, side, ahead) => {
      const w = C.W[i * PARTS + o];
      if (!w) return;
      const t = C.s[i * PARTS + o], e = C.D[o], d = w * ((side > 0 ? at(outer, t) : at(inner, t)) * side * side + (ahead > 0 ? at(front, t) : at(back, t)) * ahead * ahead);
      x += e[i * 3] * d; y += e[i * 3 + 1] * d; z += e[i * 3 + 2] * d;
    };
    const way = (o, q) => C.D[o][i * 3 + q];
    lay(TRUNK, f.side, null, f.front, f.back, Math.abs(way(TRUNK, 0)), way(TRUNK, 2));
    lay(LEG, f.side, f.inner, f.front, f.back, way(LEG, 0) * sg, way(LEG, 2));
    const ahead = way(ARM, 2), up = way(ARM, 1) + way(ARM, 0) * sg * .8, l = Math.hypot(ahead, up) || 1;
    lay(ARM, f.armtop, f.armunder, f.armfront, f.armback, up / l, ahead / l);
    lay(NECK, f.neckside, null, f.neckfront, f.neckback, Math.abs(way(NECK, 0)), way(NECK, 2));
    const nx = X + x * (Math.abs(X) < .03 ? ease(Math.abs(X) / .03) : 1);      // the middle stays in the middle
    out[k * 3] = nx * sg < 0 ? 0 : nx;
    out[k * 3 + 1] = S.p[i * 3 + 1] + y;
    out[k * 3 + 2] = S.p[i * 3 + 2] + z;
  }
  return out;
}

// Small forms that make skin look like it lies over bone and muscle. Each: front (1) or back (-1), a line of [x, y] places, half
// width and height in millimetres. y runs from the hip joint (0) to the bottom of the neck (1); x is in centimetres from the
// middle of a body with average shoulders, and mirrored.
export const DETAILS = {
  collar: ["Collarbones", [[1, [[1.8, .925], [5, .938], [9, .962], [13, .985]], 7.5, 4.6], [1, [[5, .985], [8.5, 1.005]], 14, -4.5], [1, [[6, .885], [11, .91]], 14, -2.2], [1, [[0, .945], [0, .935]], 9, -5], [1, [[2.0, .99], [3.4, 1.14], [5.4, 1.36]], 8, 2.6]]],
  ribs: ["Ribs", [[1, [[0, .93], [0, .62]], 11, -3], [1, [[1.8, .60], [5, .545], [8.5, .46], [11, .40]], 13, 3.5], [1, [[1.5, .56], [5, .50], [8, .42]], 13, -2.5], [1, [[10.5, .60], [12.5, .57]], 8, 1.8], [1, [[10.5, .53], [12.5, .50]], 8, 1.8]]],
  belly: ["Belly lines", [[1, [[0, .58], [0, .345]], 11, -3.6], [1, [[0, .305], [0, .29]], 6.5, -9], [1, [[0, .275], [0, .10]], 26, 3], [1, [[6.6, .50], [7.0, .36], [6.4, .20]], 13, -2.8]]],
  sides: ["Side muscles", [[1, [[9.2, .50], [7.6, .455]], 9, 2.4], [1, [[10.0, .44], [8.0, .395]], 9, 2.4], [1, [[10.4, .38], [8.4, .335]], 9, 2.2]]],
  hipbone: ["Hip bones", [[1, [[10.6, .185], [11.6, .20]], 14, 5], [1, [[9.6, .13], [6.5, .035], [3.2, -.045]], 11, -3.5], [1, [[12.6, .25], [14, .24]], 14, 2.5]]],
  dimples: ["Lower back dimples", [[-1, [[4.0, .155], [4.1, .145]], 11, -5]]],
};
// The same for what lies over a joint: bone, front or back, x and y from the joint in centimetres, half width and height in millimetres.
export const JOINTS = {
  knees: ["Knees", [["calf_", 1, 0, 1.2, 21, 6], ["calf_", 1, -2.6, 0, 11, -3.5], ["calf_", 1, 2.6, 0, 11, -3.5], ["calf_", 1, 0, -4.8, 12, 3.5], ["calf_", -1, 0, 0, 20, -3.5]]],
  ankles: ["Ankles", [["foot_", -1, 1.9, 5, 11, -3], ["foot_", -1, -1.9, 5, 11, -3], ["foot_", 1, 3.4, .4, 11, 3], ["foot_", 1, -3.0, .9, 11, 3]]],
};
export const DETAIL_NAMES = Object.fromEntries(Object.entries({ ...DETAILS, ...JOINTS }).map(([k, v]) => [k, v[0]]));

/** A man's nipples: how big they are (0: none), and how far up and out they sit, in centimetres. A man has them unless they're turned off. */
export const NIPPLES = { nipples: ["Nipples", 0, 2, 1], nippleup: ["Nipples, higher or lower", -2, 2, 0], nippleout: ["Nipples, apart", -2, 2, 0] };
const OWN = [8434, 8441, 8442, 8449, 8450, 8451, 8456, 8457, 8458, 8459, 8463, 8464, 8465];      // points of the base mesh around its own
/** The points of a man's chest, and the faces they're in. */
function chest(m) {
  if (m.chest) return m.chest;
  const { base, j0 } = m.who.Man, p = m.fine(base), y = j0[m.at.spine_03 * 3 + 1], front = j0[m.at.spine_03 * 3 + 2], on = new Uint8Array(m.body), list = [], idx = [];
  for (let i = 0; i < m.body; i++) if (p[i * 3 + 2] > front && Math.abs(p[i * 3 + 1] - y) < 1.8 && Math.abs(p[i * 3]) < 2.1) { on[i] = 1; list.push(i); }
  for (let i = 0; i < m.bodyTris * 3; i += 3) if (on[m.idx[i]] || on[m.idx[i + 1]] || on[m.idx[i + 2]]) idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]);
  return (m.chest = { list, idx, tris: idx.length / 3 });
}
/** The base man has faint nipples of his own, too low and too close together. This lays a smooth curve through the skin around them, so there's one pair, or none. */
export function withoutOwn(m, S, p) {
  const mid = [0, 1, 2].map((z) => OWN.reduce((a, i) => a + Math.abs(S.p[i * 3 + z]), 0) / OWN.length), { list } = chest(m);
  for (const side of [1, -1]) {
    const A = Array.from({ length: 6 }, () => new Float64Array(7)), inside = [], row = (i) => { const u = (p[i * 3] * side - mid[0]) * 30, v = (p[i * 3 + 1] - mid[1]) * 30; return [1, u, v, u * u, u * v, v * v]; };
    for (const i of list) {
      const d = Math.hypot(S.p[i * 3] * side - mid[0], S.p[i * 3 + 1] - mid[1]);
      if (d < .03) inside.push([i, d]);
      if (d > .013 && d < .036) { const r = row(i); for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) A[a][b] += r[a] * r[b]; A[a][6] += r[a] * p[i * 3 + 2]; } }
    }
    for (let a = 0; a < 6; a++) {
      let top = a;
      for (let b = a + 1; b < 6; b++) if (Math.abs(A[b][a]) > Math.abs(A[top][a])) top = b;
      if (Math.abs(A[top][a]) < 1e-9) return p;
      [A[a], A[top]] = [A[top], A[a]];
      for (let b = 0; b < 6; b++) if (b !== a) { const k = A[b][a] / A[a][a]; for (let c = a; c < 7; c++) A[b][c] -= k * A[a][c]; }
    }
    for (const [i, d] of inside) p[i * 3 + 2] += (row(i).reduce((a, r, k) => a + (r * A[k][6]) / A[k][k], 0) - p[i * 3 + 2]) * ease((.03 - d) / .019);
  }
  return p;
}
export function nipples(m, S, p, amounts) {
  const size = amounts.nipples ?? NIPPLES.nipples[3];
  if (!size) return p;
  const rest = S.p, J = (b) => S.head[m.at[b]], y0 = J("thigh_l").y, wide = J("upperarm_l").x / .158, big = S.tall / 1.75, near = chest(m), N = normals(near, p), out = p.slice();
  const x = (NIPPLE[0] / 100) * wide + ((amounts.nippleout || 0) / 100) * big, y = y0 + NIPPLE[1] * (J("neck_01").y - y0) + ((amounts.nippleup || 0) / 100) * big, wider = .8 + .2 * size;
  for (const side of [1, -1]) {
    // Its middle, between the closest points of the skin.
    const some = [], c = [0, 0, 0];
    for (const i of near.list) { const d = Math.hypot(rest[i * 3] * side - x, rest[i * 3 + 1] - y); if (d < .02 && N[i * 3 + 2] > .2) some.push([d, i]); }
    some.sort((a, b) => a[0] - b[0]);
    let sum = 0;
    for (const [d, i] of some.slice(0, 6)) { const w = 1 / (d + 1e-4); sum += w; for (let z = 0; z < 3; z++) c[z] += p[i * 3 + z] * w; }
    if (!sum) continue;
    for (const i of near.list) {
      const d = (Math.hypot(p[i * 3] - c[0] / sum, p[i * 3 + 1] - c[1] / sum, p[i * 3 + 2] - c[2] / sum) * 1000) / big / wider;
      if (d > 14 || N[i * 3 + 2] < 0) continue;
      const h = (size * big * (1.1 * ease((14 - d) / 7) + 2.6 * ease((5.2 - d) / 3.4))) / 1000;      // the areola, and the tip on it
      for (let z = 0; z < 3; z++) out[i * 3 + z] += N[i * 3 + z] * h;
    }
  }
  return out;
}

const NAVEL = 4121, DRAWN = .2975;      // the base mesh's own navel, and where the belly lines above have theirs
/** The skin with the small forms laid on, each by its own amount: { collar: 0 to 2, … }. lift: what else lifts each skin point, in millimetres. */
export function detail(m, S, p, amounts, lift = null) {
  const cut = (amounts.definition || 0) * .3, small = ["belly", "sides", "collar", "knees"];
  const some = Object.keys({ ...DETAILS, ...JOINTS }).map((k) => [k, (amounts[k] || 0) + (small.includes(k) ? cut : 0)]).filter(([, v]) => v);
  if (!some.length && !lift) return p;
  const N = normals(m, p), J = (b) => S.head[m.at[b]], y0 = J("thigh_l").y, H = J("neck_01").y - y0, size = S.tall / 1.75, wide = J("upperarm_l").x / .158, arm = m.bones.map((b) => /arm|hand|thumb|index|middle|ring|pinky/.test(b));
  // The lines of the belly go to where this body has its navel, or it would have two.
  const navel = (S.p[NAVEL * 3 + 1] - y0) / H - DRAWN, down = (k, x, t) => (k === "belly" && !x ? navel * ease((t - .1) / .15) * ease((.58 - t) / .2) : 0);
  const lines = some.flatMap(([k, a]) => (DETAILS[k]?.[1] || []).map(([f, at, w, h]) => ({ f, at: at.map(([x, t]) => [(x / 100) * wide, y0 + (t + down(k, x, t)) * H]), w: (w / 1000) * size, h: (h / 1000) * a * size })));
  const spots = some.flatMap(([k, a]) => (JOINTS[k]?.[1] || []).map(([b, f, x, y, w, h]) => ({ f, z: J(b + "l").z, x: J(b + "l").x + (x / 100) * size, y: J(b + "l").y + (y / 100) * size, w: (w / 1000) * size, h: (h / 1000) * a * size })));
  const out = p.slice();
  for (let i = 0; i < m.body; i++) {
    let on = 0, v = 0;
    for (let z = 0; z < 4; z++) if (arm[m.si[i * 4 + z]]) on += m.sw[i * 4 + z] / 65535;
    const up = lift ? (lift[i] / 1000) * size : 0;
    if (on > .9) { if (up) for (let k = 0; k < 3; k++) out[i * 3 + k] += N[i * 3 + k] * up; continue; }
    const X = Math.abs(p[i * 3]), Y = p[i * 3 + 1], nz = N[i * 3 + 2];
    if (Y > y0 - .12) for (const { f, at, w, h } of lines) {
      const face = ease((nz * f - .05) / .35);
      if (!face) continue;
      let d = 1e9;
      for (let j = 0; j < at.length - 1; j++) {
        const [ax, ay] = at[j], bx = at[j + 1][0] - ax, by = at[j + 1][1] - ay, t = Math.min(1, Math.max(0, ((X - ax) * bx + (Y - ay) * by) / (bx * bx + by * by || 1)));
        d = Math.min(d, Math.hypot(X - ax - bx * t, Y - ay - by * t));
      }
      if (d < w * 3) v += h * face * Math.exp(-(d * d) / (w * w));
    } else for (const { f, z, x, y, w, h } of spots) {
      const face = ease((nz * f - .1) / .4);
      if (!face || (f > 0 ? p[i * 3 + 2] < z - .03 : p[i * 3 + 2] > z + .02)) continue;
      const d = Math.hypot(X - x, Y - y);
      if (d < w * 3) v += h * face * Math.exp(-(d * d) / (w * w));
    }
    v = v * (1 - on * on) + up;
    for (let k = 0; k < 3; k++) out[i * 3 + k] += N[i * 3 + k] * v;
  }
  return out;
}
