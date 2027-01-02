// The muscles under the skin. Each one is a few strands that lie on the base body like a muscle does: from where it begins to where
// it ends, wide in the middle and thin at the ends. They're laid once on the plain body and then belong to the same skin points,
// whatever the sliders do to it, so a muscle always sits where it should. Where they begin and end is checked against Loyola
// University's muscle tables (stritch.luc.edu, gross anatomy); only what shows through skin is here.
//
// A place on a strand: ["f" or "b", x, y, w] on the front or back of the trunk, x in centimetres from the middle and y from the hip
// joint (0) to the bottom of the neck (1); ["a", t, angle, w] on the arm, t 0 at the shoulder, 1 at the elbow, 2 at the wrist;
// ["l", t, angle, w] on the leg, t 0 at the hip, -1 at the knee, -2 at the ankle. An angle runs around the limb in degrees: 0 is
// the front (on an arm the side of the biceps), 90 the outside, 180 the back, -90 the inside. w is half the width in millimetres.
import * as T from "../three/three.module.js";
import { ease, even, mix, normals, shapeOf } from "./mesh.js";
import { PARTS, chart } from "./points.js";

const V3 = T.Vector3;
// name on the page: [[where it may reach], how high in millimetres at 1, strands, who]. A height below 0 is a groove.
const TRUNK = 0, LEG = 1, ARM = 2;
export const MUSCLES = {
  pecs: ["Chest", [TRUNK, ARM], 13, [
    [["f", 3.4, .76, 32], ["f", 7.5, .755, 42], ["f", 12, .785, 34], ["a", .2, -25, 14]],
    [["f", 3.2, .69, 28], ["f", 7, .68, 36], ["f", 11, .705, 32], ["f", 14, .765, 20]]], "Man"],
  pecedge: ["Lower edge of the chest", [TRUNK], -6, [[["f", 1.6, .625, 8], ["f", 6.5, .595, 12], ["f", 11, .622, 12], ["f", 14.5, .70, 8]]], "Man"],
  upchest: ["Upper chest", [TRUNK, ARM], 9, [[["f", 3, .87, 24], ["f", 7, .855, 32], ["f", 12, .85, 27], ["a", .16, -5, 13]]]],
  gap: ["Middle of the chest", [TRUNK], -6, [[["f", 0, .90, 10], ["f", 0, .78, 15], ["f", 0, .64, 13]]]],
  abs: ["Abs", [TRUNK], 6, [[["f", 2.2, .53, 23], ["f", 4.4, .535, 24]], [["f", 2.2, .433, 23], ["f", 4.4, .436, 24]], [["f", 2.2, .338, 23], ["f", 4.1, .34, 23]]]],
  lowabs: ["Lower abs", [TRUNK], 6, [[["f", 2.8, .30, 24], ["f", 2.7, .2, 26], ["f", 1.8, .03, 15]]]],
  delts: ["Shoulders", [TRUNK, ARM], 11, [
    [["f", 11.5, .94, 20], ["a", .03, 30, 28], ["a", .2, 38, 30], ["a", .48, 68, 12]],
    [["a", -.16, 88, 24], ["a", 0, 88, 31], ["a", .2, 90, 35], ["a", .52, 82, 12]],
    [["b", 11.5, .94, 20], ["a", .03, 146, 28], ["a", .2, 138, 30], ["a", .48, 100, 12]]]],
  biceps: ["Biceps", [ARM], 10, [[["a", .22, -14, 14], ["a", .44, -6, 29], ["a", .68, 0, 31], ["a", .9, 2, 13]]]],
  triceps: ["Triceps", [ARM], 9, [
    [["a", .16, -150, 17], ["a", .42, -152, 29], ["a", .66, -165, 20], ["a", .86, -178, 10]],
    [["a", .22, 142, 16], ["a", .43, 136, 28], ["a", .63, 150, 19], ["a", .82, 172, 10]]]],
  foreinner: ["Forearm, inside", [ARM], 8, [[["a", .96, -84, 15], ["a", 1.18, -80, 29], ["a", 1.42, -82, 23], ["a", 1.78, -86, 9]]]],
  foreouter: ["Forearm, outside", [ARM], 8, [[["a", .98, 112, 14], ["a", 1.18, 124, 25], ["a", 1.42, 120, 20], ["a", 1.78, 104, 9]]]],
  forethumb: ["Forearm, ridge to the thumb", [ARM], 8, [[["a", .74, 70, 10], ["a", .98, 58, 21], ["a", 1.2, 42, 23], ["a", 1.6, 18, 9]]]],
  glutes: ["Glutes", [TRUNK, LEG], 13, [
    [["b", 4.6, .2, 30], ["b", 5.8, .08, 50], ["b", 6.6, -.03, 54], ["b", 7.6, -.13, 34]],
    [["b", 7.5, .17, 34], ["b", 10, .1, 42], ["b", 12, -.02, 34]]]],
  thighfront: ["Thigh, front", [LEG], 10, [[["l", -.06, 12, 18], ["l", -.3, 6, 36], ["l", -.56, 2, 34], ["l", -.8, 0, 16]]]],
  thighouter: ["Thigh, outside", [LEG], 10, [[["l", -.1, 74, 24], ["l", -.4, 66, 46], ["l", -.66, 54, 38], ["l", -.88, 36, 16]]]],
  thighknee: ["Thigh, above the knee", [LEG], 11, [[["l", -.45, -48, 18], ["l", -.7, -50, 34], ["l", -.88, -42, 20]]]],
  thighinner: ["Thigh, inside", [LEG], 9, [[["l", -.02, -66, 30], ["l", -.22, -86, 44], ["l", -.55, -100, 26]]]],
  thighback: ["Thigh, back", [LEG], 10, [
    [["l", -.18, 162, 26], ["l", -.44, 156, 38], ["l", -.72, 142, 26], ["l", -.97, 118, 11]],
    [["l", -.18, -162, 26], ["l", -.44, -156, 37], ["l", -.72, -144, 25], ["l", -.97, -120, 11]]]],
  calfinner: ["Calf, inside", [LEG], 12, [[["l", -1.0, -158, 16], ["l", -1.18, -146, 34], ["l", -1.36, -142, 36], ["l", -1.6, -158, 15]]]],
  calfouter: ["Calf, outside", [LEG], 10, [[["l", -1.0, 158, 15], ["l", -1.16, 148, 31], ["l", -1.32, 145, 31], ["l", -1.54, 160, 13]]]],
  shinside: ["Shin", [LEG], 6, [[["l", -1.06, 42, 11], ["l", -1.25, 36, 17], ["l", -1.6, 20, 8]]]],
  traps: ["Upper back", [TRUNK], 9, [
    [["b", 2.6, 1.04, 22], ["b", 6.5, .96, 30], ["b", 12, .95, 18]],
    [["b", 3.6, .90, 32], ["b", 3, .76, 26], ["b", 1.4, .54, 12]]]],
  blades: ["Shoulder blades", [TRUNK, ARM], 8, [[["b", 7, .80, 24], ["b", 10, .815, 36], ["a", .1, 165, 18]]]],
  lats: ["Lats", [TRUNK], 10, [[["b", 13.5, .76, 30], ["b", 11.5, .65, 48], ["b", 8.5, .5, 44], ["b", 4.5, .3, 20]]]],
  lowback: ["Lower back", [TRUNK], 7, [[["b", 3.4, .56, 16], ["b", 3.5, .38, 25], ["b", 3, .2, 14]]]],
  spine: ["Spine", [TRUNK], -5, [[["b", 0, .93, 8], ["b", 0, .6, 10], ["b", 0, .2, 9]]]],
};
const BLUNT = ["pecs", "upchest", "gap", "pecedge", "abs", "spine"];      // these don't run out into thin ends

