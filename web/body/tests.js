// The test poses: each bends one kind of joint as far as it goes, so a flaw in the rig shows. Studios call this a range of motion test.
// A pose is in degrees, as in pose.js, and starts from the A-pose; `trunk` and `head` turn and lean the back and the head.
import * as T from "../three/three.module.js";
import { Rig, ease, turn } from "./mesh.js";
import { raise } from "./moves.js";
import { APOSE, posed } from "./pose.js";

const Q = T.Quaternion;
/** id: [name on the page, the pose]. */
export const TESTS = {
  elbows: ["Elbows bent", { elbowx: 105, armx: 12 }],
  knees: ["Knees bent", { legx_l: 75, kneex_l: 125, arm: 4 }],
  up: ["Arms up", { arm: 128, elbowx: -42, armx: 4 }],
  forward: ["Arms forward", { arm: -28, armx: 88, wrist: -45 }],
  squat: ["Deep squat", { legx: 112, kneex: 128, leg: 16, armx: 75, arm: -22, lean: 22 }],
  kick: ["High kick", { legx_l: 112, kneex_l: 4, elbowx: 40, lean: -8 }],
  twist: ["Twist", { trunk: 48, head: 42, armx_l: 45, armx_r: -25 }],
};
export const isTest = (id) => id in TESTS;
/** Seconds one test takes, from standing to the pose and back. */
export const LONG = 4;

/** The built body at time t (0 to 1) of a test: standing at both ends, the whole pose in the middle. own: the body before it was put in its stance. */
export function testAt(m, own, s, id, t) {
  const how = TESTS[id][1], full = posed(m, own, { ...APOSE, ...both(how) }), k = ease((t < .5 ? t : 1 - t) / .42);
  for (const [i, b] of ["spine_01", "spine_02", "spine_03"].entries()) if (how.trunk) full.q[m.at[b]].premultiply(turn("y", how.trunk * [.25, .35, .4][i]));
  if (how.head) { full.q[m.at.neck_01].premultiply(turn("y", how.head * .45)); full.q[m.at.head].premultiply(turn("y", how.head * .55)); }
  // From turns against the body's first rest to turns against the stance it has now.
  full.world();
  const r = new Rig(m, s);
  r.w.forEach((w, i) => w.copy(full.w[i]).multiply(s.turned[i].clone().invert()));
  r.local();
  r.q.forEach((q) => q.copy(new Q().slerp(q, k)));
  r.world();
  raise(m, s, r);
  return grounded(m, s, r.local());
}
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (/_[lr]$|^(lean|trunk|head)$/.test(k) ? [[k, v]] : [[k + "_l", v], [k + "_r", v]])));
const SOLES = ["foot_l", "foot_r", "ball_l", "ball_r"];
function grounded(m, s, r) {
  const now = r.world().places();
  r.move.y -= Math.min(...SOLES.map((b) => now[m.at[b]].y - s.head[m.at[b]].y));
  return r;
}
