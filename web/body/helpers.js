// The helper bones: small ones that move by themselves with the 53 a person or a clip moves. They keep a bent joint from getting thin,
// spread a turn along a limb, and let muscles bulge. In games they're called corrective or helper joints.
//
// Every helper hangs on one of the 53 and only takes skin from that one. So a program that moves just the 53 shows the body exactly as if
// there were no helpers. That's also why a joint has two at the same place: one hangs on the bone above, one on the bone below.
import * as T from "../three/three.module.js";
import { carry, ease, plainly } from "./mesh.js";
import { muscles } from "./muscles.js";

const V3 = T.Vector3, Q = T.Quaternion;
/** How many bones may hold one point of the skin. */
export const WIDE = 8;
/** The joints with settings of their own: name on the page, and the bone that begins there. */
export const JOINTS = { shoulder: ["Shoulder", "upperarm_"], elbow: ["Elbow", "lowerarm_"], wrist: ["Wrist", "hand_"], hip: ["Hip", "thigh_"], knee: ["Knee", "calf_"], ankle: ["Ankle", "foot_"] };
/** What a body's rig has when nobody changed it: how much muscles bulge, and per joint how full it stays and how sharp it folds, both from -1 to 1. */
export const RIG = { flex: 1, joints: {} };
export const MOST_FLEX = 2.5;

const END = { upperarm_: "lowerarm_", lowerarm_: "hand_", hand_: "middle_01_", thigh_: "calf_", calf_: "foot_", foot_: "ball_" };
// How a joint behaves at 0: how much it grows when it's bent, and how far it moves to its outer side, in parts of its own thickness.
const USUAL = { shoulder: [-.04, -.45], elbow: [.04, .05], wrist: [0, 0], hip: [0, 0], knee: [.03, .05], ankle: [0, 0] };
const NEAR = .36;      // how much of a limb's own turn the skin at its near end takes
// Turns along a limb: bone, its helpers from the far end to the near one, and the stretch they share. "self": the bone turns around its
// own length, and the near end stays behind. "next": what's at its end turns, and the far end comes along.
const TWISTS = [["upperarm_", "self", [.25, .5, .75, 1], .1, .85], ["lowerarm_", "next", [.25, .5, .75, 1], .12, .95], ["thigh_", "self", [1 / 3, 2 / 3, 1], .1, .85]];
// Muscles and what lies around a joint: name: [the bone it hangs on, where it is, how much of the skin it holds there].
// Where: a muscle from muscles.js, or [bone, way out, centimetres along the limb from the joint, half width in centimetres].
const SPOTS = {
  delt: ["upperarm_", "delts", .5], chestfold: ["spine_03", ["upperarm_", [.1, -.35, 1], 4, 6], .5], backfold: ["spine_03", ["upperarm_", [.1, -.35, -1], 5, 7], .5], blade: ["spine_03", "blades", .5],
  biceps: ["upperarm_", "biceps", .5], triceps: ["upperarm_", "triceps", .5], forein: ["lowerarm_", "foreinner", .5], foreout: ["lowerarm_", "foreouter", .5], elbowtip: ["lowerarm_", ["lowerarm_", [0, 0, -1], 0, 2.6], .6],
  glute: ["pelvis", "glutes", .5], hipfold: ["pelvis", ["thigh_", [0, 0, 1], 0, 6], .5], hipside: ["pelvis", ["thigh_", [1, 0, 0], 3, 7], .5],
  quad: ["thigh_", "thighfront", .5], hamstring: ["thigh_", "thighback", .5], calfmuscle: ["calf_", "calfinner", .5], kneecap: ["calf_", ["calf_", [0, 0, 1], 0, 4.2], .6], kneeback: ["calf_", ["calf_", [0, 0, -1], 0, 4.5], .5],
};

