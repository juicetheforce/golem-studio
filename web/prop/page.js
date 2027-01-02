// The High poly stage of a weapon or prop: its size as a blockout, a first 3D model, the parts it's made of and its shape. The person brings a
// model in, splits it up and changes it; the file itself stays as it came, and what was done to it is kept as a short list (see shape.js).
//
// `app` is what studio.js lends, as for matching.js. What has to last is in S.projects[<task>].high:
// { step, block: { metres, wide, thick }, beside: who it's next to, sized, models: [{ id, long, b }], at: the picked one's id,
//   parted: the id of the model whose parts are right, done: the approved one as { id, b } }.
// `b` is a model as shape.js keeps it, and `long` is how long it was before anything was done to it, in its own measure. Nothing in `b` is ever
// written in: a change puts a new one in its place, so Undo has the old one.
import { el, fill } from "../base.js";
import * as eye from "../view.js";
import { figures } from "../body/views.js";
import { blockout, measured } from "./blockout.js";
import { read } from "./read.js";
import { MAX_PARTS, SLIDERS, Shaper, about, after, bigLoose, firstParts, isRound, labels, longest, matrix, normals, outline, plain, ready, standing, turned, upright } from "./shape.js";
import { COLORS, FROM, Stage } from "./stage.js";
import { write } from "./write.js";

const STEPS = [["block", "Blockout", "Size and proportions"], ["first", "First model", "Pick a start"], ["parts", "Parts", "Split it up"], ["shape", "Shape it", "Change anything"], ["done", "Approve", "Save the model"]];
const LOOK = { side: "Side", front: "Front", back: "Back", top: "Top" };
const PERSON = 1.8, BLOCK = { metres: 1, wide: 0, thick: 0 }, MOST = 200 << 20;
const wait = () => new Promise((r) => setTimeout(r, 30));          // so the page can say what it's doing first
const near = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** A length as people say it. */
const metres = (v) => (v >= 1 ? `${v.toFixed(2)} m` : v >= .01 ? `${(v * 100).toFixed(v < .1 ? 1 : 0)} cm` : `${(v * 1000).toFixed(1)} mm`);

