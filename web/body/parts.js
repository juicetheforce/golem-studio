// The parts of a body someone can click, and a few ready versions of each. A version says what it adds: to the points of a line
// (centimetres, from its first point on), to sliders (s) and to the small forms under the skin (d). One goes on top of what's there.
import { MOST, LINES, PARTS } from "./points.js";
import { SLIDERS } from "./mesh.js";
import { MUSCLES } from "./muscles.js";

export const PARTS_OF = {
  head: ["Head", { Bigger: { s: { head: .25 } }, Smaller: { s: { head: -.25 } }, "Stronger chin": { s: { chin: .45 } }, "Softer chin": { s: { chin: -.45 } } }],
  neck: ["Neck", { Longer: { s: { neck: .5 } }, Shorter: { s: { neck: -.5 } }, Slimmer: { s: { neckw: -.5 } }, Stronger: { s: { neckw: .6 } } }],
  collar: ["Collarbones", { Clearer: { d: { collar: .8 } }, Softer: { d: { collar: -.7 } } }],
  shoulders: ["Shoulders", { Wider: { s: { shoulders: .5 } }, Narrower: { s: { shoulders: -.5 } }, Rounder: { armtop: [.7, .6, .2], armfront: [.4, .2, 0], armback: [.4, .2, 0] }, Slimmer: { armtop: [-.6, -.5, -.2], armfront: [-.3, -.2, 0], armback: [-.3, -.2, 0] }, "More muscle": { d: { delts: .8 } } }],
  arms: ["Upper arms", { Fuller: { s: { upperarm: .5 } }, Slimmer: { s: { upperarm: -.5 } }, "More muscle": { s: { armmuscle: .3 }, d: { biceps: .6, triceps: .6 } }, Longer: { s: { arms: .5 } }, Shorter: { s: { arms: -.5 } } }],
  forearms: ["Forearms", { Fuller: { s: { forearm: .5 } }, Slimmer: { s: { forearm: -.5 } }, "More muscle": { d: { foreinner: .7, foreouter: .7, forethumb: .7 } }, "Inside fuller": { d: { foreinner: 1 } }, "Stronger ridge": { d: { forethumb: 1.1 } } }],
  chest: ["Chest", { "More muscle": { d: { pecs: .6, upchest: .4, pecedge: .5, gap: .4 }, who: "Man" }, Fuller: { s: { bsize: .4, pecs: .6 } }, Smaller: { s: { bsize: -.4, pecs: -.6 } }, Firmer: { s: { bfirm: .5 }, who: "Woman" }, Higher: { s: { blift: .5 }, who: "Woman" }, Lower: { s: { blift: -.5 }, who: "Woman" }, Deeper: { s: { tdepth: .5 }, who: "Man" }, Wider: { s: { upchest: .6 }, who: "Man" } }],
  ribs: ["Ribs", { Narrower: { s: { ribs: -.6 } }, Wider: { s: { ribs: .6 } }, Clearer: { d: { ribs: .8 } }, Softer: { d: { ribs: -.7 }, side: [0, .2, .4, .2] } }],
  waist: ["Waist", { Slimmer: { s: { waist: -.5 } }, Wider: { s: { waist: .5 } }, Higher: { s: { waistup: .5 } }, Lower: { s: { waistup: -.5 } }, Straighter: { side: [0, .4, 1.2, 1.7, 1.1, .2] }, Softer: { side: [0, .1, .5, .9, .8, .3] } }],
  belly: ["Belly", { Flatter: { front: [0, 0, 0, 0, -.2, -.6, -.9, -.3] }, Softer: { front: [0, 0, 0, 0, .2, .6, 1, .4], d: { abs: -.7, belly: -.6 } }, Fuller: { s: { belly: .5 } }, "More muscle": { s: { tone: .4 }, d: { abs: .9, belly: .5 } } }],
  hips: ["Hips", { Wider: { s: { hipw: .5 } }, Narrower: { s: { hipw: -.5 } }, Rounder: { side: [0, 0, 0, 0, .1, .6, 1.2, 1.2, .7, .2] }, Softer: { side: [0, 0, 0, .2, .6, .9, .7, .4, .2], front: [0, 0, 0, 0, 0, 0, .4, .2], d: { hipbone: -.8 } }, Lower: { side: [0, 0, 0, 0, -.2, -.5, .1, 1, 1.1, .5] } }],
  butt: ["Butt", { Fuller: { s: { butt: .5 } }, Smaller: { s: { butt: -.5 } }, Higher: { back: [0, 0, 0, 0, 0, .1, .7, .5, -.5] }, Rounder: { back: [0, 0, 0, 0, 0, -.1, .3, .9, .2] }, "More muscle": { d: { glutes: .8 } } }],
  thighs: ["Thighs", { Fuller: { s: { thigh: .5 } }, Slimmer: { s: { thigh: -.5 } }, "More muscle": { s: { legmuscle: .2 }, d: { thighfront: .6, thighouter: .6, thighknee: .6, thighinner: .4, thighback: .6 } }, "Fuller at the top": { side: [0, 0, 0, 0, 0, 0, .2, 1, 1.2, .4], inner: [.5, .9, .2], back: [0, 0, 0, 0, 0, 0, 0, 0, .7, .4] } }],
  knees: ["Knees", { Slimmer: { side: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -.3, -.5, -.3], inner: [0, 0, 0, -.3, -.5, -.3] }, Softer: { d: { knees: -.7 }, side: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, .2, .4, .3], inner: [0, 0, 0, .2, .4, .3] }, Clearer: { d: { knees: .8 } } }],
  calves: ["Calves", { Fuller: { s: { calf: .5 } }, Slimmer: { s: { calf: -.5 } }, "More muscle": { d: { calfinner: .7, calfouter: .7, shinside: .4 } }, Longer: { s: { shins: .4 } }, Shorter: { s: { shins: -.4 } }, Higher: { back: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, .3, .9, .1, -.4], side: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, .1, .5, 0, -.3] } }],
  back: ["Back", { Wider: { s: { lats: .5 } }, Narrower: { s: { lats: -.5 } }, "More muscle": { d: { traps: .7, blades: .6, lats: .8, lowback: .5, spine: .5 } }, Softer: { d: { traps: -.6, blades: -.6, lats: -.6, lowback: -.5, spine: -.6 }, back: [0, .1, .2, .3, .4, .3] }, "More curve": { back: [0, .2, .1, -.4, -.9, -.5, .2] } }],
  hands: ["Hands", { Bigger: { s: { hands: .3 } }, Smaller: { s: { hands: -.3 } } }],
  feet: ["Feet", { Bigger: { s: { feet: .3 } }, Smaller: { s: { feet: -.3 } } }],
};
export const MAX_DETAIL = 2;
/** A muscle can also be less than the body has; a groove or a bone can only be there or not. */
export const leastOf = (k) => (MUSCLES[k]?.[2] > 0 ? -1 : 0);
/** What lies under the skin, as the page lists it: [heading, [names]]. */
export const UNDER = [["Chest", ["pecs", "upchest", "pecedge", "gap"]], ["Belly", ["abs", "lowabs", "belly", "sides"]], ["Shoulders and arms", ["delts", "biceps", "triceps"]], ["Forearms", ["foreinner", "foreouter", "forethumb"]],
  ["Back", ["traps", "blades", "lats", "lowback", "spine"]], ["Glutes and thighs", ["glutes", "thighfront", "thighouter", "thighknee", "thighinner", "thighback"]], ["Lower legs", ["calfinner", "calfouter", "shinside"]]];
