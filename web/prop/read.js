// Reads a GLB, as Blender, Meshy, Tripo and most other programs write it: every mesh in it as one list of points and triangles,
// standing where the file puts it, and the materials and pictures as they are. No page code here.

const KINDS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const MOST = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
// What a file may need without which its shape can still be read.
const FINE = /^(KHR_mesh_quantization|KHR_materials_|KHR_texture_|EXT_texture_|MSFT_texture_)/;
export const MAX_TRIANGLES = 3e6;

const no = (text) => { throw new Error(text); };

/** The two chunks of the file: what it says, and its data. */
function open(file) {
  const d = new DataView(file), broken = "This GLB file is damaged or isn't whole.";
  if (file.byteLength < 20 || d.getUint32(0, true) !== 0x46546c67) no("That isn't a GLB file.");
  if (d.getUint32(4, true) !== 2) no("This GLB file is of an old kind. Save it again as glTF 2.0.");
  let json = null, bin = null;
  for (let at = 12; at + 8 <= file.byteLength;) {
    const long = d.getUint32(at, true), kind = d.getUint32(at + 4, true);
    if (at + 8 + long > file.byteLength) no(broken);
    if (kind === 0x4e4f534a) try { json ??= JSON.parse(new TextDecoder().decode(new Uint8Array(file, at + 8, long))); } catch { no(broken); }
    else if (kind === 0x004e4942) bin ??= [at + 8, long];
    at += 8 + long;
  }
  return [json || no(broken), bin || [0, 0]];
}

const unit = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const times = (a, b) => unit().map((_, i) => { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k]; return v; });
function placed({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: [a, b, c] = [1, 1, 1] }) {
  if (matrix) return matrix;
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, ...t, 1];
}

/**
 * { n, p: 3 per point, normal: 3 or null, uv, uv2: 2 per point or null, color: 4 or null, idx: 3 per triangle, pieces: [{ name, material, from, to }] (runs of
 * triangles), materials, textures, samplers, images: [{ mimeType, bytes }], extensions, required }. Throws, in words for the person, when it can't be read.
 */