export function prop(app) {
  const { V, button, helped, tip } = app;
  const S = () => app.S;
  const run = (id = app.project) => { const all = S().projects; all[id] ??= {}; return (all[id].high ??= { step: "block", block: { ...BLOCK }, beside: "person", models: [] }); };
  /** What's there of the open task, without starting anything. */
  const sofar = (id = app.project) => S().projects[id]?.high;
  const on = () => V.tool === "prop" && !V.one && !V.batch;
  const picked = (r = sofar()) => r?.models.find((m) => m.id === r.at) || null;

  let stage = null, broken = "", busy = "", trouble = "";
  let part = null, tool = "part", cut = null, colors = "clay", over = false;       // cut: { where, angle } while a part is being cut in two
  let change = null;                     // what is being dragged: { b or block, project, step, id }
  const letGo = () => { part = cut = null; tool = "part"; };

  // --- keeping it ---------------------------------------------------------------------------------------

  /** Puts `now` into what's kept of task `id`, so that Undo puts back what was there. made: the step it was done in; to: the step to go on to. */
  function keep(now, { id = app.project, made = V.step, to = null } = {}) {
    const r = run(id), was = Object.fromEntries(Object.keys(now).map((k) => [k, r[k]]));
    let first = true;
    const put = (v, where) => async () => {
      Object.assign(run(id), v);
      if (where) run(id).step = where;
      app.save();
      const here = app.project === id;
      if (here && where && (V.tool !== "prop" || V.step !== where)) app.go({ tool: "prop", step: where, one: null, batch: null, open: false, edit: null });
      else if (here && !first) { cut = null; if (part !== "all" && !shown()?.parts.some((p) => p.id === part)) part = null; }
      first = false;
    };
    return app.perform(put(now, to), put(was, made));
  }
  /** The models with one of them changed. */
  const withModel = (r, id, b) => r.models.map((m) => (m.id === id ? { ...m, b } : m));
  /** A change of the picked model that's done at once. */
  function edit(b, more = {}) { const r = run(), m = picked(r); if (m) keep({ models: withModel(r, m.id, b) }, more); }
  const resized = (models, long) => models.map((m) => ({ ...m, b: { ...m.b, k: long / m.long } }));

  function begin() { if (!change) { const m = picked(); change = { project: app.project, step: V.step, id: m?.id, b: m?.b, was: m?.b }; } }
  function live(b, quick = false) { change.b = b; paint(quick); }
  /** The end of a drag, wherever it ended. */
  function done() {
    if (!change) return;
    const { project, step, id, b, was, block } = change, r = S().projects[project]?.high;
    change = null;
    if (!r) return;
    if (block) { if (JSON.stringify(block) !== JSON.stringify(r.block)) keep({ block }, { id: project, made: step }); }
    else if (b !== was && r.models.some((m) => m.id === id)) keep({ models: withModel(r, id, b) }, { id: project, made: step });
    refresh();
  }

  // --- what the drawings say ------------------------------------------------------------------------------

  const cuts = new Map();
  function pixels(name) {
    const p = app.byName(name), img = p && eye.picture(p.url, () => refresh());
    if (!img) return null;
    const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)), width = Math.round(img.naturalWidth * k), height = Math.round(img.naturalHeight * k), g = el("canvas", { width, height }).getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, width, height);
    return g.getImageData(0, 0, width, height);
  }
  /** The approved side view, and with it the front and top: { side, front, top, missing, canvas } or { error }. null while there's none, or it's loading. */
  function drawing() {
    const side = app.drawn("side"), ends = app.drawn("ends"), key = `${side}|${ends}`;
    if (!side) return null;
    if (cuts.has(key)) return cuts.get(key);
    const a = pixels(side), b = ends && pixels(ends);
    if (!a || (ends && !b && app.byName(ends))) return null;
    let out;
    try {
      out = measured(a, b || null);
      const [f] = figures(a, ["one"]), canvas = el("canvas", { width: f.w, height: f.h }), g = canvas.getContext("2d"), image = g.createImageData(f.w, f.h);
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const to = (y * f.w + x) * 4, from = ((y + f.at[1]) * a.width + x + f.at[0]) * 4; if (f.on[y * f.w + x]) image.data.set([a.data[from], a.data[from + 1], a.data[from + 2], 255], to); }
      g.putImageData(image, 0, 0);
      out.canvas = canvas;
    } catch (e) { out = { error: e.message }; }
    for (const k of cuts.keys()) { if (cuts.size < 4) break; cuts.delete(k); }
    cuts.set(key, out);
    return out;
  }
  const readable = () => { const d = drawing(); return d && !d.error ? d : null; };

  let rough = null;
  /** The blockout as a model and how it's kept, from the drawings and the sliders. */
  function block(now = change?.block || run().block) {
    const d = readable();
    if (!d) return null;
    if (rough?.of !== d || rough.wide !== now.wide || rough.thick !== now.thick) {
      const model = ready(blockout(d, { wide: 2 ** now.wide, thick: 2 ** now.thick })), b = { ...plain("", "Blockout"), parts: firstParts(model).parts };
      rough = { of: d, wide: now.wide, thick: now.thick, model, b, long: longest(new Shaper(model).build(b).size) };
    }
    const k = now.metres / rough.long;
    if (rough.b.k !== k) rough.b = { ...rough.b, k };
    return rough;
  }

  // --- the files ------------------------------------------------------------------------------------------

  const files = new Map();          // file → { model } or { error } or { coming }
  /** A model that was brought in, ready to be shown, or null while it's on its way. A failure is tried again only when asked. */
  function model(file) {
    const has = files.get(file);
    if (has) { files.delete(file); files.set(file, has); return has.model || null; }
    const mine = { coming: true };
    files.set(file, mine);
    (async () => {
      try {
        const r = await fetch("3d/" + encodeURIComponent(file)).catch(() => null);
        if (!r) throw new Error("Can't reach Golem Studio. Is it still running?");
        if (!r.ok) throw new Error(r.status === 404 ? "The file of this model is gone from the pictures folder." : `The model couldn't be read: error ${r.status}.`);
        mine.model = ready(read(await r.arrayBuffer()));
      } catch (e) { mine.error = e.message; }
      mine.coming = false;
      // Large ones take a lot of memory, so only the last few stay.
      for (const k of files.keys()) { if (files.size <= 3) break; if (k !== file) files.delete(k); }
      if (on()) app.render();
    })();
    return null;
  }

  /** Keeps a file with the pictures, and gives the name it has there. */
  async function store(bytes, name) {
    const r = await fetch("3d?name=" + encodeURIComponent(name), { method: "POST", headers: { "Content-Type": "model/gltf-binary" }, body: bytes }).catch(() => null);
    if (!r) throw new Error("Can't reach Golem Studio. Is it still running?");
    const said = await r.json().catch(() => null);
    if (!r.ok || !said?.file) throw new Error(said?.detail || `The model couldn't be kept: error ${r.status}.`);
    return said.file;
  }
  async function bring(bytes, name, { own = false } = {}) {
    if (busy) return;
    const id = app.project;
    busy = own ? "Making it…" : "Bringing it in…"; trouble = "";
    app.render();
    try {
      await wait();
      const m = ready(read(bytes)), d = own ? null : readable(), r0 = run(id);
      const b = { ...plain("", name), turn: own ? [0, 0, 0, 1] : upright(m, d && outline(block().model, matrix([0, 0, 0, 1]))), parts: firstParts(m).parts };
      const long = longest(new Shaper(m).build(b).size), file = await store(bytes, name);
      files.set(file, { model: m });
      // Without a size that was chosen, it is as large as its file says, if that makes sense.
      const says = long * m.unit, size = r0.sized || r0.models.length || says < .02 || says > 20 ? r0.block.metres : Math.round(says * 100) / 100, key = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const r = run(id);
      busy = "";
      letGo();
      await keep({ models: [...r.models, { id: key, long, b: { ...b, file, k: size / long } }], at: key, block: { ...r.block, metres: size } }, { id, made: V.tool === "prop" ? V.step : "first", to: app.project === id ? "first" : null });
    } catch (e) { trouble = e.message; }
    busy = "";
    if (app.project === id) app.render();
  }
  async function addFile(file) {
    if (!file) return;
    const bad = !/\.glb$/i.test(file.name) ? "That isn't a GLB file. In Blender and most other programs you can export one." : file.size > MOST ? "That file is larger than 200 MB. Export it with smaller textures or fewer triangles." : "";
    if (V.tool !== "prop" || V.step !== "first") step("first");
    if (bad) { trouble = bad; refresh(); return; }
    await bring(await file.arrayBuffer(), file.name.replace(/\.glb$/i, "").slice(0, 60) || "Model");
  }
  function fromBlock() {
    const k = block();
    if (!k) return;
    const built = new Shaper(k.model).build(k.b);
    bring(write(k.model, { p: built.p, normal: normals(k.model, built.p), label: labels(k.model, []), parts: k.b.parts, name: "Blockout" }).buffer, "Blockout", { own: true });
  }

  // --- someone next to it -----------------------------------------------------------------------------------

  let people = null, base = null;
  /** The other tasks with a 3D body, to put it next to. */
  const bodies = () => app.tasks().map((t) => ({ ...t, b: S().projects[t.id]?.body?.done || S().projects[t.id]?.body?.now })).filter((t) => t.b);
  /** Who stands beside it, in metres; null while the body is loading, or for nobody. */
  function person() {
    const who = run().beside ?? "person", b = bodies().find((t) => t.id === who)?.b;
    if (who === "none") return null;
    const key = b ? JSON.stringify(b) : "person";
    if (people?.key === key) return people.got;
    if (people?.wants !== key) {
      people = { ...people, wants: key };
      base ??= Promise.all([import("../body/data.js").then((d) => d.body()), import("../body/shape.js"), import("../body/pose.js")]);
      base.then(([m, shape, pose]) => {
        if (people.wants !== key) return;
        const of = b || { ...shape.plain("Man"), tall: PERSON }, got = pose.baked(m, new shape.Builder(m).build(of), of.pose || pose.APOSE), k = of.tall / shape.SIZE;
        people = { key, wants: key, got: { p: Float32Array.from(got.p, (v) => v * k), idx: Uint32Array.from(m.idx) } };
        refresh();
      }).catch((e) => { base = null; people = { key, wants: key, got: null }; app.fail(e); });
    }
    return null;
  }

  // --- on the stage -----------------------------------------------------------------------------------------

  /** The model as it is on screen now: the one being dragged, or what's kept. */
  const shown = () => (V.step === "done" ? sofar()?.done?.b : change?.b && change.project === app.project ? change.b : picked()?.b) || null;
  /** What goes on the stage in this step: { model, b }, or null. */
  function subject() {
    if (V.step === "block") return block();
    const b = shown(), m = b && model(b.file);
    return m ? { model: m, b } : null;
  }
  const measure = (id) => stage?.shaper?.parts(stage.b).all.get(id);
  /** The cut as it is set now, as a step for labels(). */
  function cutting(b) {
    const m = measure(part);
    if (!m) return null;
    const M = matrix(standing(b)), a = (cut.angle * Math.PI) / 180, [L, W] = m.X, axis = L.map((v, i) => v * Math.cos(a) + W[i] * Math.sin(a));
    // The slider goes up or to the right, whichever way the part lies in the file.
    const way = turned(M, L), most = [0, 1, 2].reduce((x, y) => (Math.abs(way[y]) > Math.abs(way[x]) ? y : x)), where = way[most] < 0 ? 1 - cut.where : cut.where;
    const place = m.lo[0] + m.e[0] * where - m.c.reduce((s, v, i) => s + v * L[i], 0), point = m.c.map((v, i) => v + L[i] * place);
    return { do: "cut", part, axis, at: axis.reduce((s, v, i) => s + v * point[i], 0), to: free(b) };
  }
  const free = (b) => { for (let id = 1; ; id++) if (!b.parts.some((p) => p.id === id)) return id; };
  const called = (b, name) => { let n = b.parts.length + 1; while (b.parts.some((p) => p.name === `${name} ${n}`)) n++; return `${name} ${n}`; };

  let trying = null;            // the parts as they'd be: with the cut that's set, or with what is being painted
  function paint(quick = false) {
    const what = subject();
    if (!stage || !what) return;
    const inParts = V.step === "parts";
    stage.tool = inParts ? (cut ? "look" : tool === "paint" && part ? "paint" : "part") : V.step === "shape" ? (tool === "grab" ? "grab" : "part") : "look";
    stage.colors = inParts ? "parts" : colors;
    stage.part = (inParts && !cut) || V.step === "shape" ? (part === "all" ? null : part) : null;
    stage.person(V.step === "block" ? person() : null);
    stage.drawing(over && V.step !== "block" ? readable()?.canvas || null : null);
    let { b } = what, label = trying;
    if (inParts && cut) { if (stage.model !== what.model || stage.b.ops !== b.ops) stage.show(what.model, b); const op = cutting(b); if (op) { label = labels(what.model, b.ops, op); b = { ...b, parts: [...b.parts, { id: op.to, name: "" }] }; } }
    stage.show(what.model, b, { quick, label });
  }

  function prepare() {
    if (stage || broken) return;
    try {
      stage = new Stage({
        part: (id) => { if (V.step === "parts" || V.step === "shape") { part = id; paint(); refresh(); } },
        begin, live, done, turned: () => bar(),
        paint: (at, r, over) => {
          const b = change?.b, m = b && model(b.file), op = { do: "paint", to: part, r, at };
          if (!m) return;
          if (!over) { trying = labels(m, b.ops, op); paint(true); return; }
          trying = null;
          live(without(m, { ...b, ops: [...b.ops, op] }));
          done();
        },
      });
    } catch { broken = "This browser can't show 3D here. Turn on hardware acceleration in its settings, or use another browser."; }
  }
  /** Parts that have nothing left in them go. */
  function without(m, b) {
    const label = labels(m, b.ops), has = new Uint8Array(256);
    for (const id of label) has[id] = 1;
    return b.parts.every((p) => has[p.id]) ? b : { ...b, parts: b.parts.filter((p) => has[p.id]) };
  }

  const sideBox = el("div", { class: "stack loose" }), barBox = el("div", { class: "looks" }), sizeBox = el("div", { class: "size" }), empty = el("div", { class: "empty" });
  let keys = {}, pressing = false;
  // A field that's left by a click on a button is kept first. Drawing the side again at that moment would take the button from under the pointer.
  sideBox.addEventListener("pointerdown", () => { pressing = true; }, true);
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, () => { if (pressing) setTimeout(() => { pressing = false; refresh(); }); });
  /** Fills a box again only when what it shows is another thing, so a slider under the finger stays. */
  function once(box, name, key, make) {
    if ((name !== "bar" && (change || pressing)) || (keys[name] === key && box.childNodes.length)) return;
    keys[name] = key;
    const at = box.contains(document.activeElement) && document.activeElement.dataset.id;
    fill(box, make());
    if (at) box.querySelector(`[data-id="${CSS.escape(at)}"]`)?.focus();
  }
  function refresh() { if (on() && app.project) { app.drawStage(); app.drawSide(); } }
  const pressed = (label, id, yes, act, more = {}) => button(label, act, { "aria-pressed": String(!!yes), "data-id": id, ...more });

  const textured = () => !!stage?.model?.images.length;
  function bar() {
    if (!stage) return;
    const free_ = V.step === "first" || V.step === "shape" || V.step === "done", own = free_ && textured(), lay = V.step !== "block" && !!readable();
    if (!own && colors === "file" && stage.model) colors = "clay";
    once(barBox, "bar", JSON.stringify([stage.view, V.step, colors, own, lay, over]), () => [
      Object.keys(FROM).map((v) => pressed(LOOK[v], v, stage.view === v, () => { stage.look(v); bar(); })),
      own ? pressed("Colors of the file", "file", colors === "file", () => { colors = colors === "file" ? "clay" : "file"; paint(); bar(); }) : null,
      lay ? pressed("Drawing", "drawing", over, () => { over = !over; if (over) stage.look("side"); paint(); bar(); }, { title: "Lays your side view over the model" }) : null,
      button("−", () => stage.zoom(1 / 1.25), { "aria-label": "Zoom out" }), button("+", () => stage.zoom(1.25), { "aria-label": "Zoom in" })]);
  }

  function view() {
    const r = run(), what = broken ? null : subject(), say = (...inside) => { fill(empty, inside); return empty; };
    if (broken) return say(el("p", { role: "alert" }, broken), button("Try again", () => { broken = ""; app.render(); }));
    if (busy) return say(el("p", { role: "status" }, busy));
    if (!what) {
      if (V.step === "block") {
        const d = drawing();
        return d?.error ? say(el("p", { role: "alert" }, `The blockout can't be made: ${d.error}`), button("To the side view", () => app.openViews()))
          : app.drawn("side") ? say(el("p", {}, "Measuring your drawings…")) : say(el("p", {}, "The blockout is made from the side view in Turnaround."), button("Draw it first", () => app.openViews(), { class: "main" }), button("Bring in a 3D model instead", () => step("first")));
      }
      const b = shown(), failed = b && files.get(b.file)?.error;
      if (failed) return say(el("p", { role: "alert" }, failed), button("Try again", () => { files.delete(b.file); app.render(); }));
      if (b) return say(el("p", {}, "Opening the model…"));
      return say(el("h2", {}, "Bring in a 3D model"), el("p", { class: "dim" }, "A GLB file, from a service that makes 3D models from pictures or from a program such as Blender. You can also drop it here."), picker("main"));
    }
    if (!stage.el.contains(barBox)) stage.el.append(barBox, sizeBox);
    paint();
    bar();
    const [w, h, d] = stage.built.size;
    sizeBox.textContent = `${metres(h)} high, ${metres(w)} wide, ${metres(d)} thick${V.step === "block" ? "" : ` · ${what.model.tris.toLocaleString("en-US")} triangles`}`;
    if (r.at && V.step === "first") shots(r);
    stage.wake();
    return stage.el;
  }

  // --- the side ----------------------------------------------------------------------------------------------

  /** A slider. read and write: what it shows of `b`, and what a move of it changes. */
  function slide(label, id, [lo, hi, rest], read, write, step_ = .01) {
    const value = read(picked().b) ?? rest, i = el("input", { type: "range", min: lo, max: hi, step: step_, value, "data-id": id });
    i.addEventListener("input", () => { begin(); live(write(change.b, +i.value), true); });
    i.addEventListener("change", done);
    return el("label", { class: "slide" }, label, i);
  }
  const number = (label, value, act, help = "") => helped(el("label", { class: "slide" }, label, el("input", { type: "number", min: 1, max: 10000, step: 1, value: Math.round(value * 1000) / 10, "data-id": "long", onchange: (e) => { const v = +e.target.value; if (v > 0) act(near(v, .5, 10000) / 100); else e.target.value = Math.round(value * 1000) / 10; } })), help);
  const setLong = (long) => { const r = run(); keep({ block: { ...r.block, metres: long }, models: resized(r.models, long) }); };
  const length = () => number("Length in cm", run().block.metres, setLong, "Its longest side, from end to end. Every 3D model in this task gets this size.");

  function sideBlock() {
    const r = run(), d = readable(), all = bodies();
    if (!d) return [length(), button("Bring in a 3D model", () => step("first"))];
    const of = (label, k) => {
      const i = el("input", { type: "range", min: -2, max: 2, step: .01, value: r.block[k], "data-id": k });
      i.addEventListener("input", () => { change ??= { project: app.project, step: V.step, block: r.block }; change.block = { ...change.block, [k]: +i.value }; paint(true); });
      i.addEventListener("change", done);
      return el("label", { class: "slide" }, label, i);
    };
    return [
      helped(el("h3", {}, "How big is it?"), "The blockout is the rough model in plain shapes. Studios settle the size with it before any detail, because that's hard to change later."),
      length(),
      el("div", { class: "stack" }, helped(el("label", { htmlFor: "beside" }, "Size it next to"), "Your characters with a 3D body are in this list too."),
        el("select", { id: "beside", "data-id": "beside", onchange: (e) => keep({ beside: e.target.value }) },
          [["person", "A person, 180 cm"], ...all.map((t) => [t.id, `${t.name}, ${Math.round(t.b.tall * 100)} cm`]), ["none", "Nobody"]].map(([v, name]) => el("option", { value: v, selected: v === (r.beside ?? "person") }, name)))),
      of("Width", "wide"), of("Thickness", "thick"),
      d.missing.length ? el("p", { class: "why" }, `There's no ${d.missing.join(" or ")} view to measure, so its thickness is a guess.`) : null,
      button("Size is right", () => keep({ sized: true }, { to: "first" }), { class: "main" }),
    ];
  }

  const picker = (kind = "") => el("label", { class: `file ${kind}` }, "Bring in a GLB file", el("input", { type: "file", accept: ".glb,model/gltf-binary", "aria-label": "Bring in a GLB file", onchange: (e) => { const [f] = e.target.files; e.target.value = ""; addFile(f).catch(app.fail); } }));
  const pics = new Map();       // what a model looked like: its id and how it stood → an address
  const shotKey = (m) => `${m.id}|${m.b.turn}|${m.b.lean}`;
  function shots(r) { const m = picked(r); if (!m || change || pics.has(shotKey(m)) || stage.b !== m.b) return; pics.set(shotKey(m), stage.shot()); keys.side = ""; setTimeout(refresh); }
  function turn(axis, degrees) { const { b } = picked(); edit({ ...b, turn: after(about(axis, degrees), b.turn).map((v) => Math.round(v * 1e6) / 1e6) }); }

  function sideFirst() {
    const r = run(), m = picked(r), opened = m && files.get(m.b.file)?.model;
    return [
      el("div", { class: "stack" }, helped(el("h3", {}, r.models.length ? "Your models" : "Where does it come from?"), "Golem doesn't make this 3D model itself yet. Bring in one that was made from your pictures by a service or in another program, or go on with the blockout. You can bring in several and pick the best."),
        trouble ? el("p", { class: "note bad", role: "alert" }, trouble) : null,
        r.models.length ? el("div", { class: "takes" }, r.models.map((x) => el("div", {}, button([pics.has(shotKey(x)) ? el("img", { src: pics.get(shotKey(x)), alt: "" }) : el("span", { class: "blank" }), el("span", {}, x.b.name)], () => { if (x.id !== r.at) { letGo(); keep({ at: x.id }); } }, { "aria-pressed": String(x.id === r.at), "data-id": x.id, "aria-label": `Pick ${x.b.name}` }),
          button("×", () => { const left = r.models.filter((y) => y !== x); letGo(); keep({ models: left, at: x.id === r.at ? left.at(-1)?.id || null : r.at }); }, { class: "x", "aria-label": `Remove ${x.b.name}` })))) : null,
        el("div", { class: "row" }, picker(), readable() ? button("Use the blockout", fromBlock, { disabled: !!busy, title: "Takes the rough model from the step before as the start" }) : null)),
      opened ? el("div", { class: "stack" }, helped(el("h3", {}, "Stand it up"), "The side view should show its widest side, with the top up."),
        el("div", { class: "row small" }, button("Upside down", () => turn([0, 0, 1], 180), { "data-id": "flip" }), button("Turn around", () => turn([0, 1, 0], 180), { "data-id": "around" }), button("Quarter turn", () => turn([0, 0, 1], -90), { "data-id": "quarter" }), button("Show another side", () => turn([0, 1, 0], 90), { "data-id": "other" })),
        slide("Straighten", "lean", [-45, 45, 0], (b) => b.lean, (b, v) => ({ ...b, lean: v }), .5), length()) : null,
      m ? button("Go on with this one", () => { r.sized = true; step("parts"); },{ class: "main", disabled: !opened }) : null,
    ];
  }

  function sideParts() {
    const { b } = picked(), m = model(b.file), now = b.parts.find((p) => p.id === part), full = b.parts.length >= MAX_PARTS;
    if (!m) return [];
    if (cut && now) {
      const i = (label, k, lo, hi, step_) => el("label", { class: "slide" }, label, el("input", { type: "range", min: lo, max: hi, step: step_, value: cut[k], "data-id": "cut-" + k, oninput: (e) => { cut[k] = +e.target.value; paint(true); } }));
      return [helped(el("h3", {}, `Cut “${now.name}” in two`), "The colors show what each half gets. A piece that hangs past the cut stays with the half it hangs on."), i("Where", "where", .01, .99, .002), i("Angle", "angle", -90, 90, 1),
        el("div", { class: "row" }, button("Cut here", () => {
          const op = cutting(b), name = called(b, "Part"), next = op && without(m, { ...b, ops: [...b.ops, op], parts: [...b.parts, { id: op.to, name }], shape: shared(b, [op.to]) });
          cut = null;
          if (!op || next.parts.length <= b.parts.length) { paint(); refresh(); app.toast("There's nothing on one side of that cut"); return; }
          edit(next);
        }, { class: "main" }), button("Cancel", () => { cut = null; paint(); refresh(); }))];
    }
    const loose = now ? bigLoose(m, labels(m, b.ops), part).big.length : 0, others = b.parts.filter((p) => p !== now);
    return [
      el("div", { class: "stack" }, helped(el("h3", {}, "Parts"), "A part is anything you want to shape by itself, such as the blade, the guard and the grip. Click one here or on the model. In the downloaded file each part has its own name."),
        el("div", { class: "parts" }, b.parts.map((p) => pressed([el("i", { class: "key", style: `background:${COLORS[b.parts.indexOf(p) % COLORS.length]}` }), p.name], "part-" + p.id, p === now, () => { part = p.id; if (tool !== "paint") tool = "part"; paint(); refresh(); })))),
      now ? [
        el("div", { class: "stack" }, el("label", { htmlFor: "part-name" }, "Name"), el("input", { type: "text", id: "part-name", "data-id": "name", value: now.name, maxLength: 30, autocomplete: "off", onchange: (e) => { const name = e.target.value.trim(); if (name && name !== now.name) edit({ ...b, parts: b.parts.map((p) => (p === now ? { ...p, name } : p)) }); else e.target.value = now.name; } })),
        el("div", { class: "row" },
          button("Cut in two", () => { cut = { where: .5, angle: 0 }; tool = "part"; paint(); refresh(); }, { disabled: full }),
          loose > 1 ? button("Split loose pieces", () => { const n = Math.min(loose, MAX_PARTS - b.parts.length + 1), ids = []; let next = b; while (ids.length < n - 1) { const id = free(next); ids.push(id); next = { ...next, parts: [...next.parts, { id, name: called(next, "Part") }] }; } edit(without(m, { ...next, ops: [...b.ops, { do: "loose", part, to: ids }], shape: shared(b, ids) })); },
            { disabled: full, title: "Makes a part of every piece that isn't attached to the rest" }) : null,
          pressed("Paint", "paint", tool === "paint", () => { tool = tool === "paint" ? "part" : "paint"; paint(); refresh(); }, { title: `What you paint over goes to ${now.name}`, disabled: !others.length })),
        tool === "paint" && others.length ? el("label", { class: "slide" }, "Brush size", el("input", { type: "range", min: .005, max: .15, step: .001, value: stage.brush, "data-id": "brush", oninput: (e) => { stage.brush = +e.target.value; } })) : null,
        others.length ? el("div", { class: "stack" }, el("label", { htmlFor: "join" }, "Join it to"), el("select", { id: "join", "data-id": "join", onchange: (e) => { const to = +e.target.value; if (!to) return; const shape = { ...b.shape }; delete shape[part]; const gone = part; part = to; edit({ ...b, ops: [...b.ops, { do: "join", part: gone, to }], parts: others, shape }); } },
          [["", "Choose a part"], ...others.map((p) => [p.id, p.name])].map(([v, name]) => el("option", { value: v }, name)))) : null,
      ] : el("p", {}, "Click a part to cut it, paint it or name it."),
      button("Parts are right", () => { letGo(); keep({ parted: run().at }, { to: "shape" }); }, { class: "main" }),
    ];
  }
  /** A part that was split keeps its thickness and size in every half. */
  function shared(b, ids) { const { long, bend, angle, ...s } = b.shape[part] || {}; return Object.keys(s).length ? { ...b.shape, ...Object.fromEntries(ids.map((id) => [id, s])) } : b.shape; }

  function sideShape() {
    const { b } = picked(), all = part === null || part === "all" || !b.parts.some((p) => p.id === part), id = all ? "all" : part, m = all ? null : measure(part), mine = b.shape[id] || {};
    if (!model(b.file)) return [];
    const of = (label, k) => slide(label, k, SLIDERS[k], (x) => x.shape[id]?.[k], (x, v) => ({ ...x, shape: { ...x.shape, [id]: { ...x.shape[id], [k]: v } } }), k === "angle" ? .5 : .01);
    return [
      el("div", { class: "stack" }, el("h3", {}, "Shape with"), el("div", { class: "row" }, pressed("Sliders", "sliders", tool !== "grab", () => { tool = "part"; paint(); refresh(); }), pressed("Grab", "grab", tool === "grab", () => { tool = "grab"; paint(); refresh(); }, { title: "Grab the model anywhere and pull" }))),
      tool === "grab" ? [el("label", { class: "slide" }, "Size", el("input", { type: "range", min: .01, max: .4, step: .005, value: stage.reach, "data-id": "reach", title: "How much comes along", oninput: (e) => { stage.reach = +e.target.value; } })),
        b.grabs.length ? button("Put back what was pulled", () => edit({ ...b, grabs: [] })) : null] : [
        el("div", { class: "stack" }, helped(el("label", { htmlFor: "which-part" }, "Part"), "Choose it here, or click it on the model. What's attached to a part moves along with it."),
          el("select", { id: "which-part", "data-id": "which", onchange: (e) => { part = e.target.value === "all" ? "all" : +e.target.value; paint(); refresh(); } }, [["all", "The whole model"], ...b.parts.map((p) => [p.id, p.name])].map(([v, name]) => el("option", { value: v, selected: v === id }, name)))),
        all ? [of("Thickness", "thick"), of("Width", "wide"), of("Height", "long")] : [of("Thickness", "thick"), m && isRound(m) ? null : of("Width", "wide"), of("Length", "long"), of("Size", "size"), of("Curl", "bend"), of("Angle", "angle")],
        el("div", { class: "row" }, button("Reset", () => { const shape = { ...b.shape }; delete shape[id]; edit({ ...b, shape }); }, { disabled: !Object.values(mine).some(Boolean), title: all ? "Puts these sliders back" : "Puts this part back as it was" })),
        b.parts.length > 1 ? helped(slide("Soft joints", "soft", [.002, .12, .02], (x) => x.soft, (x, v) => ({ ...x, soft: v }), .002), "How far around a joint two parts blend into each other when one of them changes.") : null],
      button("Approve the shape", () => { letGo(); const r = run(), now = picked(r); keep({ done: { id: now.id, b: now.b }, parted: r.at }, { to: "done" }); }, { class: "main" }),
    ];
  }

  function sideDone() {
    const r = run(), changed = picked(r) && picked(r).b !== r.done.b && JSON.stringify(picked(r).b) !== JSON.stringify(r.done.b);
    return [el("h2", {}, "The shape is approved"), changed ? el("p", {}, "You changed the model since. This is still the one you approved.") : el("p", {}, "It's kept in this task."),
      helped(button("Download it as GLB", save, { class: "main", title: "For Godot, Blender and other 3D programs" }), "Upright and in its real size, with 0 at the middle of its bottom. Each part has its own name. The colors and textures of the file you brought in stay on it."),
      el("p", { class: "dim" }, "A lighter model for the game, its materials and where it's held come in a later version.")];
  }
  function save() {
    const what = subject();
    if (!what) return;
    const { b, model: m } = what, built = new Shaper(m).build(b), name = app.projectName() || "Model", href = URL.createObjectURL(new Blob([write(m, { p: built.p, normal: normals(m, built.p), label: labels(m, b.ops), parts: b.parts, name })], { type: "model/gltf-binary" }));
    const a = el("a", { href, download: `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "model"}.glb` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }

  function side() {
    const r = run(), key = JSON.stringify([app.project, V.step, r.step, r.block, r.beside, r.models, r.at, !!r.done, V.step === "done" && r.done, busy, trouble, broken, part, tool, cut && part, !!stage?.model, files.get(shown()?.file)?.model ? 1 : 0, V.step === "block" || V.step === "first" ? [!!drawing(), drawing()?.error, bodies().map((t) => [t.id, t.name, t.b.tall])] : 0]);
    once(sideBox, "side", key, { block: sideBlock, first: sideFirst, parts: () => (stage?.model ? sideParts() : []), shape: () => (stage?.model ? sideShape() : []), done: sideDone }[V.step]);
    return sideBox;
  }

  // --- from step to step ----------------------------------------------------------------------------------------

  const can = { block: () => true, first: () => true, parts: () => !!picked(), shape: () => !!picked() && sofar().parted === sofar().at, done: () => !!sofar()?.done };
  function step(id) { const r = run(); r.step = id; letLoose(); letGo(); trouble = ""; if (id === "shape") part = "all"; app.save(); app.go({ tool: "prop", step: id, one: null, batch: null, open: false, edit: null }); }
  let where = "";
  function letLoose() { stage?.stopFollowing?.(); trying = null; done(); }
  const begun = () => { const r = sofar(); return !!r && !!(r.sized || r.models.length); };
  const progress = () => { const r = sofar(), at = !!picked(r); return r ? [!!r.sized, at, at && r.parted === r.at, !!r.done && r.done.id === r.at, !!r.done] : STEPS.map(() => false); };

  return {
    enter: (to) => { const r = run(); step(to || (r.step && can[r.step]?.() ? r.step : picked(r) ? "first" : "block")); },
    steps: () => { const d = progress(); return STEPS.map(([id, name, text], i) => app.stepButton({ name, about: text, done: d[i], now: V.step === id, disabled: !can[id]() }, i, () => step(id))); },
    begun, progress, addFile, stepName: () => STEPS.find(([id]) => id === V.step)?.[1] || "High poly",
    /** The step before this one. */
    behind: () => { const at = STEPS.findIndex(([id]) => id === V.step), to = STEPS.slice(0, Math.max(0, at)).filter(([id]) => can[id]()).at(-1); return to ? { name: to[1], act: () => step(to[0]) } : null; },
    /** What goes on the stage, in the one element it always uses for that. */
    stage: () => { prepare(); if (!can[V.step]?.()) V.step = picked() ? "parts" : "first"; return view(); },
    side, under: () => null,
    /** Going somewhere else, also to another step of this one, ends whatever was being dragged. here: still in this stage. */
    arrived: (here) => { const now = here ? `${app.project}|${V.step}` : ""; if (now !== where) { where = now; letLoose(); cut = null; if (V.step === "shape") { tool = "part"; part ??= "all"; } } },
    left: () => { letLoose(); letGo(); },
  };
}
