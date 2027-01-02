// Needs only node: how the body bends with its helper bones, in numbers, for slim, muscular and heavy bodies, in every test pose and
// move, and whether the GLB bends the same way.
//   node tests/check-rig.mjs [-v]
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as T from "../web/three/three.module.js";
import { Rig, load, skin } from "../web/body/mesh.js";
import { RIG, WIDE, matrices } from "../web/body/helpers.js";
import { glbOf } from "../web/body/glb.js";
import { MOVES, forFile, loadMoves, pose } from "../web/body/moves.js";
import { Builder, plain } from "../web/body/shape.js";
import { baked } from "../web/body/pose.js";
import { TESTS, testAt } from "../web/body/tests.js";

const wordy = process.argv.includes("-v"), folder = new URL("../web/body/", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, folder))), bin = (f) => { const b = gunzipSync(readFileSync(new URL(f, folder))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
const m = load(json("body.json"), bin("body.bin.gz"));
loadMoves(m, json("moves.json"), bin("moves.bin.gz"));
const B = new Builder(m);
const BODIES = { "a slim man": { ...plain("Man"), sliders: { muscle: -.5, weight: -.6 } }, "a muscular man": { ...plain("Man"), sliders: { muscle: 1.1, shoulders: .4, arms: .45 }, details: { definition: 1 } }, "a heavy man": { ...plain("Man"), sliders: { weight: 1 } },
  "a slim woman": { ...plain("Woman"), sliders: { weight: -.4 } }, "a strong woman": { ...plain("Woman"), sliders: { muscle: 1 }, details: { definition: .8 } }, "a heavy woman": { ...plain("Woman"), sliders: { weight: .9 } } };

const edges = (() => { const seen = new Set(), out = []; for (let i = 0; i < m.bodyTris * 3; i += 3) for (let k = 0; k < 3; k++) { const a = m.idx[i + k], b = m.idx[i + (k + 1) % 3], q = a < b ? a * m.n + b : b * m.n + a; if (!seen.has(q)) { seen.add(q); if (!(out.length % 1) ) out.push([a, b]); } } return out.filter((_, i) => i % 5 === 0); })();
const far = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
/** In 1000: how much of the skin is turned inside out, and how much is stretched to more than twice or squeezed to less than a third. */
function harm(rest, q, M, si, sw) {
  const wide = si.length / m.n, v = [0, 0, 0], cross = (p, i) => { const [a, b, c] = [m.idx[i] * 3, m.idx[i + 1] * 3, m.idx[i + 2] * 3], x = [0, 1, 2].map((z) => p[b + z] - p[a + z]), y = [0, 1, 2].map((z) => p[c + z] - p[a + z]); return [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; };
  let out = 0, all = 0, pulled = 0, pressed = 0;
  for (let i = 0; i < m.bodyTris * 3; i += 12) {
    const n = cross(rest, i), now = cross(q, i), a = m.idx[i];
    v.fill(0);
    for (let k = a * wide; k < (a + 1) * wide; k++) { if (!sw[k]) continue; const e = M[si[k]].elements; for (let z = 0; z < 3; z++) v[z] += sw[k] * (e[z] * n[0] + e[4 + z] * n[1] + e[8 + z] * n[2]); }
    all += 1; if (v[0] * now[0] + v[1] * now[1] + v[2] * now[2] < 0) out += 1;
  }
  for (const [a, b] of edges) { const k = far(q, a, b) / far(rest, a, b); if (k > 2) pulled += 1; else if (k < .33) pressed += 1; }
  return { out: (out / all) * 1000, pulled: (pulled / edges.length) * 1000, pressed: (pressed / edges.length) * 1000 };
}
/** How thick each joint is, as the mean distance of the skin around it. */
function rings(p, at) {
  const sum = m.extra.map(() => [0, 0]);
  for (let i = 0; i < m.body; i++) for (let k = i * WIDE; k < (i + 1) * WIDE; k++) {
    const z = m.hi[k] - m.bones.length, e = m.extra[z];
    if (z < 0 || e.kind !== "half" || m.hw[k] < 16000) continue;
    const h = at[e.i]; sum[z][0] += Math.hypot(p[i * 3] - h.x, p[i * 3 + 1] - h.y, p[i * 3 + 2] - h.z); sum[z][1] += 1;
  }
  return sum.map(([a, n]) => (n > 20 ? a / n : null));
}

const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);      // to run a few at the same time
for (const [who, body] of Object.entries(BODIES)) {
  if (only && !new RegExp(only).test(who)) continue;
  const own = B.build(body), S = baked(m, own, body.pose), still = matrices(m, S, new Rig(m, S), RIG), q0 = skin(S.p, m.hi, m.hw, still, m.n);
  let moved = 0, apart = 0, worst = { out: [0], pulled: [0], pressed: [0], thin: [9], thick: [0] }, was = { out: 0, pulled: 0, pressed: 0 }, sum = { out: 0, pulled: 0, pressed: 0 };
  for (let i = 0; i < q0.length; i++) moved = Math.max(moved, Math.abs(q0[i] - S.p[i]));
  const before = rings(S.p, S.head), list = [...Object.keys(TESTS).map((id) => [id, .5]), ...Object.keys(TESTS).map((id) => [id, .25]), ...MOVES.flatMap(([, c]) => [[c, .2], [c, .45], [c, .7]])];
  for (const [id, t] of list) {
    const r = TESTS[id] ? testAt(m, own, S, id, t) : pose(m, S, id, t), M = matrices(m, S, r, RIG), q = skin(S.p, m.hi, m.hw, M, m.n), plainly = skin(S.p, m.si, m.sw, M, m.n);
    // Helpers that don't move by themselves go where the bone they hang on goes.
    const held = skin(S.p, m.hi, m.hw, [...M.slice(0, m.bones.length), ...m.extra.map((e) => M[e.up])], m.n);
    for (let i = 0; i < held.length; i++) apart = Math.max(apart, Math.abs(held[i] - plainly[i]));
    const now = harm(S.p, q, M, m.hi, m.hw), old = harm(S.p, plainly, M, m.si, m.sw), at = r.places(), after = rings(q, at);
    for (const k of ["out", "pulled", "pressed"]) { if (now[k] > worst[k][0]) worst[k] = [now[k], id, t]; was[k] += old[k] / list.length; sum[k] += now[k] / list.length; }
    after.forEach((a, z) => { if (!a) return; const k = a / before[z]; if (k < worst.thin[0]) worst.thin = [k, m.extra[z].name, id, t]; if (k > worst.thick[0]) worst.thick = [k, m.extra[z].name, id, t]; });
  }
  const f = (x) => x.toFixed(1);
  if (wordy) console.log(JSON.stringify(worst, (k, v) => (typeof v === "number" ? +v.toFixed(2) : v)));
  say(moved < 2e-5, `${who} stands as it was shaped`);
  say(apart < 6e-4, `moved by the 53 bones alone, it's the body without helpers (${(apart * 1000).toFixed(2)} mm off at most)`);
  say(worst.thin[0] > .85 && worst.thick[0] < 1.2, `no joint gets thin or swells (${Math.round(worst.thin[0] * 100)} to ${Math.round(worst.thick[0] * 100)}% of its thickness)`);
  say(sum.out <= was.out + .5 && sum.pulled < was.pulled + 1 && sum.pressed < was.pressed + .2, `no more skin is harmed than without helpers: inside out ${f(sum.out)} in 1000 (${f(was.out)}), stretched ${f(sum.pulled)} (${f(was.pulled)}), squeezed ${f(sum.pressed)} (${f(was.pressed)})`);
}
// The GLB, read back the way another program does: every move in it bends the skin as the page does.
if (!only || /file/.test(only)) {
  const own = B.build(BODIES["a muscular man"]), S = baked(m, own, BODIES["a muscular man"].pose), how = { flex: 1.4, joints: { elbow: { full: .5, fold: -.3 } } }, scale = 1.9 / 1.75, file = glbOf(m, S, { scale, how, moves: forFile(m, S), name: "Test" });
  const size = new DataView(file.buffer).getUint32(12, true), g = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size))), body = file.slice(28 + size).buffer, N = g.skins[0].joints.length;
  const of = (i) => { const a = g.accessors[i], n = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]; return new ({ 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5125: Uint32Array }[a.componentType])(body, g.bufferViews[a.bufferView].byteOffset, n); };
  const A = g.meshes[0].primitives[0].attributes, p = of(A.POSITION), si = [of(A.JOINTS_0), of(A.JOINTS_1)], sw = [of(A.WEIGHTS_0), of(A.WEIGHTS_1)], bind = of(g.skins[0].inverseBindMatrices), up = g.nodes.map(() => -1);
  g.nodes.forEach((n, i) => n.children?.forEach((c) => { up[c] = i; }));
  let off = 0, full = 0;
  for (let i = 0; i < m.n; i++) { let sum = 0; for (const w of sw) for (let k = 0; k < 4; k++) sum += w[i * 4 + k]; if (sum !== 65535) full += 1; }
  for (const [k, a] of g.animations.entries()) for (const at of [.3, .8]) {
    const node = g.nodes.slice(0, N).map((n) => ({ t: new T.Vector3(...n.translation), r: new T.Quaternion(), s: new T.Vector3(1, 1, 1) })), when = of(a.samplers[0].input), i = Math.round(at * (when.length - 1));
    for (const c of a.channels) { const o = of(a.samplers[c.sampler].output), w = c.target.path === "rotation" ? 4 : 3; node[c.target.node][{ rotation: "r", translation: "t", scale: "s" }[c.target.path]].fromArray(o, i * w); }
    const world = []; for (let b = 0, left = N; left && b < 9 * N; b++) { const z = b % N; if (world[z] || (up[z] >= 0 && !world[up[z]])) continue; const M = new T.Matrix4().compose(node[z].t, node[z].r, node[z].s); world[z] = up[z] < 0 ? M : M.premultiply(world[up[z]]); left -= 1; }
    const M = world.map((w, b) => w.clone().multiply(new T.Matrix4().fromArray(bind, b * 16)).elements), page = skin(S.p, m.hi, m.hw, matrices(m, S, pose(m, S, MOVES[k][1], when[i] / when.at(-1)), how), m.n);
    for (let v = 0; v < m.n; v += 7) { const q = [0, 0, 0]; for (const [e, w] of sw.entries()) for (let f = v * 4; f < v * 4 + 4; f++) if (w[f]) { const x = M[si[e][f]]; for (let z = 0; z < 3; z++) q[z] += (w[f] / 65535) * (x[z] * p[v * 3] + x[4 + z] * p[v * 3 + 1] + x[8 + z] * p[v * 3 + 2] + x[12 + z]); }
      off = Math.max(off, Math.hypot(...q.map((x, z) => x - page[v * 3 + z] * scale))); }
  }
  say(off < 1e-4 && !full, `the GLB (${(file.length / 1e6).toFixed(1)} MB, ${N} bones, ${g.animations.map((a) => a.name).join(", ")}) bends as the page does (${(off * 1000).toFixed(3)} mm off at most)`);
  say(new Set(g.nodes.map((n) => n.name)).size === g.nodes.length, "and every bone has a name of its own");
  const save = process.argv.find((a) => a.startsWith("--save="))?.slice(7);
  if (save) (await import("node:fs")).writeFileSync(save, file);
}
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