/** The same for one part, right under its versions. */
export const INSIDE = { collar: ["collar"], shoulders: ["delts"], arms: ["biceps", "triceps"], forearms: ["foreinner", "foreouter", "forethumb"], chest: ["pecs", "upchest", "pecedge", "gap"], ribs: ["ribs"],
  belly: ["abs", "lowabs", "belly", "sides"], waist: ["sides"], hips: ["hipbone"], butt: ["glutes", "dimples"], thighs: ["thighfront", "thighouter", "thighknee", "thighinner", "thighback"], knees: ["knees"],
  calves: ["calfinner", "calfouter", "shinside", "ankles"], back: ["traps", "blades", "lats", "lowback", "spine"] };
export const BONES = ["collar", "ribs", "hipbone", "dimples", "knees", "ankles"];
const has = (k, who) => !SLIDERS[k][3] || SLIDERS[k][3] === who;
/** The versions of a part for a woman's or a man's body: [[name, version], …]. */
export const versionsOf = (part, who) => Object.entries(PARTS_OF[part][1]).filter(([, v]) => !v.who || v.who === who);

/** Body b with `much` of a version on top. */
export function withVersion(b, v, much) {
  const o = structuredClone(b), put = (to, k, add, least, most) => { to[k] = Math.round(Math.max(least, Math.min(most, (to[k] || 0) + add * much)) * 1000) / 1000; };
  for (const [k, add] of Object.entries(v.s || {})) if (has(k, b.who)) put(o.sliders, k, add, SLIDERS[k][1], SLIDERS[k][2]);
  for (const [k, add] of Object.entries(v.d || {})) put(o.details, k, add, leastOf(k), MAX_DETAIL);
  for (const line of Object.keys(LINES)) (v[line] || []).forEach((add, i) => { if (add && !o.lock[line]?.includes(i)) put(o.points[line], i, add, -MOST, MOST); });
  return o;
}

