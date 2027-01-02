// The body in 3D on the page: turning it, pulling its points, grabbing its skin, clicking a part, playing a move, and the drawn
// views and a grid laid over it. What is changed goes to the page through `on`, which keeps it and hands it back with show().
import * as T from "../three/three.module.js";
import { OrbitControls } from "../three/OrbitControls.js";
import { el, fill } from "../base.js";
import { Bones } from "./bones.js";
import { RIG, WIDE, helped, helpers, matrices } from "./helpers.js";
import { Rig, skin } from "./mesh.js";
import { LINES, PARTS, spread } from "./points.js";
import { Builder, SIZE } from "./shape.js";
import { PARTS_OF, partAt } from "./parts.js";
import { pose, span } from "./moves.js";
import { LIMIT, baked, poseOf, posed, standing } from "./pose.js";
import { LONG, isTest, testAt } from "./tests.js";

// three.js lets four bones hold a point; here it's eight, in two sets of four.
const HELD = ["skinIndex", "skinIndex2"].flatMap((at, i) => ["x", "y", "z", "w"].map((k) => `getBoneMatrix(${at}.${k}) * ${["skinWeight", "skinWeight2"][i]}.${k}`)).join(" + ");
const eight = (shader) => {
  const put = (name, text) => { shader.vertexShader = shader.vertexShader.replace(`#include <${name}>`, text); };
  put("skinning_pars_vertex", "#include <skinning_pars_vertex>\nattribute vec4 skinIndex2;\nattribute vec4 skinWeight2;");
  put("skinbase_vertex", `mat4 held = ${HELD};`);
  put("skinnormal_vertex", "objectNormal = (held * vec4(objectNormal, 0.0)).xyz;");
  put("skinning_vertex", "transformed = (held * vec4(transformed, 1.0)).xyz;");
};
const V3 = T.Vector3, Q = T.Quaternion;
/** The four straight views: where the camera stands, and how much a picture turns to face it. */
export const ANGLE = { front: 0, left: Math.PI / 2, right: -Math.PI / 2, back: Math.PI };
const SKIN = [.50, .36, .30], LIT = [.22, .46, .52], WHITE = [.75, .74, .72], IRIS = [.16, .24, .30], PUPIL = [.02, .02, .03];
// Which way out the points of a line lie.
const OUT = { side: [1, 0, 0], inner: [-1, 0, 0], front: [0, 0, 1], back: [0, 0, -1], neckside: [1, 0, 0], neckfront: [0, 0, 1], neckback: [0, 0, -1],
  armtop: [.6, .8, 0], armunder: [-.6, -.8, 0], armfront: [0, 0, 1], armback: [0, 0, -1] };

// The joints to drag: name, bone that begins there, and which turns of the pose move it.
const JOINTS = [["Elbow", "lowerarm_", ["arm", "armx"]], ["Wrist", "hand_", ["elbow", "elbowx"]], ["Knee", "calf_", ["leg", "legx"]], ["Ankle", "foot_", ["kneex"]]];

/** A grid of squares of 10 cm, counted up from the ground. x0, y0: where the middle and the ground are; cm: screen points per centimetre. */
export function drawGrid(canvas, x0, y0, cm, tall) {
  const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(devicePixelRatio, 2), g = canvas.getContext("2d"), s = cm * 10;
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  if (!(s >= 5)) return;
  const lines = (big, color, wide) => {
    g.strokeStyle = color; g.lineWidth = wide; g.beginPath();
    for (let i = Math.ceil((y0 - h) / s); i <= y0 / s; i++) if ((i % 5 === 0) === big) { g.moveTo(0, y0 - i * s); g.lineTo(w, y0 - i * s); }
    for (let i = Math.ceil(-x0 / s); i <= (w - x0) / s; i++) if ((i % 5 === 0) === big) { g.moveTo(x0 + i * s, 0); g.lineTo(x0 + i * s, h); }
    g.stroke();
  };
  lines(false, "#0b0f1566", 1.6); lines(false, "#9ff3ff70", .8); lines(true, "#0b0f1599", 2.6); lines(true, "#9ff3ffcc", 1.3);
  g.font = "600 13px Outfit, system-ui, sans-serif"; g.textBaseline = "middle";
  for (let i = 0; i * 10 <= tall + 20; i += s < 14 ? 5 : s < 26 ? 2 : 1) {
    const y = y0 - i * s, text = String(i * 10);
    if (y < 8 || y > h - 4) continue;
    g.fillStyle = "#0b0f15cc"; g.fillRect(2, y - 9, g.measureText(text).width + 8, 18);
    g.fillStyle = "#d5f8ff"; g.fillText(text, 6, y);
  }
  g.strokeStyle = "#ffd27a"; g.lineWidth = 1.6; g.beginPath();
  for (const y of [y0, y0 - tall * cm]) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
}

