// Writes a body with its skeleton and its moves as one GLB file, the format Godot, Blender and every other 3D program opens.
import { RIG, WIDE, helped, helpers } from "./helpers.js";
import { Rig, normals } from "./mesh.js";

const FLOAT = 5126, UINT = 5125, USHORT = 5123, UBYTE = 5121, ARRAY = 34962, INDEX = 34963;

/**
 * What every bone and helper does in a move, against the one it hangs on: { times, turn, place, size }, each a list per bone.
 * pose(t): the body at a moment from 0 to 1.
 */
function played(m, S, how, { pose, long }, scale) {
  // 30 a second and the very end: Godot reads a move again at exactly those moments, and in between it would cut a fast arm's corner.
  const pictures = Math.ceil(long * 30 - .05) + 1, times = Float32Array.from({ length: pictures }, (_, i) => (i < pictures - 1 ? i / 30 : long));
  const N = m.bones.length, all = N + m.extra.length, up = [...m.parents, ...m.extra.map((e) => e.up)];
  const turn = Array.from({ length: all }, () => new Float32Array(pictures * 4)), place = Array.from({ length: all }, () => new Float32Array(pictures * 3)), size = Array.from({ length: all }, () => new Float32Array(pictures * 3));
  for (let i = 0; i < pictures; i++) {
    const r = pose(times[i] / long).world(), at = r.places(), more = helpers(m, S, r, how);
    // The root stays on the ground where the body is; how the hips move is in the pelvis.
    at[0] = S.head[0];
    for (let b = 0; b < all; b++) {
      const e = more[b - N], p = up[b], q = (e ? e.q : r.w[b]).clone(), v = (e ? e.to : at[b]).clone();
      if (p >= 0) { const back = r.w[p].clone().invert(); q.premultiply(back); v.sub(at[p]).applyQuaternion(back); }
      const T = turn[b], k = i * 4, flip = i && q.x * T[k - 4] + q.y * T[k - 3] + q.z * T[k - 2] + q.w * T[k - 1] < 0 ? -1 : 1;      // the same turn, the short way from the picture before
      T.set([q.x * flip, q.y * flip, q.z * flip, q.w * flip], k);
      place[b].set([v.x * scale, v.y * scale, v.z * scale], i * 3);
      size[b].fill(e ? e.k : 1, i * 3, i * 3 + 3);
    }
  }
  return { times, turn, place, size };
}

/**
 * m: the base mesh; S: the built body in its stance; scale: how much bigger it gets than it was built; how: the settings of its rig;
 * moves: [{ name, pose(t), long }]. The body stands at rest with its feet on the ground at 0, in metres, facing +Z, as glTF asks.
 * The helpers hang on the 53 bones, and the moves have them moving already, because no program moves them by itself.
 */