export function read(file) {
  const [json, [start, room]] = open(file), needs = (json.extensionsRequired || []).filter((e) => !FINE.test(e));
  if (needs.length) no(/draco|meshopt/i.test(needs.join()) ? "This GLB file is compressed in a way Golem can't open. Export it again without compression." : `Golem can't open this GLB file: it needs ${needs.join(", ")}.`);
  const bytesOf = (at) => {
    const v = json.bufferViews?.[at];
    if (!v || (v.buffer || 0) !== 0 || json.buffers?.[0]?.uri || (v.byteOffset || 0) + v.byteLength > room) no("This GLB file is damaged or isn't whole.");
    return [start + (v.byteOffset || 0), v.byteLength, v.byteStride || 0];
  };
  /** An accessor as plain numbers, one after another. */
  const numbers = (at) => {
    const a = json.accessors?.[at] || no("This GLB file is damaged or isn't whole."), wide = WIDE[a.type], out = new (a.componentType === 5126 || a.normalized ? Float32Array : KINDS[a.componentType])(a.count * wide), most = a.normalized ? MOST[a.componentType] : 1;
    const take = (view, offset, kind, width, count, put) => {
      const [from, long, stride] = bytesOf(view), size = KINDS[kind].BYTES_PER_ELEMENT, step = stride || size * width;
      if (count && offset + step * (count - 1) + size * width > long) no("This GLB file is damaged or isn't whole.");
      // Read at once where the data lies in a row, which is nearly always.
      const at0 = from + offset, whole = step === size * width && at0 % size === 0 ? new KINDS[kind](file, at0, count * width) : null, d = new DataView(file);
      const one = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[kind];
      for (let i = 0; i < count; i++) for (let k = 0; k < width; k++) put(i, k, whole ? whole[i * width + k] : d[one](at0 + i * step + k * size, true));
    };
    if (a.bufferView !== undefined) take(a.bufferView, a.byteOffset || 0, a.componentType, wide, a.count, (i, k, v) => { out[i * wide + k] = most === 1 ? v : Math.max(-1, v / most); });
    if (a.sparse) {
      const { count, indices: I, values } = a.sparse, which = new Uint32Array(count);
      take(I.bufferView, I.byteOffset || 0, I.componentType, 1, count, (i, _, v) => { which[i] = v; });
      take(values.bufferView, values.byteOffset || 0, a.componentType, wide, count, (i, k, v) => { if (which[i] < a.count) out[which[i] * wide + k] = most === 1 ? v : Math.max(-1, v / most); });
    }
    return [out, wide];
  };

  const found = [], seen = new Set();
  const walk = (at, up) => {
    const node = json.nodes?.[at];
    if (!node || seen.has(at)) return;
    seen.add(at);
    const here = times(up, placed(node)), mesh = json.meshes?.[node.mesh];
    // A mesh on a skeleton stands where its own points say, not where its node is.
    for (const part of mesh?.primitives || []) found.push({ part, name: node.name || mesh.name || "", M: node.skin === undefined ? here : unit() });
    for (const c of node.children || []) walk(c, here);
  };
  const scene = json.scenes?.[json.scene || 0];
  for (const r of scene?.nodes || (json.nodes || []).map((_, i) => i)) walk(r, unit());

  const all = [];
  let n = 0, t = 0;
  for (const { part, name, M } of found) {
    const mode = part.mode ?? 4, a = part.attributes || {};
    if (a.POSITION === undefined || mode < 4) continue;
    const [p] = numbers(a.POSITION), count = p.length / 3, listed = part.indices === undefined ? Uint32Array.from({ length: count }, (_, i) => i) : numbers(part.indices)[0];
    const long = mode === 4 ? Math.floor(listed.length / 3) : Math.max(0, listed.length - 2), idx = new Uint32Array(long * 3);
    for (let i = 0; i < long; i++) idx.set(mode === 4 ? [listed[i * 3], listed[i * 3 + 1], listed[i * 3 + 2]] : mode === 5 ? [listed[i], listed[i + 1 + (i % 2)], listed[i + 2 - (i % 2)]] : [listed[0], listed[i + 1], listed[i + 2]], i * 3);
    if (!long) continue;
    if (idx.some((v) => v >= count)) no("This GLB file is damaged or isn't whole.");
    all.push({ name, M, p, idx, count, long, material: part.material ?? -1, a });
    n += count; t += long;
    if (t > MAX_TRIANGLES) no(`This model has more than ${MAX_TRIANGLES / 1e6} million triangles. Make it lighter first, in the program it came from.`);
  }
  if (!t) no("There's no 3D model in this file.");

  const any = (k) => all.some((x) => x.a[k] !== undefined), list = (k, wide) => (any(k) ? new Float32Array(n * wide) : null);
  const out = { n, p: new Float32Array(n * 3), normal: list("NORMAL", 3), uv: list("TEXCOORD_0", 2), uv2: list("TEXCOORD_1", 2), color: list("COLOR_0", 4)?.fill(1) || null, idx: new Uint32Array(t * 3), pieces: [] };
  let v0 = 0, t0 = 0;
  for (const { name, M, p, idx, count, long, material, a } of all) {
    const turned = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]) < 0;
    for (let i = 0; i < count; i++) for (let z = 0; z < 3; z++) out.p[(v0 + i) * 3 + z] = M[z] * p[i * 3] + M[4 + z] * p[i * 3 + 1] + M[8 + z] * p[i * 3 + 2] + M[12 + z];
    for (let i = 0; i < long * 3; i += 3) { out.idx[t0 * 3 + i] = v0 + idx[i]; out.idx[t0 * 3 + i + 1] = v0 + idx[i + (turned ? 2 : 1)]; out.idx[t0 * 3 + i + 2] = v0 + idx[i + (turned ? 1 : 2)]; }
    const copy = (k, to, wide) => {
      if (a[k] === undefined) return;
      const [from, has] = numbers(a[k]);
      if (from.length / has !== count) no("This GLB file is damaged or isn't whole.");
      for (let i = 0; i < count; i++) for (let z = 0; z < Math.min(wide, has); z++) to[(v0 + i) * wide + z] = from[i * has + z];
    };
    copy("NORMAL", out.normal, 3); copy("TEXCOORD_0", out.uv, 2); copy("TEXCOORD_1", out.uv2, 2); copy("COLOR_0", out.color, 4);
    // Normals are only compared with each other, so it's enough that they turn along; a stretched mesh is rare.
    if (a.NORMAL !== undefined) for (let i = v0; i < v0 + count; i++) { const [x, y, z] = out.normal.subarray(i * 3, i * 3 + 3); for (let k = 0; k < 3; k++) out.normal[i * 3 + k] = M[k] * x + M[4 + k] * y + M[8 + k] * z; }
    out.pieces.push({ name, material, from: t0, to: t0 + long });
    v0 += count; t0 += long;
  }
  if (out.p.some((v) => !Number.isFinite(v))) no("This GLB file is damaged or isn't whole.");

  const images = (json.images || []).map((i) => {
    if (i.bufferView !== undefined) { const [from, long] = bytesOf(i.bufferView); return { mimeType: i.mimeType || "image/png", bytes: new Uint8Array(file, from, long) }; }
    const data = /^data:([^;,]+);base64,(.*)$/s.exec(i.uri || "");
    return data ? { mimeType: data[1], bytes: Uint8Array.from(atob(data[2]), (c) => c.charCodeAt(0)) } : null;
  });
  const ofLooks = (list = []) => list.filter((e) => /^(KHR_materials_|KHR_texture_|EXT_texture_|MSFT_texture_)/.test(e));
  return Object.assign(out, { materials: json.materials || [], textures: json.textures || [], samplers: json.samplers || [], images, extensions: ofLooks(json.extensionsUsed), required: ofLooks(json.extensionsRequired) });
}