export class Stage {
  /** on: { begin(), live(body), done(), part(name), turned(view) }. Throws where the browser can't show 3D. */
  constructor(m, on) {
    this.m = helped(m); this.on = on;
    this.tool = "part"; this.part = null; this.reach = 11; this.size = 9; this.locking = false; this.moving = null; this.speed = 1; this.time = 0; this.paused = false;
    this.sides = "both"; this.grid = false; this.overlay = 0; this.view = "front"; this.places = {}; this.plates = {};
    this.canvas = el("canvas", { class: "body3d", "aria-label": "The body in 3D. Drag to turn it, scroll to zoom." });
    this.lines = el("canvas", { class: "grid", hidden: true });
    this.dots = el("div", { class: "dots" });
    this.label = el("div", { class: "dot-name", hidden: true });
    this.joints = el("div", { class: "dots joints", hidden: true });
    this.el = el("div", { class: "room" }, this.canvas, this.lines, this.dots, this.joints, this.label);
    const r = (this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = T.AgXToneMapping; r.toneMappingExposure = 1.25;
    this.canvas.addEventListener("webglcontextrestored", () => { this.dirty = true; });
    this.scene = new T.Scene();
    this.scene.background = new T.Color("#232b3d");
    const cam = (this.camera = new T.PerspectiveCamera(12, 1, .5, 60)), ctl = (this.controls = new OrbitControls(cam, this.canvas));
    ctl.enableDamping = true; ctl.minDistance = 1.5; ctl.maxDistance = 30;
    ctl.addEventListener("change", () => { this.dirty = true; if (this.view && this.held !== "view" && this.from && this.away().distanceTo(this.from) > .02) this.leftView(); });
    ctl.addEventListener("end", () => { if (!this.view) on.turned(this.nearest()); });
    this.scene.add(new T.HemisphereLight("#ffffff", "#5a5560", 1.1), cam);
    for (const [color, strong, at] of [["#fff4ea", 3.1, [-3.2, 2.6, 2]], ["#9db4ff", 1.1, [4, 1, -1]]]) { const l = new T.DirectionalLight(color, strong); l.position.set(...at); cam.add(l, l.target); }
    const floor = this.floor = new T.Mesh(new T.CircleGeometry(6, 64), new T.MeshStandardMaterial({ color: "#182434", roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    const g = (this.geometry = new T.BufferGeometry()), all = m.bones.length + m.extra.length;
    g.setIndex(new T.BufferAttribute(m.idx, 1));
    for (const k of ["position", "normal", "color"]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(m.n * 3), 3));
    const held = new T.InterleavedBuffer(m.hi, WIDE), much = new T.InterleavedBuffer(m.hw, WIDE);
    for (const [k, from] of [["", 0], ["2", 4]]) { g.setAttribute("skinIndex" + k, new T.InterleavedBufferAttribute(held, 4, from)); g.setAttribute("skinWeight" + k, new T.InterleavedBufferAttribute(much, 4, from, true)); }
    // matrices() gives what each bone does to a point at rest, so the bones here only carry those.
    this.bones = Array.from({ length: all }, () => new T.Bone());
    this.mesh = new T.SkinnedMesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: .62 }));
    this.mesh.material.onBeforeCompile = eight;
    this.mesh.frustumCulled = false;
    this.mesh.bind(new T.Skeleton(this.bones, this.bones.map(() => new T.Matrix4())), new T.Matrix4());
    this.skeleton = new Bones(m);
    this.xray = false;          // whether the skeleton shows through the skin
    this.scene.add(this.mesh, this.skeleton.group);
    this.builder = new Builder(m);
    this.listen();
    new ResizeObserver(() => this.fit()).observe(this.el);
  }

  // --- what it shows ------------------------------------------------------------------------------------

