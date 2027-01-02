// Writes a weapon or prop as one GLB file: a node for every part, with the materials and pictures it came with.

const FLOAT = 5126, UINT = 5125, ARRAY = 34962, INDEX = 34963;
const CLAY = { name: "Clay", pbrMetallicRoughness: { baseColorFactor: [.6, .6, .6, 1], metallicFactor: 0, roughnessFactor: .7 } };

/**
 * model: as read() gives it; p and normal: where its points are now, in metres; label: which part each triangle belongs to;
 * parts: [{ id, name }]. A part without triangles is left out.
 */
export function write(model, { p, normal, label, parts, name = "Model" }) {
  const views = [], accessors = [], bins = [];
  let at = 0;
  const keep = (bytes, target) => {
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...(target ? { target } : {}) });
    bins.push(bytes, new Uint8Array(pad));
    at += bytes.length + pad;
    return views.length - 1;
  };
  const put = (data, type, componentType, count, target, more = {}) => {
    accessors.push({ bufferView: keep(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), target), componentType, count, type, ...more });
    return accessors.length - 1;
  };
  const { idx, pieces } = model, clay = pieces.some((q) => q.material < 0) ? model.materials.length : -1, meshes = [], nodes = [], place = new Int32Array(model.n);
  for (const { id, name: called } of parts) {
    const primitives = [], materials = [...new Set(pieces.map((q) => q.material))];
    for (const material of materials) {
      const list = [], own = [];
      place.fill(-1);
      for (const q of pieces) if (q.material === material) for (let t = q.from; t < q.to; t++) if (label[t] === id) for (let c = t * 3; c < t * 3 + 3; c++) {
        const v = idx[c];
        if (place[v] < 0) { place[v] = own.length; own.push(v); }
        list.push(place[v]);
      }
      if (!list.length) continue;
      const some = (from, wide) => { const out = new Float32Array(own.length * wide); own.forEach((v, i) => { for (let z = 0; z < wide; z++) out[i * wide + z] = from[v * wide + z]; }); return out; }, P = some(p, 3), lo = [0, 1, 2].map(() => Infinity), hi = lo.map(() => -Infinity);
      for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
      const attributes = { POSITION: put(P, "VEC3", FLOAT, own.length, ARRAY, { min: lo, max: hi }), NORMAL: put(some(normal, 3), "VEC3", FLOAT, own.length, ARRAY) };
      for (const [k, from, wide] of [["TEXCOORD_0", model.uv, 2], ["TEXCOORD_1", model.uv2, 2], ["COLOR_0", model.color, 4]]) if (from) attributes[k] = put(some(from, wide), `VEC${wide}`, FLOAT, own.length, ARRAY);
      primitives.push({ attributes, indices: put(Uint32Array.from(list), "SCALAR", UINT, list.length, INDEX), material: material < 0 ? clay : material });
    }
    if (!primitives.length) continue;
    meshes.push({ name: called, primitives });
    nodes.push({ name: called, mesh: meshes.length - 1 });
  }
  // When a picture wasn't in the file, the materials are kept as plain colors.
  const whole = model.images.every(Boolean), images = whole ? model.images.map((i) => ({ bufferView: keep(i.bytes), mimeType: i.mimeType })) : [];
  const bare = ({ name: called, pbrMetallicRoughness: { baseColorFactor, metallicFactor, roughnessFactor } = {}, doubleSided }) => ({ name: called, doubleSided, pbrMetallicRoughness: { baseColorFactor, metallicFactor, roughnessFactor } });
  const json = {
    asset: { version: "2.0", generator: "Golem Studio" }, scene: 0, scenes: [{ nodes: [nodes.length] }], nodes: [...nodes, { name, children: nodes.map((_, i) => i) }], meshes,
    materials: [...model.materials.map((m) => (whole ? m : bare(m))), ...(clay < 0 ? [] : [CLAY])], ...(images.length ? { images, textures: model.textures, ...(model.samplers.length ? { samplers: model.samplers } : {}) } : {}),
    ...(whole && model.extensions.length ? { extensionsUsed: model.extensions } : {}), ...(whole && model.required.length ? { extensionsRequired: model.required } : {}), accessors, bufferViews: views, buffers: [{ byteLength: at }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json)), room = (4 - (text.length % 4)) % 4, size = 28 + text.length + room + at, out = new Uint8Array(size), d = new DataView(out.buffer);
  [0x46546c67, 2, size, text.length + room, 0x4e4f534a].forEach((v, i) => d.setUint32(i * 4, v, true));
  out.set(text, 20);
  out.fill(32, 20 + text.length, 20 + text.length + room);
  let o = 20 + text.length + room;
  d.setUint32(o, at, true); d.setUint32(o + 4, 0x004e4942, true);
  o += 8;
  for (const b of bins) { out.set(b, o); o += b.length; }
  return out;
}
