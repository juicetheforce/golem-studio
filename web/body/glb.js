// Writes a body with its skeleton as one GLB file, the format Godot, Blender and every other 3D program opens.
import { normals } from "./mesh.js";

const FLOAT = 5126, UINT = 5125, USHORT = 5123, UBYTE = 5121, ARRAY = 34962, INDEX = 34963;

/**
 * m: the base mesh; S: the built body; scale: how much bigger it gets than it was built. The body stands at rest with its feet on the
 * ground at 0, in metres, facing +Z, as glTF asks. Only the skeleton's own bones go in, not the page's extra ones.
 */
export function glbOf(m, S, { scale = 1, name = "Body" } = {}) {
  const p = Float32Array.from(S.p, (v) => v * scale), head = S.head.map((v) => v.toArray().map((x) => x * scale)), bones = m.bones, views = [], accessors = [], bins = [];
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
  // Four weights of a point have to come to exactly 1, and a weight of 0 has to name bone 0.
  const si = m.si.slice(), sw = m.sw.slice();
  for (let i = 0; i < sw.length; i += 4) {
    const sum = sw[i] + sw[i + 1] + sw[i + 2] + sw[i + 3];
    let big = i;
    for (let z = i; z < i + 4; z++) { if (sw[z] > sw[big]) big = z; if (!sw[z]) si[z] = 0; }
    sw[big] += 65535 - sum;
  }
  const inverse = new Float32Array(bones.length * 16);
  head.forEach((h, i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -h[0], -h[1], -h[2], 1], i * 16));
  const skin = m.idx.slice(0, m.bodyTris * 3), eyes = m.idx.slice(m.bodyTris * 3);
  const attributes = {
    POSITION: put(p, "VEC3", FLOAT, m.n, ARRAY, { min: ends(Math.min), max: ends(Math.max) }),
    NORMAL: put(normals(m, p), "VEC3", FLOAT, m.n, ARRAY),
    JOINTS_0: put(si, "VEC4", UBYTE, m.n, ARRAY),
    WEIGHTS_0: put(sw, "VEC4", USHORT, m.n, ARRAY, { normalized: true }),
  };
  const faces = (list) => put(list, "SCALAR", UINT, list.length, INDEX), bind = put(inverse, "MAT4", FLOAT, bones.length);
  const nodes = bones.map((b, i) => {
    const up = m.parents[i], children = bones.map((_, k) => k).filter((k) => m.parents[k] === i);
    return { name: b, translation: up < 0 ? head[i] : head[i].map((v, z) => v - head[up][z]), ...(children.length ? { children } : {}) };
  });
  const roots = bones.map((_, i) => i).filter((i) => m.parents[i] < 0);
  nodes.push({ name, mesh: 0, skin: 0 });
  const clay = (label, color, rough) => ({ name: label, pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0, roughnessFactor: rough } });
  const json = {
    asset: { version: "2.0", generator: "Golem Studio" }, scene: 0, scenes: [{ nodes: [...roots, nodes.length - 1] }], nodes,
    meshes: [{ name, primitives: [{ attributes, indices: faces(skin), material: 0 }, { attributes, indices: faces(eyes), material: 1 }] }],
    materials: [clay("Skin", [.5, .36, .3], .62), clay("Eyes", [.75, .74, .72], .3)],
    skins: [{ joints: bones.map((_, i) => i), inverseBindMatrices: bind, skeleton: roots[0] }], accessors, bufferViews: views, buffers: [{ byteLength: at }],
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