  /** Shows a body. quick: while something is being dragged. */
  show(b, quick = false) {
    const was = this.builder.rest, shape = JSON.stringify([b.who, b.sliders, b.points, b.details, b.grabs]);
    this.body = b;
    this.quick = quick;
    // With only another pose or rig, the skin stays as it was built.
    if (shape !== this.shape || (this.rough && !quick)) {
      this.S = this.builder.build(b, quick);
      this.shape = shape;
      this.rough = quick;
      if (this.builder.rest !== was) this.spots = null;
    }
    this.color();
    if (!this.moving) this.stand();
    this.dirty = true;
  }
  /** The body with its stance as its rest, as the file has it: what the moves start from. */
  get rested() {
    const key = JSON.stringify(this.body.pose);
    if (this.bake?.S !== this.S || this.bake.key !== key) this.bake = { S: this.S, key, B: baked(this.m, this.S, this.body.pose) };
    return this.bake.B;
  }
  /** Which skin the bones carry. */
  lay(p) {
    if (this.laid === p) return;
    this.laid = p;
    const g = this.geometry;
    g.attributes.position.array.set(p);
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  }
  color() {
    const { m, S, geometry } = this, c = geometry.attributes.color.array, half = (m.n - m.body) / 2;
    for (let i = 0; i < m.body; i++) c.set(this.tool === "part" && this.part && partAt(m, this.builder.rest, this.builder.chart, i) === this.part ? LIT : SKIN, i * 3);
    for (const k of [0, 1]) {
      let front = -9, back = 9;
      const from = m.body + k * half;
      for (let a = from; a < from + half; a++) { front = Math.max(front, S.p[a * 3 + 2]); back = Math.min(back, S.p[a * 3 + 2]); }
      for (let a = from; a < from + half; a++) { const z = (front - S.p[a * 3 + 2]) / (front - back); c.set(z < .06 ? PUPIL : z < .13 ? IRIS : WHITE, a * 3); }
    }
    geometry.attributes.color.needsUpdate = true;
  }
  /** Standing at ease, or as the figure in the drawn view does when that is laid over the body. */
  stand() {
    const on = this.overlay > 0 && this.tool !== "joints" && this.view && this.places[this.view]?.pose, own = this.body.pose, same = on && (!own || JSON.stringify(own) === JSON.stringify(poseOf(this.places)));
    this.rig = same ? posed(this.m, this.S, on) : standing(this.m, this.S, own);
    // While something is dragged the bones carry the skin; once it's let go, it's the very skin that the file gets.
    if (same || this.quick) {
      this.lay(this.S.p);
      this.carry(this.S, this.rig);
      this.now = skin(this.S.p, this.m.hi, this.m.hw, this.M, this.m.body);
    } else {
      const B = this.rested;
      this.lay(B.p);
      this.carry(B, new Rig(this.m, B));
      this.now = B.p;
    }
  }
  /** s: the body at rest; how: the settings of its rig, or null to only turn the bones. */
  carry(s, rig, how = null) {
    this.M = matrices(this.m, s, rig, how);
    this.M.forEach((x, i) => this.bones[i].matrixWorld.copy(x));
    this.holding = { s, rig, how };
  }
  /** Plays a move or holds a test pose, or with null lets the body stand. */
  move(id) {
    const test = isTest(id);
    this.moving = id; this.time = test ? .5 : 0; this.paused = test;
    if (id) this.on.ticked?.(this.time);
    this.span = id ? span((t) => this.moment(t)) : null;
    if (!id) this.stand();
    if (this.view) this.look(this.view);
    this.dirty = true;
  }
  /** The bones at a moment (0 to 1) of what's playing. */
  moment(t) { return isTest(this.moving) ? testAt(this.m, this.S, this.rested, this.moving, t) : pose(this.m, this.rested, this.moving, t); }
  /** Lays the drawn views over the body: { front: canvas, … }, and where the body lies in each (from the fit). */
  pictures(canvases, places) {
    for (const p of Object.values(this.plates)) { p.material.map.dispose(); p.material.dispose(); p.geometry.dispose(); this.scene.remove(p); }
    this.plates = {}; this.places = places;
    for (const [view, c] of Object.entries(canvases)) {
      const at = places[view];
      if (!at) continue;
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      const p = new T.Mesh(new T.PlaneGeometry(c.width / at.k, c.height / at.k), new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, toneMapped: false })), a = ANGLE[view], x = (c.width / 2 - at.x) / at.k;
      p.rotation.y = a;
      p.position.set(Math.cos(a) * x, (at.y - c.height / 2) / at.k, -Math.sin(a) * x);
      p.renderOrder = 9;
      this.scene.add(p);
      this.plates[view] = p;
    }
    this.dirty = true;
  }

  // --- the camera ---------------------------------------------------------------------------------------

  away() { return this.camera.position.clone().sub(this.controls.target).normalize(); }
  nearest() { const d = this.away(); return Object.keys(ANGLE).reduce((a, b) => (d.x * Math.sin(ANGLE[b]) + d.z * Math.cos(ANGLE[b]) > d.x * Math.sin(ANGLE[a]) + d.z * Math.cos(ANGLE[a]) ? b : a)); }
  /** Turns to one of the straight views, with the whole body in sight, also while it moves. */
  look(view) {
    const a = ANGLE[view], high = Math.max(1.8, this.span?.high || 0), need = Math.max(high * 1.195, (this.span?.wide || 1.5) / this.camera.aspect), d = need / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.view = view;
    this.held = "view";
    this.controls.target.set(0, high / 2, 0);
    this.camera.position.set(Math.sin(a) * d, high / 2, Math.cos(a) * d);
    this.controls.update();
    this.held = null;
    this.from = this.away();
    if (!this.moving && this.S) this.stand();
    this.dirty = true;
  }
  leftView() { this.view = null; if (!this.moving) this.stand(); this.on.turned(null); }
  zoom(k) { const t = this.controls.target, d = this.camera.position.clone().sub(t); this.camera.position.copy(t).addScaledVector(d, 1 / k); this.controls.update(); this.dirty = true; }
  fit() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.view) this.look(this.view);
    this.dirty = true;
  }
  /** Where a place is on the screen, and how far from the camera. */
  screen(p) {
    const q = p.clone().project(this.camera);
    return [((q.x + 1) / 2) * this.el.clientWidth, ((1 - q.y) / 2) * this.el.clientHeight];
  }
  at(i) { return new V3(this.now[i * 3], this.now[i * 3 + 1], this.now[i * 3 + 2]); }

  // --- drawing ------------------------------------------------------------------------------------------

  /** Keeps drawing for as long as it's on the page. */
  wake() {
    if (this.awake) return;
    this.awake = true;
    this.fit();
    let last = performance.now();
    const frame = (n) => {
      if (!this.el.isConnected) { this.awake = false; return; }
      const dt = Math.min(.1, (n - last) / 1000);
      last = n;
      if (this.moving && this.S) {
        if (!this.paused) { this.time = (this.time + (dt * this.speed) / (isTest(this.moving) ? LONG : this.m.moves.clips[this.moving].long)) % 1; this.on.ticked?.(this.time); }
        this.lay(this.rested.p);
        this.carry(this.rested, this.moment(this.time), this.body.rig || RIG);
        this.dirty = true;
      }
      this.controls.update();
      if (this.dirty && this.S) { this.dirty = false; this.draw(); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  draw() {
    for (const [view, p] of Object.entries(this.plates)) { p.visible = this.overlay > 0 && view === this.view && !this.moving; p.material.opacity = this.overlay; }
    this.camera.updateMatrixWorld();
    this.placeDots();
    this.lines.hidden = !this.grid || !!this.moving;
    if (!this.lines.hidden) {
      const [x, y] = this.screen(new V3(0, 0, 0)), [, top] = this.screen(new V3(0, SIZE, 0)), tall = this.body.tall * 100;
      drawGrid(this.lines, x, y, (y - top) / tall, tall);
    }
    this.skeleton.group.visible = this.xray;
    if (this.xray) { const { s, rig, how } = this.holding; this.skeleton.show(rig, helpers(this.m, s, rig, how)); }
    this.renderer.render(this.scene, this.camera);
  }
  /**
   * Small pictures of bodies: built, drawn into a corner of the canvas and copied, all before the screen shows it. aim(i): where to look
   * from, { to, tall, from }. quick: as in show(). Gives a canvas per body, with one drawing per aim next to each other.
   */
  shots(bodies, w, h, aims, quick) {
    const { renderer: r, camera: cam } = this, was = { at: cam.position.clone(), q: cam.quaternion.clone(), aspect: cam.aspect, body: this.body, part: this.part, moving: this.moving, overlay: this.overlay }, k = r.getPixelRatio();
    const out = [], full = r.getSize(new T.Vector2());
    if (full.x * k < w || full.y * k < h) r.setSize(Math.max(full.x, w / k), Math.max(full.y, h / k), false);
    this.part = null; this.moving = null; this.overlay = 0; this.floor.visible = this.skeleton.group.visible = false;
    for (const p of Object.values(this.plates)) p.visible = false;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    r.setScissorTest(true);
    for (const b of bodies) {
      this.show(b, quick);
      const c = el("canvas", { width: w * aims.length, height: h }), g = c.getContext("2d");
      aims.forEach((aim, i) => {
        const { to, tall, from } = typeof aim === "function" ? aim() : aim;
        cam.position.copy(to).addScaledVector(from, tall / 2 / Math.tan((cam.fov * Math.PI) / 360));
        cam.lookAt(to);
        r.setViewport(0, 0, w / k, h / k);
        r.setScissor(0, 0, w / k, h / k);
        r.render(this.scene, cam);
        g.drawImage(r.domElement, 0, r.domElement.height - h, w, h, w * i, 0, w, h);
      });
      out.push(c);
    }
    r.setScissorTest(false);
    r.setSize(full.x, full.y, false);      // also sets the viewport back
    cam.aspect = was.aspect;
    cam.updateProjectionMatrix();
    cam.position.copy(was.at);
    cam.quaternion.copy(was.q);
    this.floor.visible = true;
    Object.assign(this, { part: was.part, moving: was.moving, overlay: was.overlay });
    if (was.body) this.show(was.body);
    return out;
  }
  /** Where to look from to see the whole body, turned by `a`. */
  static whole(a, room = 1.08) { return { to: new V3(0, SIZE / 2, 0), tall: SIZE * room, from: new V3(Math.sin(a), 0, Math.cos(a)) }; }
  /** Where to look from to see a part, as near to now as shows it well. */
  aim(part) {
    const { m } = this, lo = new V3(9, 9, 9), hi = new V3(-9, -9, -9), low = /hips|belly|butt|thighs/.test(part);
    for (let i = 0; i < m.body; i += 3) if (partAt(m, this.builder.rest, this.builder.chart, i) === part) { const p = this.at(i); if (/arms|hands/.test(part) && p.x < 0) continue; lo.min(p); hi.max(p); }
    const to = lo.clone().add(hi).multiplyScalar(.5), behind = /butt|back/.test(part);
    if (low) to.y += part === "thighs" ? -.04 : .1;
    let from = this.away().setY(0).normalize();
    if (behind && from.z > 0) from = new V3(.35, 0, -1).normalize(); else if (!behind && from.z < -.2) from = new V3(.25, 0, 1).normalize();
    return { to, tall: Math.max((hi.y - lo.y) * 1.5, (hi.x - lo.x) * 1.25, low ? .85 : .3), from };
  }

  // --- the points ---------------------------------------------------------------------------------------

  /** For each place on a line, the skin point there that lies furthest out. */
  findDots() {
    const { m } = this, { rest, chart: C } = this.builder, p = rest.p;
    this.spots = [];
    for (const [line, places] of Object.entries(LINES)) places.forEach(([name, t], n) => {
      const part = /^arm/.test(line) ? 2 : /^neck/.test(line) ? 3 : t > -.05 && line !== "inner" ? 0 : 1, d = new V3(...OUT[line]).normalize(), flat = (line === "front" || line === "back") && part === 0;
      let most = -9, at = -1;
      for (let v = 0; v < m.body; v++) {
        if (p[v * 3] < -.002 || C.W[v * PARTS + part] < .5) continue;
        const far = Math.abs(C.s[v * PARTS + part] - t);
        if (far > .05) continue;
        const e = C.D[part], q = e[v * 3] * d.x + e[v * 3 + 1] * d.y + e[v * 3 + 2] * d.z - far * 4 - (flat ? Math.abs(p[v * 3]) * 2 : 0);
        if (q > most) { most = q; at = v; }
      }
      if (at < 0) return;
      for (const side of /front|back/.test(line) && !/^arm/.test(line) && part !== 1 ? [1] : [1, -1]) {
        let v = at;
        if (side < 0) { let near = 9; for (let w = 0; w < m.body; w++) { const a = Math.hypot(p[w * 3] + p[at * 3], p[w * 3 + 1] - p[at * 3 + 1], p[w * 3 + 2] - p[at * 3 + 2]); if (a < near) { near = a; v = w; } } }
        this.spots.push({ line, n, name, v, part, side });
      }
    });
    for (const s of this.spots) {
      s.el = el("button", { type: "button", "aria-label": s.name + (s.side < 0 ? ", right side" : ""),
        onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.dragDot(e, this.closest(e, s)); },
        onpointerenter: () => this.name(s), onpointerleave: () => this.pulled || this.name(), onfocus: () => s.el.matches(":focus-visible") && this.name(s), onblur: () => this.name(),
        onkeydown: (e) => this.dotKey(e, s) });
    }
    fill(this.dots, this.spots.map((s) => s.el));
  }
  value(s) { return this.body.points[s.line][s.n] || 0; }
  isLocked(s) { return !!this.body.lock[s.line]?.includes(s.n); }
  lock(s) {
    const l = { ...this.body.lock }, was = l[s.line] || [];
    l[s.line] = was.includes(s.n) ? was.filter((x) => x !== s.n) : [...was, s.n];
    if (!l[s.line].length) delete l[s.line];
    this.on.begin(); this.on.live({ ...this.body, lock: l }); this.on.done();
  }
  /** Which way a point moves, in the world. */
  outward(s) {
    const e = this.builder.chart.D[s.part], { m } = this;
    let big = s.v * 4;
    for (let z = s.v * 4; z < s.v * 4 + 4; z++) if (m.sw[z] > m.sw[big]) big = z;
    return new V3(e[s.v * 3], e[s.v * 3 + 1], e[s.v * 3 + 2]).applyQuaternion(this.rig.w[m.si[big]]);
  }
  name(s) {
    this.label.hidden = !s;
    if (!s) return;
    this.label.textContent = s.name + (this.isLocked(s) ? ", locked" : "");
    this.put(...this.screen(this.at(s.v)));
  }
  put(x, y) { const w = this.label.offsetWidth; this.label.style.left = `${x + 16 + w > this.el.clientWidth ? x - 16 - w : x + 16}px`; this.label.style.top = `${y - 14}px`; }
  placeDots() {
    this.placeJoints();
    const on = this.tool === "points" && !this.moving;
    this.dots.hidden = !on;
    if (!on) return;
    if (!this.spots) this.findDots();
    for (const s of this.spots) {
      const p = this.at(s.v), away = this.camera.position.clone().sub(p).normalize().dot(this.outward(s)), seen = s === this.pulled || Math.abs(away) < .55;
      s.el.hidden = !seen;
      if (!seen) continue;
      const [x, y] = this.screen(p);
      s.el.style.left = `${x}px`; s.el.style.top = `${y}px`;
      s.el.className = [this.isLocked(s) ? "locked" : "", Math.abs(this.value(s)) > .02 ? "moved" : "", s === this.pulled ? "on" : ""].join(" ").trim();
    }
    if (this.pulled) this.name(this.pulled);
  }
  closest(e, s) {
    let near = 99, best = s;
    for (const x of this.spots) { if (x.el.hidden) continue; const r = x.el.getBoundingClientRect(), d = Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY); if (d < near - .5) { near = d; best = x; } }
    return best;
  }
  pullTo(s, v, from) { this.on.live({ ...this.body, points: spread(from, s.line, s.n, v - (from[s.line][s.n] || 0), this.reach, this.body.lock) }, true); }
  dragDot(e, s) {
    if (this.locking) { this.lock(s); this.name(s); return; }
    if (this.isLocked(s)) { this.name(s); return; }
    const from = this.body.points, was = this.value(s), p = this.at(s.v), [x1, y1] = this.screen(p), [x2, y2] = this.screen(p.clone().addScaledVector(this.outward(s), .05));
    const dx = (x2 - x1) / 5, dy = (y2 - y1) / 5, long = dx * dx + dy * dy || 1, { clientX: x0, clientY: y0 } = e;      // screen points per centimetre
    this.pulled = s;
    this.on.begin();
    this.follow(e, (q) => { const d = ((q.clientX - x0) * dx + (q.clientY - y0) * dy) / long; if (Math.abs(d) >= .02) this.pullTo(s, was + d, from); }, () => { this.pulled = null; this.name(); });
  }
  dotKey(e, s) {
    if (e.key.toLowerCase() === "l" || (this.locking && e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); this.lock(s); this.name(s); return; }
    const d = { ArrowUp: .1, ArrowRight: .1, ArrowDown: -.1, ArrowLeft: -.1 }[e.key];
    if (!d || this.isLocked(s)) return;
    e.preventDefault(); e.stopPropagation();
    this.on.begin(); this.pullTo(s, this.value(s) + d, this.body.points); this.on.done();
  }

  // --- the joints ---------------------------------------------------------------------------------------

  makeJoints() {
    this.handles = JOINTS.flatMap(([name, bone, turns]) => ["l", "r"].map((h) => ({ name, h, bone: bone + h, turns })));
    for (const j of this.handles) j.el = el("button", { type: "button", "aria-label": `${j.name}, ${j.h === "l" ? "left" : "right"}`, "data-id": j.bone,
      onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.dragJoint(e, j); },
      onpointerenter: () => this.nameJoint(j), onpointerleave: () => this.held !== j && this.nameJoint(), onfocus: () => j.el.matches(":focus-visible") && this.nameJoint(j), onblur: () => this.nameJoint(),
      onkeydown: (e) => {
        const way = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
        if (!way) return;
        e.preventDefault(); e.stopPropagation();
        const [x, y] = this.jointAt(j, this.body.pose);
        this.on.begin(); this.on.live({ ...this.body, pose: this.reached(j, this.body.pose, x + way[0], y + way[1]) }, true); this.on.done();
      } });
    fill(this.joints, this.handles.map((j) => j.el));
  }
  nameJoint(j) { this.label.hidden = !j; if (j) { this.label.textContent = j.name; this.put(...this.screen(this.rig.places()[this.m.at[j.bone]])); } }
  placeJoints() {
    const on = this.tool === "joints" && !this.moving;
    this.joints.hidden = !on;
    if (!on) return;
    if (!this.handles) this.makeJoints();
    const at = this.rig.places();
    for (const j of this.handles) { const [x, y] = this.screen(at[this.m.at[j.bone]]); j.el.style.left = `${x}px`; j.el.style.top = `${y}px`; j.el.className = j === this.held ? "on" : ""; }
    // From the side one arm covers the other: the nearer joint is the one to grab.
    const far = (j) => at[this.m.at[j.bone]].distanceTo(this.camera.position);
    [...this.handles].sort((a, b) => far(b) - far(a)).forEach((j, i) => { j.el.style.zIndex = i + 1; });
  }
  jointAt(j, pose) { return this.screen(standing(this.m, this.S, pose).places()[this.m.at[j.bone]]); }
  /** The pose that brings a joint closest to a place on the screen: its bones turn, their length stays. */
  reached(j, from, x, y) {
    const keys = j.turns.map((k) => `${k}_${j.h}`), held = (k, v) => Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], v));
    let now = { ...Object.fromEntries(keys.map((k) => [k, 0])), ...from }, moved = false;
    for (let round = 0; round < 6; round++) {
      const [ax, ay] = this.jointAt(j, now), rx = x - ax, ry = y - ay;
      if (Math.hypot(rx, ry) < .5) break;
      moved = true;
      const J = keys.map((k) => { const [bx, by] = this.jointAt(j, { ...now, [k]: (now[k] || 0) + 1 }); return [bx - ax, by - ay]; }), calm = .15;
      const a = J[0][0] ** 2 + J[0][1] ** 2 + calm, g = J[0][0] * rx + J[0][1] * ry;
      let d = [g / a];
      if (J[1]) { const b = J[0][0] * J[1][0] + J[0][1] * J[1][1], c = J[1][0] ** 2 + J[1][1] ** 2 + calm, h = J[1][0] * rx + J[1][1] * ry, D = a * c - b * b; d = [(g * c - h * b) / D, (a * h - b * g) / D]; }
      now = { ...now, ...Object.fromEntries(keys.map((k, i) => [k, held(j.turns[i], (now[k] || 0) + Math.min(15, Math.max(-15, d[i])))])) };
    }
    if (!moved) return from;
    for (const [i, k] of keys.entries()) { now[k] = Math.round(now[k] * 10) / 10; if (this.sides === "both") now[`${j.turns[i]}_${j.h === "l" ? "r" : "l"}`] = now[k]; }
    return now;
  }
  dragJoint(e, j) {
    const from = this.body.pose, [x, y] = this.jointAt(j, from);
    let now = from;
    this.held = j;
    this.on.begin();
    this.follow(e, (q) => { now = this.reached(j, now, x + q.clientX - e.clientX, y + q.clientY - e.clientY); this.on.live({ ...this.body, pose: now }, true); this.nameJoint(j); }, () => { this.held = null; this.nameJoint(); });
  }

  // --- the pointer --------------------------------------------------------------------------------------

  /** Follows a press until it ends, wherever it goes. Leaving the page or the body ends it too. */
  follow(e, move, end = () => {}) {
    const id = e.pointerId, mine = (f) => (q) => { if (q.pointerId === id) f(q); };
    const go = mine(move), stop = () => { window.removeEventListener("pointermove", go); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); this.controls.enabled = true; this.stopFollowing = null; end(); this.on.done(); this.dirty = true; }, up = mine(stop);
    this.stopFollowing = stop;
    this.controls.enabled = false;
    window.addEventListener("pointermove", go); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  /** The skin point under the pointer, or null. */
  under(e) {
    const r = this.canvas.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top, { now } = this, M = new T.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    let best = -1, near = 1e9;
    for (let i = 0; i < this.m.body; i++) {
      const x = now[i * 3], y = now[i * 3 + 1], z = now[i * 3 + 2], w = M[3] * x + M[7] * y + M[11] * z + M[15];
      const d = Math.hypot((((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + 1) / 2) * r.width - X, ((1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w) / 2) * r.height - Y);
      if (d < 14 && w + d * .004 < near) { near = w + d * .004; best = i; }
    }
    return best < 0 ? null : best;
  }
  listen() {
    const c = this.canvas;
    let press = null, waiting = false;
    c.addEventListener("pointerdown", (e) => {
      press = null;
      if (e.button || this.moving || !this.S) return;
      if (this.tool === "part") press = [e.clientX, e.clientY];
      if (this.tool !== "grab") return;
      const i = this.under(e);
      if (i === null) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.grab(e, i);
    }, true);
    c.addEventListener("pointerup", (e) => {
      if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 6) return;
      const i = this.under(e);
      if (i !== null) this.on.part(partAt(this.m, this.builder.rest, this.builder.chart, i));
    });
    c.addEventListener("pointermove", (e) => {
      if (this.tool !== "part" || this.moving || e.pointerType !== "mouse" || e.buttons || waiting || !this.S) return;
      waiting = true;
      setTimeout(() => {
        waiting = false;
        const i = this.tool === "part" && !this.moving ? this.under(e) : null, r = this.el.getBoundingClientRect();
        this.label.hidden = i === null;
        c.style.cursor = i === null ? "" : "pointer";
        if (i === null) return;
        this.label.textContent = PARTS_OF[partAt(this.m, this.builder.rest, this.builder.chart, i)][0];
        this.put(e.clientX - r.left, e.clientY - r.top);
      }, 40);
    });
    c.addEventListener("pointerleave", () => { if (!this.pulled) this.label.hidden = true; });
  }
  grab(e, i) {
    const { m } = this, rest = this.builder.rest.p, p = this.at(i), [x1, y1] = this.screen(p), perMetre = (d) => { const [x, y] = this.screen(p.clone().addScaledVector(d, .1)); return Math.hypot(x - x1, y - y1) / .1 || 1; };
    let big = i * 4;
    for (let z = i * 4; z < i * 4 + 4; z++) if (m.sw[z] > m.sw[big]) big = z;
    const back = (this.rig.w[m.si[big]] || new Q()).clone().invert(), right = new V3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new V3().setFromMatrixColumn(this.camera.matrixWorld, 1), sx = perMetre(right), sy = perMetre(up);
    const round = (v) => Math.round(v * 1e4) / 1e4, one = { at: [0, 1, 2].map((z) => round(rest[i * 3 + z])), by: [0, 0, 0], r: this.size, arm: this.builder.chart.W[i * PARTS + 2] > .5 }, others = this.body.grabs;
    this.on.begin();
    this.follow(e, (q) => {
      const v = right.clone().multiplyScalar((q.clientX - e.clientX) / sx).addScaledVector(up, -(q.clientY - e.clientY) / sy).applyQuaternion(back);
      if (v.length() > .12) v.setLength(.12);
      this.on.live({ ...this.body, grabs: [...others, { ...one, by: v.toArray().map(round) }] }, true);
    });
  }
}