/** Which part skin point i is on. rest, C: the body before its points were pulled, and its chart. */
export function partAt(m, rest, C, i) {
  const on = {};
  for (let z = 0; z < 4; z++) {
    const b = m.bones[m.si[i * 4 + z]], k = b === "head" ? "head" : /^(hand|thumb|index|middle|ring|pinky)/.test(b) ? "hands" : /^(foot|ball)/.test(b) ? "feet" : "";
    if (k) on[k] = (on[k] || 0) + m.sw[i * 4 + z] / 65535;
  }
  for (const k of ["head", "hands", "feet"]) if (on[k] > .5) return k;
  const w = [0, 1, 2, 3].map((o) => C.W[i * PARTS + o]), o = w.indexOf(Math.max(...w)), t = C.s[i * PARTS + o], side = Math.abs(C.D[o][i * 3]), ahead = C.D[o][i * 3 + 2];
  if (o === 2) return t < .3 ? "shoulders" : t < 1 ? "arms" : "forearms";
  if (o === 3) return "neck";
  if (o === 1) { if (t > -.2 && ahead < -.45) return "butt"; return t > -.17 ? "hips" : t > -.82 ? "thighs" : t > -1.14 ? "knees" : "calves"; }
  if (ahead < -.4) return t < .2 ? "butt" : "back";
  if (t > .88) return "collar";
  if (t > .62) return side > .86 ? "ribs" : "chest";
  if (t > .5) return "ribs";
  if (t > .24) return side > .62 ? "waist" : "belly";
  return side > .62 ? "hips" : "belly";
}

/** The sliders on the page, in groups that open one at a time. */
export const GROUPS = [
  ["Build", ["muscle", "weight", "age"]],
  ["Upper body", ["shoulders", "vshape", "twidth", "tdepth", "ttall", "ribs", "upchest", "lats"]],
  ["Chest", ["bsize", "bfirm", "blift", "bgap", "bfull", "pecs"]],
  ["Waist and belly", ["waist", "waistup", "belly", "tone"]],
  ["Hips and butt", ["hips", "hipw", "hipd", "butt"]],
  ["Arms", ["arms", "upperarm", "forearm", "armmuscle", "hands"]],
  ["Legs", ["legs", "shins", "thigh", "calf", "legmuscle", "feet"]],
  ["Head and neck", ["head", "headw", "headd", "chin", "neck", "neckw"]],
].map(([name, keys]) => [name, keys, (who) => keys.filter((k) => has(k, who))]);