/** Names the helpers and says which skin each one holds: m.extra, and for every point its bones (m.hi) and how much each counts (m.hw). Once is enough. */
export function helped(m) {
  if (m.extra) return m;
  const N = m.bones.length, x = [], at = (b) => m.at[b];
  const joint = (name, i, more = {}) => { const p = m.parents[i]; for (const [end, up] of [["a", p], ["b", i]]) x.push({ kind: "half", name: `${name}_${end}`, up, i, p, ...more }); };
  for (const [name, b] of [["waist_half", "spine_01"], ["neck_half", "neck_01"], ["head_half", "head"]]) joint(name, at(b));
  for (const h of ["l", "r"]) {
    for (const [key, [, b]] of Object.entries(JOINTS)) joint(`${key}_half_${h}`, at(b + h), { key, end: at(END[b] + h) });
    for (const [b, way, parts, from, long] of TWISTS) parts.forEach((part, k) => x.push({ kind: way, name: `${b}twist_0${k + 1}_${h}`, up: at(b + h), i: at(b + h), p: m.parents[at(b + h)], end: at(END[b] + h), part, n: parts.length, from, long }));
    for (const [key, [b, where, much]] of Object.entries(SPOTS)) { const up = at(b) ?? at(b + h); x.push({ kind: "spot", name: `${key}_${h}`, spot: key, h, way: h === "l" ? 1 : -1, up, i: up, where, much }); }
  }
  m.extra = x;
  return hold(m);
}

/** The way out of a limb for a spot around a joint, made square to the limb. */
const outward = (e, d) => { const w = new V3(...e.where[1]); w.x *= e.way; return w.addScaledVector(d, -w.dot(d)).normalize(); };

function hold(m) {
  // The skin is handed out on the plain man's body. The points are the same ones in every body.
  const N = m.bones.length, x = m.extra, n = m.body, { base, j0 } = m.who.Man, rest = m.fine(base), J = (i) => new V3(...j0.slice(i * 3, i * 3 + 3));
  muscles(m, "Man", { definition: 1 });
  const laid = m.muscles.Man, line = x.map((e) => { if (e.end === undefined) return null; const a = J(e.i), d = J(e.end).sub(a), long = d.length(); return { a, d: d.divideScalar(long), long }; });
  const fields = x.map((e) => {
    if (e.kind !== "spot") return null;
    const f = new Float32Array(n), side = (i) => rest[i * 3] * e.way;
    if (typeof e.where === "string") { const { at, soft } = laid[e.where]; at.forEach((i, k) => { f[i] = soft[k] * ease((side(i) + .05) / .2); }); return f; }
    const [b, , along, w] = e.where, a = J(m.at[b + e.h]), d = J(m.at[END[b] + e.h]).sub(a).normalize(), out = outward(e, d), c = a.clone().addScaledVector(d, along / 10), v = new V3();
    for (let i = 0; i < n; i++) {
      v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).sub(c);
      const face = v.dot(out), u = v.length();
      if (face <= 0) continue;
      const aside = Math.hypot(v.dot(d), v.clone().cross(d).dot(out)) / (w / 10);
      if (aside < 1 && u < 1.6) f[i] = (1 - aside * aside) ** 2 * ease(face / u / .5);
    }
    return f;
  });
  const sum = new Float64Array(N + x.length), v = new V3();
  m.hi = new Uint8Array(m.n * WIDE);
  m.hw = new Uint16Array(m.n * WIDE);
  for (let i = 0; i < m.n; i++) {
    const on = [];
    for (let k = i * 4; k < i * 4 + 4; k++) if (m.sw[k]) { on.push(m.si[k]); sum[m.si[k]] = m.sw[k] / 65535; }
    const give = (z, w) => { if (w < 1e-5) return; if (!sum[N + z]) on.push(N + z); sum[N + z] += w; };
    if (i < n) x.forEach((e, z) => {
      if (e.kind === "half") {
        if (x[z - 1]?.i === e.i && x[z - 1].kind === "half") return;      // the second of the two; both were done with the first
        // Around the joint both bones give the same amount, as much as the lesser of the two has: less where they meet, so nothing gets an edge.
        const low = sum[e.i], up = sum[e.p];
        if (low < 1e-4 || up < 1e-4) return;
        const t = (low * up) / (low ** 4 + up ** 4) ** .25;
        sum[e.p] -= t; sum[e.i] -= t;
        give(z, t); give(z + 1, t);
        return;
      }
      if (e.kind === "spot") {
        const f = fields[z][i] * e.much;
        if (f < 1e-3) return;
        let got = 0;
        for (const b of on) if (b === e.up || (b >= N && x[b - N].up === e.up)) { got += sum[b] * f; sum[b] *= 1 - f; }
        give(z, got);
        return;
      }
      if (x[z - 1]?.i === e.i && x[z - 1].kind === e.kind) return;
      const whole = sum[e.i];
      if (!(whole > 1e-4)) return;
      const l = line[z], u = (v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).sub(l.a).dot(l.d) / l.long - e.from) / (e.long - e.from), place = Math.min(1, Math.max(0, e.kind === "self" ? 1 - u : u)) * e.n;
      sum[e.i] = whole * Math.max(0, 1 - place);
      for (let k = 0; k < e.n; k++) give(z + k, whole * Math.max(0, 1 - Math.abs(place - k - 1)));
    });
    const best = [...new Set(on)].filter((b) => sum[b] > 1e-4).sort((a, b) => sum[b] - sum[a]), home = (b) => (b < N ? b : x[b - N].up);
    // No room for all of them: the smallest goes to its closest relative, which moves much like it.
    while (best.length > WIDE) {
      let k = best.length - 1, to;
      while ((to = best.findIndex((c, q) => q !== k && home(c) === home(best[k]))) < 0) k -= 1;
      sum[best[to]] += sum[best[k]];
      best.splice(k, 1);
    }
    const all = best.reduce((a, b) => a + sum[b], 0);
    let left = 65535;
    best.forEach((b, k) => { const w = Math.round((sum[b] / all) * 65535); m.hi[i * WIDE + k] = b; m.hw[i * WIDE + k] = w; left -= w; });
    m.hw[i * WIDE] += left;
    for (const b of on) sum[b] = 0;
  }
  return m;
}

