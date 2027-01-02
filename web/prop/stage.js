// A weapon or prop in 3D on the page: turning it, clicking a part, painting parts, pulling it by hand, with a character beside it for its size and
// the drawn side view laid over it. What is done to it goes to the page through `on`, which keeps it and hands it back with show().
import * as T from "../three/three.module.js";
import { OrbitControls } from "../three/OrbitControls.js";
import { el } from "../base.js";
import { Shaper, inside, labels, longest, normals } from "./shape.js";

const V3 = T.Vector3;
/** The straight views: where the camera stands. The side view is the widest side, as in Turnaround. */
export const FROM = { side: [0, 0, 1], front: [1, 0, 0], back: [0, 0, -1], top: [0, 1, .0001] };
export const COLORS = ["#45c4c6", "#b6a5f5", "#ffd27a", "#8fb7ff", "#f0a6b4", "#8fd694", "#e4edf5", "#d98f5c", "#5b7fd9", "#c46bb0", "#b9c45a", "#7a8c9e"];

export class Stage {
  /** on: { part(id), begin(), live(b), done(), paint(place), turned(view) }. Throws where the browser can't show 3D. */
  constructor(on) {
    this.on = on; this.tool = "look"; this.brush = .03; this.reach = .08; this.view = "side"; this.colors = "clay"; this.part = null; this.held = null;
    this.canvas = el("canvas", { class: "body3d", "aria-label": "The model in 3D. Drag to turn it, scroll to zoom." });
    this.ring = el("div", { class: "ring" });
    this.el = el("div", { class: "room" }, this.canvas, this.ring);
    const r = (this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = T.AgXToneMapping; r.toneMappingExposure = 1.25;
    this.scene = new T.Scene();
    this.scene.background = new T.Color("#232b3d");
    const cam = (this.camera = new T.PerspectiveCamera(14, 1, .01, 400)), ctl = (this.controls = new OrbitControls(cam, this.canvas));
    ctl.enableDamping = true;
    ctl.addEventListener("change", () => { this.dirty = true; if (this.view && !this.looking && this.way().distanceTo(this.from) > .01) { this.view = null; on.turned(null); } });
    this.scene.add(new T.HemisphereLight("#ffffff", "#5a5560", 1.1), cam);
    for (const [color, strong, at] of [["#fff4ea", 3, [-3.2, 2.6, 2]], ["#9db4ff", 1.1, [4, 1, -1]]]) { const l = new T.DirectionalLight(color, strong); l.position.set(...at); cam.add(l, l.target); }
    // The squares on the floor are half a metre.
    this.floor = new T.Group();
    const ground = new T.Mesh(new T.CircleGeometry(8, 64), new T.MeshStandardMaterial({ color: "#182434", roughness: 1 })), grid = new T.GridHelper(16, 32, "#3d566e", "#2a3c50");
    ground.rotation.x = -Math.PI / 2; ground.position.y = -.004; grid.position.y = -.002;
    this.floor.add(ground, grid);
    this.geometry = new T.BufferGeometry();
    this.mesh = new T.Mesh(this.geometry, []);
    this.mesh.frustumCulled = false;
    this.figure = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: "#8b98a8", roughness: .8 }));
    this.figure.visible = false;
    this.plate = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, opacity: .55, depthTest: false, toneMapped: false }));
    this.plate.visible = false; this.plate.renderOrder = 9;
    this.scene.add(this.floor, this.mesh, this.figure, this.plate);
    this.clay = new Map();
    this.canvas.addEventListener("webglcontextrestored", () => { this.dirty = true; });
    this.listen();
    new ResizeObserver(() => this.fit()).observe(this.el);
  }

  // --- what it shows ------------------------------------------------------------------------------------

  /** Shows a model (see ready()) as `b` says. quick: while something is dragged. label: other parts than b's, for a cut that's being tried. */
  show(model, b, { quick = false, label = null } = {}) {
    const other = this.model !== model, g = this.geometry;
    this.b = b;
    if (other) {
      this.model = model;
      this.shaper = new Shaper(model);
      for (const k of ["position", "normal"]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(model.n * 3), 3));
      for (const [k, from, wide] of [["uv", model.uv, 2], ["uv1", model.uv2, 2], ["color", model.color, 4]]) if (from) g.setAttribute(k, new T.BufferAttribute(from, wide)); else g.deleteAttribute(k);
      g.setIndex(new T.BufferAttribute(new Uint32Array(model.idx), 1));
      this.skins?.forEach((m) => { for (const t of Object.values(m)) if (t?.isTexture) t.dispose(); m.dispose(); });
      this.skins = null; this.laid = null; this.shape = null;
    }
    // A slider only moves points: what is built stays until something about it changes.
    if (!this.shape || this.shape.ops !== b.ops || ["shape", "grabs", "turn", "lean", "k", "soft"].some((k) => this.shape[k] !== b[k]) || (this.rough && !quick)) {
      this.built = this.shaper.build(b);
      g.attributes.position.array.set(this.built.p); g.attributes.position.needsUpdate = true;
      this.rough = quick && model.tris > 8e5;
      if (!this.rough) { g.attributes.normal.array.set(normals(model, this.built.p)); g.attributes.normal.needsUpdate = true; }
      this.shape = b;
    }
    this.label = label || labels(model, b.ops);
    this.lay();
    if (other) this.look(this.view || "side");
    this.place();
    this.dirty = true;
  }
  /** The triangles in the order of their part and material, each run with a colour of its own. */
  lay() {
    const { model, label, colors } = this, { idx, pieces } = model, real = colors === "file", key = [this.part, colors, this.b.parts.map((p) => p.id).join()].join("|");
    if (this.laid === label && this.laidAs === key) return;
    this.laid = label; this.laidAs = key;
    const ids = this.b.parts.map((p) => p.id), runs = real ? [...new Set(pieces.map((q) => q.material))] : [0], n = new Uint32Array(256 * runs.length), slot = (t, q) => (real ? runs.indexOf(q.material) * 256 : 0) + label[t];
    for (const q of pieces) { const s = slot(0, q) - label[0]; for (let t = q.from; t < q.to; t++) n[s + label[t]]++; }
    const start = new Uint32Array(n.length), out = this.geometry.index.array;
    this.geometry.clearGroups();
    const skins = [];
    for (let i = 0, at = 0; i < n.length; i++) {
      start[i] = at;
      if (n[i]) { this.geometry.addGroup(at * 3, n[i] * 3, skins.length); skins.push(real ? this.skin(runs[i >> 8]) : this.solid(ids.indexOf(i & 255), (i & 255) === this.part)); }
      at += n[i];
    }
    for (const q of pieces) { const s = slot(0, q) - label[0]; for (let t = q.from; t < q.to; t++) { const k = start[s + label[t]]++ * 3; out[k] = idx[t * 3]; out[k + 1] = idx[t * 3 + 1]; out[k + 2] = idx[t * 3 + 2]; } }
    this.geometry.index.needsUpdate = true;
    this.mesh.material = skins;
  }
  solid(i, on) {
    const color = this.colors === "parts" ? COLORS[Math.max(0, i) % COLORS.length] : "#b9bcc0", key = `${color} ${on}`;
    if (!this.clay.has(key)) this.clay.set(key, new T.MeshStandardMaterial({ color, roughness: .55, metalness: .05, side: T.DoubleSide, ...(on ? { emissive: color, emissiveIntensity: .32 } : {}) }));
    return this.clay.get(key);
  }
  /** A material as the file has it. */
  skin(at) {
    if (at < 0) return this.solid(0, false);
    this.skins ??= new Map();
    if (this.skins.has(at)) return this.skins.get(at);
    if (!this.scene.environment) this.scene.environment = this.room();
    const { materials, textures, images } = this.model, { pbrMetallicRoughness: m = {}, normalTexture, emissiveTexture, emissiveFactor = [0, 0, 0], alphaMode, alphaCutoff = .5, doubleSided } = materials[at] || {};
    const [r, g, b, a] = m.baseColorFactor || [1, 1, 1, 1];
    const tex = (t, colour = false) => {
      const of = t && textures[t.index], image = of && images[of.extensions?.EXT_texture_webp?.source ?? of.source];
      if (!image) return null;
      const url = URL.createObjectURL(new Blob([image.bytes], { type: image.mimeType })), map = new T.TextureLoader().load(url, () => { URL.revokeObjectURL(url); this.dirty = true; }, undefined, () => URL.revokeObjectURL(url));
      map.flipY = false; map.wrapS = map.wrapT = T.RepeatWrapping; map.channel = t.texCoord === 1 ? 1 : 0; map.anisotropy = 8;
      if (colour) map.colorSpace = T.SRGBColorSpace;
      return map;
    };
    const both = tex(m.metallicRoughnessTexture), made = new T.MeshStandardMaterial({
      color: new T.Color(r, g, b), map: tex(m.baseColorTexture, true), metalness: m.metallicFactor ?? 1, roughness: m.roughnessFactor ?? 1, metalnessMap: both, roughnessMap: both, normalMap: tex(normalTexture), vertexColors: !!this.model.color,
      emissive: new T.Color(...emissiveFactor), emissiveMap: tex(emissiveTexture, true), side: doubleSided ? T.DoubleSide : T.FrontSide, transparent: alphaMode === "BLEND", opacity: alphaMode === "BLEND" ? a : 1, alphaTest: alphaMode === "MASK" ? alphaCutoff : 0 });
    this.skins.set(at, made);
    return made;
  }
  /** Something for shiny metal to mirror: a dark room with a few bright walls. */
  room() {
    const s = new T.Scene(), make = new T.PMREMGenerator(this.renderer), wall = (color, strong, size, at) => { const w = new T.Mesh(new T.BoxGeometry(...size), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(strong) })); w.position.set(...at); s.add(w); };
    s.background = new T.Color("#39424f");
    wall("#ffffff", 5, [6, .1, 4], [0, 6, 1]); wall("#fff0e0", 4, [.1, 5, 3], [-6, 2, 2]); wall("#a9c0ff", 2.5, [.1, 5, 2], [6, 2, -2]); wall("#15181d", 1, [14, .1, 14], [0, -4, 0]);
    const out = make.fromScene(s, .03).texture;
    make.dispose();
    return out;
  }
  /** Someone beside it: { p, idx, tall } in metres, or nobody. */
  person(who) {
    if (this.who === who) return;
    this.who = who;
    this.figure.visible = !!who;
    if (who) { const g = new T.BufferGeometry(); g.setIndex(new T.BufferAttribute(who.idx, 1)); g.setAttribute("position", new T.BufferAttribute(who.p, 3)); g.computeVertexNormals(); g.computeBoundingBox(); this.figure.geometry.dispose(); this.figure.geometry = g; }
    this.place();
    if (this.view) this.look(this.view);
    this.dirty = true;
  }
  /** The side view as it was cut out, to lay over the model, or nothing. */
  drawing(canvas) {
    if (this.drawn === canvas) return;
    this.drawn = canvas;
    this.plate.material.map?.dispose();
    this.plate.material.map = null;
    if (canvas) { const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; this.plate.material.map = map; }
    this.plate.material.needsUpdate = true;
    this.place();
    this.dirty = true;
  }
  place() {
    if (!this.built) return;
    const { size } = this.built;
    if (this.who) { const b = this.figure.geometry.boundingBox; this.figure.position.x = -size[0] / 2 - .25 - b.max.x; }
    if (this.drawn) { const k = longest([size[0], size[1]]) / Math.max(this.drawn.width, this.drawn.height); this.plate.scale.set(this.drawn.width * k, this.drawn.height * k, 1); this.plate.position.set(0, (this.drawn.height * k) / 2, size[2] / 2); }
  }

  // --- the camera ---------------------------------------------------------------------------------------

  way() { return this.camera.position.clone().sub(this.controls.target).normalize(); }
  /** Turns to a straight view, with everything in sight. */
  look(view) {
    if (!this.built) return;
    const { size: [w, h, d] } = this.built, box = new T.Box3(new V3(-w / 2, 0, -d / 2), new V3(w / 2, h, d / 2)), from = new V3(...FROM[view]).normalize();
    if (this.figure.visible) box.union(this.figure.geometry.boundingBox.clone().translate(this.figure.position));
    const s = box.getSize(new V3()), [wide, high, deep] = view === "top" ? [s.x, s.z, s.y] : view === "front" ? [s.z, s.y, s.x] : [s.x, s.y, s.z], need = Math.max(high, wide / this.camera.aspect, .02) * 1.16, far = need / 2 / Math.tan((this.camera.fov * Math.PI) / 360) + deep / 2, to = box.getCenter(new V3());
    this.view = view; this.looking = true;
    this.camera.near = far / 200; this.camera.far = far * 20 + 30; this.camera.updateProjectionMatrix();
    this.controls.minDistance = far / 30; this.controls.maxDistance = far * 6;
    this.controls.target.copy(to);
    this.camera.position.copy(to).addScaledVector(from, far);
    this.controls.update();
    this.from = this.way();
    this.looking = false;
    this.dirty = true;
  }
  zoom(k) { const t = this.controls.target; this.camera.position.sub(t).multiplyScalar(1 / k).add(t); this.controls.update(); this.dirty = true; }
  fit() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.view) this.look(this.view);
    this.dirty = true;
  }

  // --- drawing ------------------------------------------------------------------------------------------

  /** Keeps drawing for as long as it's on the page. */
  wake() {
    if (this.awake) return;
    this.awake = true;
    this.fit();
    const frame = () => {
      if (!this.el.isConnected) { this.awake = false; return; }
      this.controls.update();
      if (this.dirty && this.built) { this.dirty = false; this.plate.visible = !!this.drawn && this.view === "side"; this.renderer.render(this.scene, this.camera); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  /** A small picture of what's shown, as an address of its own. */
  shot(w = 300, h = 240) {
    const { renderer: r, camera: cam } = this, was = { at: cam.position.clone(), to: this.controls.target.clone(), view: this.view, aspect: cam.aspect, near: cam.near, far: cam.far, size: r.getSize(new T.Vector2()), ratio: r.getPixelRatio(), who: this.figure.visible, floor: this.floor.visible, colors: this.colors, part: this.part };
    this.figure.visible = this.floor.visible = this.plate.visible = false; this.colors = "clay"; this.part = null; this.lay();
    r.setPixelRatio(1); r.setSize(w, h, false);
    cam.aspect = w / h;
    this.look("side");
    const far = cam.position.distanceTo(this.controls.target);
    cam.position.copy(this.controls.target).addScaledVector(new V3(.45, .2, 1).normalize(), far);
    cam.lookAt(this.controls.target); cam.updateMatrixWorld();
    r.render(this.scene, cam);
    const c = el("canvas", { width: w, height: h });
    c.getContext("2d").drawImage(r.domElement, 0, 0);
    this.figure.visible = was.who; this.floor.visible = was.floor; this.colors = was.colors; this.part = was.part; this.lay();
    r.setPixelRatio(was.ratio); r.setSize(was.size.x, was.size.y, false);
    Object.assign(cam, { aspect: was.aspect, near: was.near, far: was.far }); cam.updateProjectionMatrix();
    this.looking = true; cam.position.copy(was.at); this.controls.target.copy(was.to); this.controls.update(); this.looking = false; this.view = was.view;
    if (this.view) this.from = this.way();
    this.dirty = true;
    return c.toDataURL("image/jpeg", .8);
  }

  // --- the pointer --------------------------------------------------------------------------------------

  /** The spot of the model under the pointer: { t: its triangle, at: in the model's own space, world } or null. */
  under(e) {
    if (!this.built) return null;
    const r = this.canvas.getBoundingClientRect(), ray = new T.Raycaster(), { p } = this.built, { idx, tris, u } = this.model;
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    const { x: ox, y: oy, z: oz } = ray.ray.origin, { x: dx, y: dy, z: dz } = ray.ray.direction;
    let near = Infinity, hit = null;
    for (let t = 0; t < tris; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], e1x = p[b] - ax, e1y = p[b + 1] - ay, e1z = p[b + 2] - az, e2x = p[c] - ax, e2y = p[c + 1] - ay, e2z = p[c + 2] - az;
      const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
      if (det > -1e-14 && det < 1e-14) continue;
      const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, v = f * (sx * hx + sy * hy + sz * hz);
      if (v < 0 || v > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (dx * qx + dy * qy + dz * qz);
      if (w < 0 || v + w > 1) continue;
      const far = f * (e2x * qx + e2y * qy + e2z * qz);
      if (far > 0 && far < near) { near = far; hit = [t, a, b, c, v, w]; }
    }
    if (!hit) return null;
    const [t, a, b, c, v, w] = hit;
    return { t, at: [0, 1, 2].map((z) => u[a + z] * (1 - v - w) + u[b + z] * v + u[c + z] * w), world: new V3(ox + dx * near, oy + dy * near, oz + dz * near) };
  }
  /** How many screen points 1 metre is at a spot. */
  scale(world) { return this.el.clientHeight / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * Math.max(.001, world.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new V3())))); }
  /** Follows a press until it ends, wherever it goes. Leaving the page or the step ends it too. */
  follow(e, move, end) {
    const id = e.pointerId, mine = (f) => (q) => { if (q.pointerId === id) f(q); }, go = mine(move);
    const stop = () => { window.removeEventListener("pointermove", go); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); this.controls.enabled = true; this.stopFollowing = null; end(); this.dirty = true; }, up = mine(stop);
    this.stopFollowing = stop;
    this.controls.enabled = false;
    window.addEventListener("pointermove", go); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  circle(e, hit) {
    const on = (this.tool === "paint" || this.tool === "grab") && !!hit, r = this.canvas.getBoundingClientRect();
    this.ring.style.display = on ? "block" : "none";
    if (!on) return;
    const wide = 2 * (this.tool === "paint" ? this.brush : this.reach) * this.b.k * this.scale(hit.world);
    Object.assign(this.ring.style, { left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px`, width: `${wide}px`, height: `${wide}px` });
  }
  listen() {
    const c = this.canvas;
    let press = null, waiting = false;
    c.addEventListener("pointerdown", (e) => {
      press = null;
      if (e.button || !this.built || this.stopFollowing) return;
      if (this.tool === "part") { press = [e.clientX, e.clientY]; return; }
      if (this.tool !== "paint" && this.tool !== "grab") return;
      const hit = this.under(e);
      if (!hit) return;             // beside the model the same drag turns it
      e.preventDefault(); e.stopImmediatePropagation();
      if (this.tool === "grab") this.grab(e, hit); else this.paint(e, hit);
    }, true);
    c.addEventListener("pointerup", (e) => {
      if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 6) return;
      const hit = this.under(e);
      if (hit) this.on.part(this.label[hit.t]);
    });
    c.addEventListener("pointermove", (e) => {
      if (this.tool === "look" || e.pointerType !== "mouse" || waiting || !this.built || (e.buttons && !this.stopFollowing)) return;
      waiting = true;
      setTimeout(() => { waiting = false; if (this.tool === "look" || this.held) return; const hit = this.under(e); this.circle(e, hit); c.style.cursor = this.tool === "part" && hit ? "pointer" : ""; }, 40);
    });
    c.addEventListener("pointerleave", () => { this.ring.style.display = "none"; });
  }
  paint(e, hit) {
    const all = [], round = (v) => Math.round(v * 1e4) / 1e4, r = this.brush;
    const add = (at) => { const last = all.at(-1); if (last && Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) < r / 4) return; all.push(at.map(round)); this.on.paint([...all], r, false); };
    this.on.begin();
    add(hit.at);
    this.follow(e, (q) => { const h = this.under(q); if (h) add(h.at); }, () => this.on.paint([...all], r, true));
  }
  grab(e, hit) {
    const k = this.scale(hit.world), right = new V3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new V3().setFromMatrixColumn(this.camera.matrixWorld, 1), { b, built } = this, round = (v) => Math.round(v * 1e5) / 1e5, one = { at: hit.at.map(round), r: this.reach };
    this.held = "grab";
    this.ring.style.display = "none";
    this.on.begin();
    this.follow(e, (q) => {
      const v = right.clone().multiplyScalar((q.clientX - e.clientX) / k).addScaledVector(up, -(q.clientY - e.clientY) / k);
      this.on.live({ ...b, grabs: [...b.grabs, { ...one, by: inside(built, v.toArray()).map(round) }] }, true);
    }, () => { this.held = null; this.on.done(); });
  }
}