export function glbOf(m, S, { scale = 1, name = "Body", how = RIG, moves = [] } = {}) {
  helped(m);
  const p = Float32Array.from(S.p, (v) => v * scale), views = [], accessors = [], bins = [];
  const bones = [...m.bones, ...m.extra.map((e) => e.name)], parents = [...m.parents, ...m.extra.map((e) => e.up)], head = [...S.head, ...helpers(m, S, new Rig(m, S).world(), how).map((e) => e.from)].map((v) => v.toArray().map((x) => x * scale));
  let at = 0;
  const put = (data, type, componentType, count, target, more = {}) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...(target ? { target } : {}) });
    bins.push(bytes, new Uint8Array(pad));
    at += bytes.length + pad;
    accessors.push({ bufferView: views.length - 1, componentType, count, type, ...more });
    return accessors.length - 1;
  };
  const ends = (f) => [0, 1, 2].map((z) => { let v = p[z]; for (let i = z; i < p.length; i += 3) v = f(v, p[i]); return v; });
  // Two sets of four bones for each point, the strongest ones in the first. All eight come to exactly 1, and a weight of 0 names bone 0.
  const sets = [0, 4].map((from) => {
    const si = new Uint8Array(m.n * 4), sw = new Uint16Array(m.n * 4);
    for (let i = 0; i < m.n; i++) for (let k = 0; k < 4; k++) { const q = i * WIDE + from + k; if (m.hw[q]) { si[i * 4 + k] = m.hi[q]; sw[i * 4 + k] = m.hw[q]; } }
    return [si, sw];
  });
  const inverse = new Float32Array(bones.length * 16);
  head.forEach((h, i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -h[0], -h[1], -h[2], 1], i * 16));
  const skin = m.idx.slice(0, m.bodyTris * 3), eyes = m.idx.slice(m.bodyTris * 3);
  const attributes = {
    POSITION: put(p, "VEC3", FLOAT, m.n, ARRAY, { min: ends(Math.min), max: ends(Math.max) }),
    NORMAL: put(normals(m, p), "VEC3", FLOAT, m.n, ARRAY),
    ...Object.fromEntries(sets.flatMap(([si, sw], k) => [[`JOINTS_${k}`, put(si, "VEC4", UBYTE, m.n, ARRAY)], [`WEIGHTS_${k}`, put(sw, "VEC4", USHORT, m.n, ARRAY, { normalized: true })]])),
  };
  const faces = (list) => put(list, "SCALAR", UINT, list.length, INDEX), bind = put(inverse, "MAT4", FLOAT, bones.length);
  const nodes = bones.map((b, i) => {
    const up = parents[i], children = bones.map((_, k) => k).filter((k) => parents[k] === i);
    return { name: b, translation: up < 0 ? head[i] : head[i].map((v, z) => v - head[up][z]), ...(children.length ? { children } : {}) };
  });
  const roots = bones.map((_, i) => i).filter((i) => parents[i] < 0);
  nodes.push({ name, mesh: 0, skin: 0 });
  const animations = moves.map((move) => {
    const { times, turn, place, size } = played(m, S, how, move, scale), channels = [], samplers = [], input = put(times, "SCALAR", FLOAT, times.length, undefined, { min: [0], max: [times.at(-1)] });
    const add = (node, path, data, still, wide) => {
      if (data.every((v, i) => Math.abs(v - still[i % wide]) < 1e-6)) return;      // it stays as it is at rest
      samplers.push({ input, output: put(data, wide === 4 ? "VEC4" : "VEC3", FLOAT, data.length / wide), interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node, path } });
    };
    bones.forEach((_, i) => { add(i, "rotation", turn[i], [0, 0, 0, 1], 4); add(i, "translation", place[i], nodes[i].translation, 3); add(i, "scale", size[i], [1, 1, 1], 3); });
    return { name: move.name, channels, samplers };
  });
  const clay = (label, color, rough) => ({ name: label, pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0, roughnessFactor: rough } });
  const json = {
    asset: { version: "2.0", generator: "Golem Studio" }, scene: 0, scenes: [{ nodes: [...roots, nodes.length - 1] }], nodes,
    meshes: [{ name, primitives: [{ attributes, indices: faces(skin), material: 0 }, { attributes, indices: faces(eyes), material: 1 }] }],
    materials: [clay("Skin", [.5, .36, .3], .62), clay("Eyes", [.75, .74, .72], .3)],
    skins: [{ joints: bones.map((_, i) => i), inverseBindMatrices: bind, skeleton: roots[0] }], ...(animations.length ? { animations } : {}), accessors, bufferViews: views, buffers: [{ byteLength: at }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json)), room = (4 - (text.length % 4)) % 4, size = 12 + 8 + text.length + room + 8 + at;
  const out = new Uint8Array(size), d = new DataView(out.buffer);
  [0x46546c67, 2, size, text.length + room, 0x4e4f534a].forEach((v, i) => d.setUint32(i * 4, v, true));
  out.set(text, 20);
  out.fill(32, 20 + text.length, 20 + text.length + room);
  let o = 20 + text.length + room;
  d.setUint32(o, at, true); d.setUint32(o + 4, 0x004e4942, true);
  o += 8;
  for (const b of bins) { out.set(b, o); o += b.length; }
  return out;
}
