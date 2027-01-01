// Development only: write web/body/moves.bin.gz and web/body/moves.json, the moves a body is tested with.
//
// They are Mesh2Motion's human clips (CC0): per picture, how far each bone has turned from rest, in world directions, and how the
// hips moved. 24 pictures a second.
//   curl -L https://github.com/Mesh2Motion/mesh2motion-app/archive/refs/heads/main.tar.gz      (then unpack it)
//   curl -L https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-<newest>.tgz              (then unpack it, to read their files)
//   node scripts/body-moves.mjs <mesh2motion folder> <meshoptimizer folder>/meshopt_decoder.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import * as T from "../web/three/three.module.js";

const MOVES = ["idle-subtle", "walk-relaxed", "jog", "jumping-jacks", "burpee", "kick-front", "sword-regular-combo"];
const [from, decoder] = process.argv.slice(2);
if (!decoder) { console.error("usage: node scripts/body-moves.mjs <mesh2motion folder> <meshopt_decoder.mjs>"); process.exit(64); }
const { MeshoptDecoder } = await import(pathToFileURL(resolve(decoder)));
await MeshoptDecoder.ready;
const human = resolve(from, "static/assets/human"), out = new URL("../web/body/", import.meta.url);
const bones = JSON.parse(readFileSync(new URL("body.json", out))).bones;

/** A GLB file: its description, and a function that gives an accessor's numbers. */
function glb(file) {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), raw = b.subarray(28 + n), wide = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
  const read = { 5126: [4, (d, o) => d.readFloatLE(o)], 5122: [2, (d, o) => Math.max(-1, d.readInt16LE(o) / 32767)], 5120: [1, (d, o) => Math.max(-1, d.readInt8(o) / 127)], 5123: [2, (d, o) => d.readUInt16LE(o) / 65535] };
  return { j, numbers: (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], k = wide[a.type], packed = v.extensions?.EXT_meshopt_compression || v.extensions?.KHR_meshopt_compression, [size, get] = read[a.componentType];
    let bin = raw, base = v.byteOffset || 0;
    if (packed) {
      const d = new Uint8Array(packed.count * packed.byteStride);
      MeshoptDecoder.decodeGltfBuffer(d, packed.count, packed.byteStride, raw.subarray(packed.byteOffset || 0, (packed.byteOffset || 0) + packed.byteLength), packed.mode, packed.filter);
      bin = Buffer.from(d.buffer); base = 0;
    }
    const step = packed?.byteStride || v.byteStride || size * k, o = new Float32Array(a.count * k);
    for (let e = 0; e < a.count; e++) for (let c = 0; c < k; c++) o[e * k + c] = get(bin, base + (a.byteOffset || 0) + e * step + c * size);
    return o;
  } };
}
function tree(j) {
  const nodes = j.nodes.map((n) => { const x = new T.Object3D(); x.name = n.name; if (n.translation) x.position.fromArray(n.translation); if (n.rotation) x.quaternion.fromArray(n.rotation); if (n.scale) x.scale.fromArray(n.scale); return x; });
  j.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const root = new T.Object3D();
  for (const x of nodes) if (!x.parent) root.add(x);
  return { nodes, root };
}

// The pose the clips' own body was made in, from its skin.
const model = glb(resolve(human, "model.glb")), skin = model.j.skins[0], inverse = model.numbers(skin.inverseBindMatrices), rest = {};
skin.joints.forEach((n, i) => { const p = new T.Vector3(), q = new T.Quaternion(); new T.Matrix4().fromArray(inverse, i * 16).invert().decompose(p, q, new T.Vector3()); rest[model.j.nodes[n].name] = { p, q }; });

const TRACK = { rotation: [T.QuaternionKeyframeTrack, "quaternion"], translation: [T.VectorKeyframeTrack, "position"], scale: [T.VectorKeyframeTrack, "scale"] };
const bins = [], clips = {}, wide = bones.length * 4 + 4;
let at = 0;
for (const name of MOVES) {
  const g = glb(resolve(human, `animations/${name}.glb`)), { nodes, root } = tree(g.j), a = g.j.animations[0], ends = a.samplers.map((s) => g.j.accessors[s.input]);
  const start = Math.min(...ends.map((e) => e.min[0])), long = Math.max(...ends.map((e) => e.max[0])) - start, by = Object.fromEntries(nodes.map((x) => [x.name, x]));
  const tracks = a.channels.map((c) => { const s = a.samplers[c.sampler], [Kind, key] = TRACK[c.target.path]; return [nodes[c.target.node][key], new Kind("x", g.numbers(s.input), g.numbers(s.output)).createInterpolant()]; });
  const pictures = Math.round(long * 24) + 1, data = new Int16Array(pictures * wide);
  for (let f = 0; f < pictures; f++) {
    for (const [to, track] of tracks) to.fromArray(track.evaluate(start + (long * f) / (pictures - 1)));
    root.updateMatrixWorld(true);
    bones.forEach((b, i) => {
      const q = by[b] && rest[b] ? by[b].getWorldQuaternion(new T.Quaternion()).multiply(rest[b].q.clone().invert()).normalize() : new T.Quaternion();
      q.toArray().forEach((v, z) => { data[f * wide + i * 4 + z] = Math.round(v * 32767); });
    });
    const where = (b) => by[b].getWorldPosition(new T.Vector3()), p = where("pelvis").sub(rest.pelvis.p);
    const low = Math.min(...["foot_l", "foot_r", "ball_l", "ball_r"].map((b) => where(b).y - rest[b].p.y));
    [p.x, p.y, p.z, low].forEach((v, z) => { data[f * wide + bones.length * 4 + z] = Math.round(v * 4000); });
  }
  clips[name] = { at: at / 2, pictures, long: +long.toFixed(3) };
  bins.push(Buffer.from(data.buffer));
  at += data.byteLength;
}
writeFileSync(new URL("moves.bin.gz", out), gzipSync(Buffer.concat(bins), { level: 9 }));
writeFileSync(new URL("moves.json", out), JSON.stringify({ bones, rest: bones.map((b) => (rest[b] ? rest[b].p.toArray().map((v) => +v.toFixed(4)) : [0, 0, 0])), clips }));
console.log(Object.entries(clips).map(([k, c]) => `${k} ${c.long} s`).join(", "), `${Math.round(at / 1000)} KB before packing`);