/** Lays the strands on the plain body: for each muscle the skin points it reaches, and how high it is there, smooth and cut. */
function lay(m, who) {
  const S = shapeOf(m, who, {}), { p } = S, C = chart(m, S), N = normals(m, p), J = (b) => S.head[m.at[b]], n = m.body;
  const y0 = J("thigh_l").y, H = J("neck_01").y - y0, wide = J("upperarm_l").x / .158, A = J("upperarm_l"), B = J("lowerarm_l"), E = J("hand_l");
  // Around the arm: the side it bends to is 0 degrees, the outside 90.
  const u = B.clone().sub(A), v = E.clone().sub(B), reach = [u.length(), v.length()];
  u.normalize(); v.normalize();
  const bend = [v.clone().addScaledVector(u, -v.dot(u)).normalize(), u.clone().negate().addScaledVector(v, u.dot(v)).normalize()], out = v.clone().cross(u).normalize();
  if (out.x < 0) out.negate();
  const around = new Float32Array(n * PARTS), r = new Float32Array(n * PARTS), q = new V3(), turn = (a, b) => (Math.atan2(a, b) * 180) / Math.PI;
  const thigh = J("thigh_l"), knee = J("calf_l"), foot = J("foot_l"), long = [knee.distanceTo(thigh), foot.distanceTo(knee)];
  /** How far a skin point is from the bone that goes from a to b. */
  const from = (i, a, b) => {
    const x = new V3(Math.abs(p[i * 3]), p[i * 3 + 1], p[i * 3 + 2]), bone = b.clone().sub(a), t = Math.min(1, Math.max(0, x.clone().sub(a).dot(bone) / bone.lengthSq()));
    return x.distanceTo(bone.multiplyScalar(t).add(a));
  };
  for (let i = 0; i < n; i++) {
    const sg = p[i * 3] < 0 ? -1 : 1;
    if (C.W[i * PARTS + LEG]) { const D = C.D[LEG], t = C.s[i * PARTS + LEG]; around[i * PARTS + LEG] = turn(D[i * 3] * sg, D[i * 3 + 2]); r[i * PARTS + LEG] = t > -1 ? from(i, thigh, knee) : from(i, knee, foot); }
    if (C.W[i * PARTS + ARM]) { const D = C.D[ARM], t = C.s[i * PARTS + ARM]; q.set(D[i * 3] * sg, D[i * 3 + 1], D[i * 3 + 2]); around[i * PARTS + ARM] = turn(q.dot(out), q.dot(bend[t > 1 ? 1 : 0])); r[i * PARTS + ARM] = t > 1 ? from(i, B, E) : from(i, A, B); }
  }
  /** The skin at a place of a strand: the nearest points of it, and the way out there. */
  const skinAt = ([kind, a, b]) => {
    const o = kind === "a" ? ARM : kind === "l" ? LEG : TRUNK, near = [];
    for (let i = 0; i < n; i++) {
      if (p[i * 3] < -.004) continue;
      let d;
      if (o === TRUNK) {
        if (C.W[i * PARTS + ARM] > .5 || (kind === "f" ? N[i * 3 + 2] < .15 : N[i * 3 + 2] > -.15)) continue;
        d = Math.hypot(p[i * 3] - (a / 100) * wide, p[i * 3 + 1] - y0 - b * H);
      } else {
        if (C.W[i * PARTS + o] < .3) continue;
        const t = C.s[i * PARTS + o], l = o === ARM ? reach[t > 1 ? 1 : 0] : long[t < -1 ? 1 : 0], w = ((((around[i * PARTS + o] - b) % 360) + 540) % 360) - 180;
        d = Math.hypot((t - a) * l, (w * Math.PI / 180) * r[i * PARTS + o]);
      }
      if (near.length < 4 || d < near[near.length - 1][0]) { near.push([d, i]); near.sort((x, y) => x[0] - y[0]); near.length = Math.min(4, near.length); }
    }
    const P = new V3(), W = new V3();
    let sum = 0;
    for (const [d, i] of near) { const k = 1 / (d + .0005); sum += k; P.x += p[i * 3] * k; P.y += p[i * 3 + 1] * k; P.z += p[i * 3 + 2] * k; W.x += N[i * 3] * k; W.y += N[i * 3 + 1] * k; W.z += N[i * 3 + 2] * k; }
    return { P: P.divideScalar(sum), N: W.normalize() };
  };
  const found = {};
  for (const [key, [, zones, height, strands, only]] of Object.entries(MUSCLES)) {
    if (only && only !== who) continue;
    const blunt = BLUNT.includes(key), widest =Math.max(...strands.flat().map((s) => s[3]));
    const lines = strands.map((s) => s.flatMap((a, i) => {
      if (!i) return [{ ...skinAt(a), w: a[3] }];
      const b = s[i - 1], steps = a[0] === b[0] ? 4 : 1;
      return Array.from({ length: steps }, (_, k) => { const t = (k + 1) / steps, e = ease(t); return { ...skinAt([a[0], mix(b[1], a[1], t), mix(b[2], a[2], t)]), w: mix(b[3], a[3], e) }; });
    }));
    for (const l of lines) for (let r = 0; r < 3; r++) {      // the skin points they were found on don't lie in a row, the strands do
      const was = l.map((x) => [x.P.clone(), x.N.clone()]);
      for (let j = 1; j < l.length - 1; j++) for (const [z, k] of [["P", 0], ["N", 1]]) l[j][z].copy(was[j][k]).multiplyScalar(2).add(was[j - 1][k]).add(was[j + 1][k]).multiplyScalar(.25);
    }
    const soft = new Float32Array(n), cut = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let may = 0;
      for (const z of zones) may += C.W[i * PARTS + z];
      if (may < .05) continue;
      const X = Math.abs(p[i * 3]), Y = p[i * 3 + 1], Z = p[i * 3 + 2], sg = p[i * 3] < 0 ? -1 : 1;
      let flat = 1, low = 1;      // strands of one muscle grow together
      for (const l of lines) {
        let f = 0, g = 0;      // the highest piece of the strand counts, so nothing jumps where the next piece begins
        for (let j = 0; j < l.length - 1; j++) {
          const A1 = l[j], B1 = l[j + 1], a = A1.P, b = B1.P, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((X - a.x) * dx + (Y - a.y) * dy + (Z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
          const wide = mix(A1.w, B1.w, t), d = Math.hypot(X - a.x - dx * t, Y - a.y - dy * t, Z - a.z - dz * t) / (wide / 1000);
          if (d >= 1.5) continue;
          const face = mix(A1.N.x, B1.N.x, t) * N[i * 3] * sg + mix(A1.N.y, B1.N.y, t) * N[i * 3 + 1] + mix(A1.N.z, B1.N.z, t) * N[i * 3 + 2];
          const k = ease((face + .1) / .4) * (wide / widest) ** .7 * ease(may) * (blunt ? 1 : ease(.15 + Math.min(j + t, l.length - 1 - j - t) / (l.length - 1) / .3));
          f = Math.max(f, k * Math.cos((d / 1.5) * Math.PI / 2) ** 2);
          if (d < 1.15) g = Math.max(g, k * (1 - (d / 1.15) ** 2) ** 1.25);
        }
        flat *= 1 - f;
        low *= 1 - g;
      }
      soft[i] = 1 - flat; cut[i] = 1 - low;
    }
    const at = [];
    for (let i = 0; i < n; i++) if (soft[i] > .001 || cut[i] > .001) at.push(i);
    found[key] = { at: Int32Array.from(at), soft: Float32Array.from(at, (i) => soft[i]), cut: Float32Array.from(at, (i) => cut[i]), height, lines: lines.map((l) => l.map((x) => x.P)) };
  }
  return found;
}

/**
 * How far the muscles lift the skin, in millimetres for each skin point, or null when there's nothing to show. amounts: how big each
 * one is, below 0 for less than the body has, and `definition`, from 0 (smooth) to 2 (cut): it shows all of them, with edges.
 */
export function muscles(m, who, amounts) {
  const cutness = amounts.definition || 0;
  if (!cutness && !Object.keys(MUSCLES).some((k) => amounts[k])) return null;
  const found = ((m.muscles ??= {})[who] ??= lay(m, who)), sum = new Float32Array(m.body), less = new Float32Array(m.body), sharp = Math.min(1, cutness / 2), power = 3 + 4 * sharp;
  for (const [k, { at, soft, cut, height }] of Object.entries(found)) {
    const a = amounts[k] || 0, big = Math.max(0, a) + cutness * .35;
    if (height < 0 || a < 0) { const h = height < 0 ? height * (a + cutness * .35) : height * a; for (let i = 0; i < at.length; i++) less[at[i]] += h * soft[i]; }
    if (height > 0 && big) for (let i = 0; i < at.length; i++) sum[at[i]] += (height * big * mix(soft[i], cut[i], sharp)) ** power;
  }
  for (let i = 0; i < sum.length; i++) sum[i] = (sum[i] ? sum[i] ** (1 / power) : 0) + less[i];
  return even(m, sum, 2);      // an edge that runs across the faces of the mesh would look like a saw
}
