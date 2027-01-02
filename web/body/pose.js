// How a body stands, in degrees. The base body's own stance has bent elbows; the drawn figures stand in an A-pose, arms nearly
// straight and a little away from the body. A pose only turns bones, so the body keeps the shape it was given.
import * as T from "../three/three.module.js";
import { matrices } from "./helpers.js";
import { Rig, ease, even, skin, turn } from "./mesh.js";

const Q = T.Quaternion, ROUND = (v) => Math.round(v * 10) / 10;
/** The sliders of a pose, each for the left and the right side: [what it turns, name on the page, from, to]. 0 is the base body's own stance. */
export const TURNS = [["arm", "Arms up and down", -40, 55], ["armx", "Arms forward and back", -45, 90], ["elbowx", "Elbow bend", -50, 90], ["elbow", "Forearms in and out", -30, 30],
  ["palm", "Turn the palms", -90, 90], ["wrist", "Wrist bend", -60, 60], ["leg", "Legs apart", -12, 35], ["legx", "Legs forward and back", -35, 70], ["kneex", "Knee bend", 0, 100]];
export const LIMIT = Object.fromEntries(TURNS.map(([k, , lo, hi]) => [k, [lo, hi]]));
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => [[k + "_l", v], [k + "_r", v]]));
/** An A-pose, for a body without drawn views. */
export const APOSE = both({ arm: -3, elbowx: -38, leg: -2 });

/** The body with its bones turned. A turn is for one side (arm_l) or for both (armx); `lean` and `neckx` bend the back and the neck. */
export function posed(m, s, pose) {
  const r = new Rig(m, s);
  for (const [h, out] of [["l", 1], ["r", -1]]) {
    const v = (k) => pose[k + "_" + h] ?? pose[k] ?? 0, bone = (b) => s.head[m.at[b + h]];
    r.set("upperarm_" + h, turn("z", out * v("arm")).multiply(turn("x", -v("armx"))));
    r.set("lowerarm_" + h, turn("z", out * v("elbow")).multiply(turn("x", -v("elbowx"))));
    if (v("palm") || v("wrist")) r.set("hand_" + h, new Q().setFromAxisAngle(bone("hand_").clone().sub(bone("lowerarm_")).normalize(), (out * v("palm") * Math.PI) / 180).multiply(turn("x", -v("wrist"))));
    r.set("thigh_" + h, turn("z", out * v("leg")).multiply(turn("x", -v("legx"))));
    r.set("calf_" + h, turn("x", v("kneex")));
    r.set("foot_" + h, turn("z", -out * v("leg")).multiply(turn("x", v("legx") - v("kneex"))));
  }
  r.set("spine_01", turn("x", pose.lean || 0));
  r.set("neck_01", turn("x", (pose.neckx || 0) - (pose.lean || 0)));
  return r;
}

const SOLES = ["foot_l", "foot_r", "ball_l", "ball_r"];
/** The same, with its feet on the ground. */
export function standing(m, s, pose = APOSE) {
  const r = posed(m, s, pose).world(), now = r.places();
  r.move.y -= Math.min(...SOLES.map((b) => now[m.at[b]].y - s.head[m.at[b]].y));
  return r;
}

/** A built body whose own stance is this pose: skin and joints, for a file that other programs open. */
export function baked(m, s, pose) {
  const r = standing(m, s, pose), head = r.places();
  head[0].set(0, 0, 0);
  const M = matrices(m, s, r);      // first, because it's what gives the skin its helpers
  return { p: unfolded(m, skin(s.p, m.hi, m.hw, M, m.n), pose), head, tall: s.tall, turned: r.w };
}
/** The base body's elbows are bent, so straightening them folds the skin behind them. This smooths it, the more the further they were straightened. */
function unfolded(m, p, pose) {
  const list = [], much = [], arm = ["l", "r"].map((h) => [m.at["upperarm_" + h], m.at["lowerarm_" + h], ease(Math.abs(pose?.["elbowx_" + h] ?? pose?.elbowx ?? 0) / 38)]);
  for (let i = 0; i < m.body; i++) for (const [a, b, bent] of arm) {
    let up = 0, low = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) { if (m.si[k] === a) up = m.sw[k] / 65535; else if (m.si[k] === b) low = m.sw[k] / 65535; }
    const w = bent * ease(up * low * 8);
    if (w > .01) { list.push(i); much.push(w); }
  }
  for (const z of [0, 1, 2]) {
    const v = new Float32Array(m.body);
    for (let i = 0; i < m.body; i++) v[i] = p[i * 3 + z];
    for (let t = 0; t < 10; t++) { even(m, v, 1, .55, list); even(m, v, 1, -.57, list); }      // there and back, so the arm gets no thinner
    list.forEach((i, k) => { p[i * 3 + z] += (v[i] - p[i * 3 + z]) * much[k]; });
  }
  return p;
}

/** One pose for the whole body from the ones the fit found in each view: { view: { pose } }. Both sides get the same. null without any. */
export function poseOf(places) {
  const flat = ["front", "back"].map((v) => places?.[v]?.pose).filter(Boolean), side = ["left", "right"].map((v) => places?.[v]?.pose).filter(Boolean);
  if (!flat.length && !side.length) return null;
  const mean = (list, other) => { const l = list.filter((v) => v !== undefined); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : other; }, out = {};
  for (const k of ["arm", "elbow", "leg"]) out[k] = mean(flat.flatMap((p) => [p[k + "_l"], p[k + "_r"]]), APOSE[k + "_l"] || 0);
  for (const k of ["armx", "elbowx", "legx", "kneex"]) out[k] = mean(side.map((p) => p[k]), mean(flat.map((p) => p[k]), APOSE[k + "_l"] || 0));
  return both(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, ROUND(Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], v)))])));
}
