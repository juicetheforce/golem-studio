// Ready-made moves on any body: Mesh2Motion's human clips (CC0), packed by scripts/body-moves.mjs. They were made on another body,
// standing with its arms straight out, so every bone first gets the turn from this body's rest to theirs.
import * as T from "../three/three.module.js";
import { Rig, turn } from "./mesh.js";

const V3 = T.Vector3, Q = T.Quaternion;
/** The moves on the page: [name, clip]. */
export const MOVES = [["Idle", "idle-subtle"], ["Walk", "walk-relaxed"], ["Run", "jog"], ["Arms up", "jumping-jacks"], ["Squat and jump", "burpee"], ["Kick", "kick-front"], ["Sword swings", "sword-regular-combo"]];

export function loadMoves(m, meta, buf) { m.moves = { clips: meta.clips, data: new Int16Array(buf), rest: meta.rest.map((p) => new V3(...p)) }; }

const CHILD = { upperarm: "lowerarm", lowerarm: "hand", thigh: "calf", calf: "foot" }, FINGER = /^(thumb|index|middle|ring|pinky)_0(\d)_(l|r)$/;
const SOLES = ["foot_l", "foot_r", "ball_l", "ball_r"];
const handFrame = (h, at, s) => {
  const d = h[at["middle_01_" + s]].clone().sub(h[at["hand_" + s]]).normalize(), a = h[at["pinky_01_" + s]].clone().sub(h[at["index_01_" + s]]);
  a.addScaledVector(d, -a.dot(d)).normalize();
  return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(d, a, d.clone().cross(a)));
};
/** For every bone, the turn that takes it from this body's rest to the clips' rest. Trunk, head and feet keep this body's own posture. */
function toTheirs(m, s) {
  const H = s.head, G = m.moves.rest, out = [], dir = (h, a, b) => h[b].clone().sub(h[a]).normalize();
  const meet = (i, to) => { const P = out[m.parents[i]]; return new Q().setFromUnitVectors(dir(H, i, to).applyQuaternion(P), dir(G, i, to)).multiply(P); };
  m.bones.forEach((b, i) => {
    const n = b.match(/^(\w+?)_(l|r)$/), f = b.match(FINGER);
    if (n && CHILD[n[1]]) out[i] = meet(i, m.at[`${CHILD[n[1]]}_${n[2]}`]);
    else if (n && n[1] === "hand") out[i] = handFrame(G, m.at, n[2]).multiply(handFrame(H, m.at, n[2]).invert());
    else if (f) out[i] = f[2] < 3 ? meet(i, m.at[`${f[1]}_0${+f[2] + 1}_${f[3]}`]) : out[m.parents[i]].clone();
    else out[i] = new Q();
  });
  return out;
}

/** The body at time t (0 to 1) of a clip, as a Rig. */
export function pose(m, s, clip, t) {
  const r = new Rig(m, s), theirs = (s.toTheirs ??= toTheirs(m, s)), { clips, data: D, rest } = m.moves, c = clips[clip], N = m.bones.length, wide = N * 4 + 4;
  const x = Math.min(.99999, Math.max(0, t)) * (c.pictures - 1), a = Math.floor(x), k = x - a, o = c.at + a * wide;
  const turned = (i) => new Q(D[i] / 32767, D[i + 1] / 32767, D[i + 2] / 32767, D[i + 3] / 32767).normalize(), number = (i) => (D[o + N * 4 + i] * (1 - k) + D[o + wide + N * 4 + i] * k) / 4000;
  m.bones.forEach((_, i) => r.w[i].copy(turned(o + i * 4).slerp(turned(o + wide + i * 4), k)).multiply(theirs[i]));
  r.w[0].identity();
  r.local();
  // As far off the ground as in the clip, at this body's size.
  const size = s.head[m.at.thigh_l].y / rest[m.at.thigh_l].y;
  r.move.set(number(0), number(1), number(2)).multiplyScalar(size);
  const now = r.places();
  r.move.y += number(3) * size - Math.min(...SOLES.map((b) => now[m.at[b]].y - s.head[m.at[b]].y));
  return r;
}

/** How high and how wide a move gets, with room for hands and hair. */
export function span(m, s, clip) {
  let high = 0, wide = 0;
  for (let i = 0; i < 24; i++) for (const p of pose(m, s, clip, i / 24).places()) { high = Math.max(high, p.y); wide = Math.max(wide, Math.abs(p.x), Math.abs(p.z)); }
  return { high: high + .12, wide: wide * 2 + .3 };
}

/** Standing with the arms and legs a little out, so a pull reaches every side of them. */
export function standing(m, s) {
  const r = new Rig(m, s);
  for (const [h, out] of [["l", 1], ["r", -1]]) {
    r.set("upperarm_" + h, turn("z", -3 * out));
    r.set("thigh_" + h, turn("z", -2 * out));
    r.set("foot_" + h, turn("z", 2 * out));
  }
  r.world();
  const now = r.places();
  r.move.y -= Math.min(...SOLES.map((b) => now[m.at[b]].y - s.head[m.at[b]].y));
  return r;
}