/** How much of a turn is around one direction. */
function around(q, d) {
  const k = q.x * d.x + q.y * d.y + q.z * d.z, n = Math.hypot(k, q.w);
  return n < 1e-6 ? new Q() : new Q((d.x * k) / n, (d.y * k) / n, (d.z * k) / n, q.w / n);
}
const none = new Q(), part = (q, k) => none.clone().slerp(q, k), RAD = 180 / Math.PI;

/** What the helpers need to know about one body, measured once: how thick it is at each of them, and which way is out. */
function measure(m, s) {
  const p = s.p, top = new Float32Array(m.extra.length), thick = m.extra.map(() => [0, 0]), best = (m.peaks ??= peaks(m));
  for (let i = 0; i < m.body; i += 3) for (let k = i * WIDE; k < (i + 1) * WIDE; k++) {
    const z = m.hi[k] - m.bones.length;
    if (z < 0 || m.extra[z].kind !== "half" || m.hw[k] < 16000) continue;
    const h = s.head[m.extra[z].i];
    thick[z][0] += Math.hypot(p[i * 3] - h.x, p[i * 3 + 1] - h.y, p[i * 3 + 2] - h.z); thick[z][1] += 1;
  }
  return m.extra.map((e, z) => {
    if (e.kind === "half") return { r: thick[z][1] ? thick[z][0] / thick[z][1] : 0 };
    if (e.kind !== "spot") return null;
    const v = best[z] * 3, q = new V3(p[v], p[v + 1], p[v + 2]), limb = m.at[(Array.isArray(e.where) ? e.where[0] : LIMB[e.spot] ?? "") + e.h], far = limb === undefined ? null : m.at[END[m.bones[limb].slice(0, -1)] + e.h];
    if (limb === undefined) return { c: q.clone().setZ(q.z * .5), r: .1, out: new V3(0, 0, Math.sign(q.z) || -1), d: new V3(0, -1, 0) };
    const a = s.head[limb], d = s.head[far].clone().sub(a).normalize(), foot = a.clone().addScaledVector(d, q.clone().sub(a).dot(d)), out = q.clone().sub(foot), r = out.length();
    return { c: foot.addScaledVector(out, .5), r, out: out.normalize(), d };
  });
}
const LIMB = { delt: "upperarm_", biceps: "upperarm_", triceps: "upperarm_", forein: "lowerarm_", foreout: "lowerarm_", quad: "thigh_", hamstring: "thigh_", calfmuscle: "calf_", glute: "thigh_" };
/** The skin point that each muscle or spot holds most. */
function peaks(m) {
  const at = m.extra.map(() => 0), most = m.extra.map(() => 0);
  for (let i = 0; i < m.body; i++) for (let k = i * WIDE; k < (i + 1) * WIDE; k++) { const z = m.hi[k] - m.bones.length; if (z >= 0 && m.hw[k] > most[z]) { most[z] = m.hw[k]; at[z] = i; } }
  return at;
}

/** How far the joints of one side are bent, in degrees. */
function bends(m, s, r, h) {
  const J = (b) => m.at[b + h] ?? m.at[b], rest = (a, b) => s.head[J(b)].clone().sub(s.head[J(a)]).normalize(), dir = (a, b) => rest(a, b).applyQuaternion(r.w[J(a)]), angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * RAD, back = (v, b) => v.applyQuaternion(r.w[m.at[b]].clone().invert());
  const arm = back(dir("upperarm_", "lowerarm_"), "spine_03"), leg = back(dir("thigh_", "calf_"), "pelvis");
  return {
    elbow: angle(dir("upperarm_", "lowerarm_"), dir("lowerarm_", "hand_")), knee: angle(dir("thigh_", "calf_"), dir("calf_", "foot_")), foot: angle(dir("calf_", "foot_"), dir("foot_", "ball_")),
    wrist: angle(dir("lowerarm_", "hand_"), dir("hand_", "middle_01_")), grip: angle(dir("middle_01_", "middle_02_"), dir("middle_02_", "middle_03_")),
    up: angle(arm, new V3(0, -1, 0)), ahead: Math.asin(Math.max(-1, Math.min(1, arm.z))) * RAD, hip: Math.atan2(leg.z, -leg.y) * RAD, apart: Math.asin(Math.max(-1, Math.min(1, leg.x * (h === "l" ? 1 : -1)))) * RAD,
  };
}
const up = (v, from, to) => ease((v - from) / (to - from));
/** What a muscle or spot does when joints bend: how far it goes out and along its limb, in parts of the limb's thickness there, and [aside, up, ahead] in metres. */
const SHAPES = {
  delt: (b) => ({ out: .1 * up(b.up, 40, 130), along: -.12 * up(b.up, 40, 150) }),
  blade: (b) => ({ move: [.022 * up(b.up, 30, 150) + .016 * up(b.ahead, 20, 90), .012 * up(b.up, 30, 150), 0] }),
  chestfold: (b) => ({ move: [0, .015 * up(b.up, 60, 170), 0] }),
  backfold: (b) => ({ move: [0, .015 * up(b.up, 60, 170), 0] }),
  biceps: (b) => ({ out: .26 * up(b.elbow, 15, 120), along: -.16 * up(b.elbow, 15, 120) }),
  triceps: (b) => ({ out: .1 * up(-b.elbow, -30, 0) - .08 * up(b.elbow, 40, 130) }),
  forein: (b) => ({ out: .12 * up(b.elbow, 20, 120) + .08 * up(b.wrist, 20, 70) + .08 * up(b.grip, 15, 60) }),
  foreout: (b) => ({ out: .12 * up(b.elbow, 20, 120) + .08 * up(b.wrist, 20, 70) + .08 * up(b.grip, 15, 60) }),
  elbowtip: (b) => ({ out: .2 * up(b.elbow, 30, 130) }),
  glute: (b) => ({ out: .12 * up(-b.hip, 0, 30) - .05 * up(b.hip, 30, 110) }),
  hipfold: (b) => ({ out: -.1 * up(b.hip, 40, 110) }),
  hipside: (b) => ({ out: .05 * up(b.hip, 40, 110) - .06 * up(b.apart, 15, 50) }),
  quad: (b) => ({ out: .1 * up(b.hip, 30, 100) }),
  hamstring: (b) => ({ out: .14 * up(b.knee, 30, 120) }),
  calfmuscle: (b) => ({ out: .16 * up(-b.foot, -60, -20) + .1 * up(b.knee, 40, 120) }),
  kneecap: (b) => ({ out: .14 * up(b.knee, 30, 120) }),
  kneeback: (b) => ({ out: 0 * b.knee }),
};
// Those keep a joint in shape, whatever the muscles do.
const FIRM = new Set(["elbowtip", "kneecap", "kneeback", "hipfold", "hipside", "chestfold", "backfold", "blade"]);
/** How far a spot has gone from where it was at rest, for the bone it hangs on. */
function shift(e, now, still, { out, d, r }) {
  const a = SHAPES[e.spot](now), b = SHAPES[e.spot](still), by = (k) => ((a[k] || 0) - (b[k] || 0)) * r, v = out.clone().multiplyScalar(by("out")).addScaledVector(d, by("along"));
  if (a.move) v.add(new V3((a.move[0] - b.move[0]) * e.way, a.move[1] - b.move[1], a.move[2] - b.move[2]));
  return v;
}

/** Every helper of a body in a pose: its turn, where the place it holds (`from`, at rest) is now, and how much it grows. how: null for the shape alone. */
export function helpers(m, s, r, how = null) {
  helped(m);
  const at = r.places(), W = r.w, size = how && (s.sizes ??= measure(m, s)), set = how && { l: bends(m, s, r, "l"), r: bends(m, s, r, "r") };
  if (how && !s.bent) { const still = { w: m.bones.map(() => new Q()) }; s.bent = { l: bends(m, s, still, "l"), r: bends(m, s, still, "r") }; }
  return m.extra.map((e, z) => {
    if (e.kind === "spot") {
      const main = W[e.up], from = how ? size[z].c : s.head[e.up], q = main.clone();
      const to = at[e.up].clone().add(from.clone().sub(s.head[e.up]).applyQuaternion(main));
      if (how) to.add(shift(e, set[e.h], s.bent[e.h], size[z]).multiplyScalar((FIRM.has(e.spot) ? 1 : how.flex) / e.much).applyQuaternion(main));
      return { q, from, to, k: 1 };
    }
    const P = W[e.p], self = W[e.i], from = s.head[e.i], to = at[e.i].clone(), rel = P.clone().invert().multiply(self);
    if (e.end === undefined) return { q: P.clone().multiply(part(rel, .5)), from, to, k: 1 };
    const d = s.head[e.end].clone().sub(from).normalize();
    if (e.kind === "next") return { q: self.clone().multiply(part(around(self.clone().invert().multiply(W[e.end]), d), e.part)), from, to, k: 1 };
    const twist = around(rel, d), swing = rel.clone().multiply(twist.clone().invert());
    if (e.kind === "self") return { q: P.clone().multiply(swing).multiply(part(twist, 1 - e.part * (1 - NEAR))), from, to, k: 1 };
    // Half a bend. A turn around the limb is spread by the twist helpers; where there are none above the joint, it's halved too.
    const turn = e.key === "shoulder" || e.key === "hip" ? NEAR / 2 : .5;
    let q, k = 1;
    if (e.key === "wrist") { const fore = s.head[e.i].clone().sub(s.head[e.p]).normalize(), t = around(rel, fore); q = P.clone().multiply(part(rel.multiply(t.clone().invert()), .5)).multiply(t); }
    else q = P.clone().multiply(part(swing, .5)).multiply(part(twist, turn));
    if (how) {
      const out = d.clone().applyQuaternion(P).sub(d.clone().applyQuaternion(self)).multiplyScalar(.5), own = how.joints?.[e.key] || {}, usual = USUAL[e.key];
      k += (usual[0] + (own.full || 0) * .22) * out.length();
      to.addScaledVector(out, (usual[1] + (own.fold || 0) * .4) * size[z].r);
    }
    return { q, from, to, k };
  });
}

/** What every bone, and after them every helper, does to a point at rest. how: the settings of the rig, or null to only turn the bones. */
export const matrices = (m, s, r, how = null) => [...plainly(m, s, r), ...helpers(m, s, r, how).map(({ q, from, to, k }) => carry(q, from, to, k))];
