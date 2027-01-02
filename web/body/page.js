// The Body step: from the drawn views to a 3D body with a skeleton. Golem checks that the views belong together and makes a few first
// tries; the person picks one, shapes it in the ways stage.js and parts.js offer, tests how its rig bends and approves it.
//
// `app` is what studio.js lends, as for matching.js. What has to last is in S.projects[<project>].body:
// { step, who, tall, from: view → { name, i, n }, checked: what the tries were made from, tries, notes, places: where the body lies in each view,
//   start: the picked try, now: the body as it is (see shape.js), kept: [{ name, b }], rigged: whether Rig was opened, done: the approved one,
//   extra: [picture] }.
import { el, fill } from "../base.js";
import * as eye from "../view.js";
import { SLIDERS } from "./mesh.js";
import { DETAIL_NAMES, NIPPLES } from "./points.js";
import { COLORS } from "./bones.js";
import { JOINTS, MOST_FLEX, RIG } from "./helpers.js";
import { TESTS } from "./tests.js";
import { MUSCLES } from "./muscles.js";
import { APOSE, TURNS, baked, poseOf } from "./pose.js";
import { BONES, PARTS_OF, GROUPS, INSIDE, MAX_DETAIL, UNDER, leastOf, versionsOf, withVersion } from "./parts.js";
import { figures } from "./views.js";
import { MOVES, forFile } from "./moves.js";
import { SIZE, plain } from "./shape.js";
import { ANGLE, Stage } from "./stage.js";
import { Pictures } from "./pictures.js";
import { glbOf } from "./glb.js";
import * as data from "./data.js";

const VIEWS = ["front", "left", "back", "right"], LABEL = { front: "Front", left: "Left", back: "Back", right: "Right" };
const STEPS = [["views", "Reference", "Check that it matches"], ["tries", "Choose a body", "Pick one to start from"], ["shape", "Shape it", "Change anything"], ["rig", "Rig", "Test how it bends"], ["done", "Approve", "Save the body"]];
const TOOLS = [["part", "Pick a part", "Click the part that bothers you and pick from a few versions of it."], ["points", "Points", "Drag a point in or out. Turn the body to reach the others."], ["grab", "Grab skin", "Grab the skin anywhere and pull. Both sides follow."], ["joints", "Joints", "Drag an elbow, wrist, knee or ankle to change how the body stands. It keeps its shape."]];
// The test pose that bends a joint most, shown when it's picked.
const BENDS = { shoulder: "up", elbow: "elbows", wrist: "forward", hip: "squat", knee: "knees", ankle: "knees" };
const clone = (x) => structuredClone(x), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function body(app) {
  const { V, button, helped, tip, choices } = app;
  const S = () => app.S;
  const run = (id = app.project) => { const all = S().projects; all[id] ??= {}; return (all[id].body ??= { step: "views", who: null, tall: null, from: null, kept: [], extra: [] }); };
  const on = () => V.tool === "body" && !V.one;
  let m = null, stage = null, pictures = null, loading = null, broken = "";
  let tool = "part", part = null, pick = null, much = 1, base = null, before = false, open = "Build", chosen = 0, showPictures = innerWidth > 900, joint = "shoulder", xray = false;
  let change = null;            // what is being dragged: { was, project, step }

  // --- the views ----------------------------------------------------------------------------------------

  const cuts = new Map();
  /** A picture on a plain background cut into its n figures: { width, height, figures } or { error }. null while it's loading. */
  function cut(name, n) {
    const key = `${name}|${n}`;
    if (cuts.has(key)) return cuts.get(key);
    const p = app.byName(name);
    if (!p) return { error: "This picture is gone. Choose another one." };
    const img = eye.picture(p.url, () => refresh());
    if (!img) return null;
    const k = Math.min(1, 1024 / img.naturalHeight), width = Math.round(img.naturalWidth * k), height = Math.round(img.naturalHeight * k), c = el("canvas", { width, height }), g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, width, height);
    let out;
    try {
      out = { width, height, figures: figures(g.getImageData(0, 0, width, height), Array.from({ length: n }, (_, i) => String(i))).map((f) => {
        const one = el("canvas", { width: f.w, height: f.h }), o = one.getContext("2d"), part = g.getImageData(...f.at, f.w, f.h);
        for (let i = 0; i < f.on.length; i++) if (!f.on[i]) part.data[i * 4 + 3] = 0;
        o.putImageData(part, 0, 0);
        return { ...f, canvas: one };
      }) };
    } catch (e) { out = { error: e.message }; }
    cuts.set(key, out);
    return out;
  }
  /** The views to go by: what the person chose, or else the approved plain body. */
  function views() {
    const r = run(), sheet = app.sheet();
    return Object.fromEntries(VIEWS.map((v) => [v, r.from?.[v] || (sheet?.views.includes(v) ? { name: sheet.name, i: sheet.views.indexOf(v), n: sheet.views.length } : null)]).filter(([, f]) => f));
  }
  const figure = (f) => { const c = f && cut(f.name, f.n); return c && (c.error ? c : c.figures[f.i]); };
  /** Whether there's a drawn figure to go by. */
  const drawn = () => Object.values(views()).some((f) => figure(f)?.on);
  const FIT = 4;    // one more whenever the fit gets better, so tries made with the one before are made again
  const keyOf = (r = run()) => JSON.stringify([r.who, views(), FIT]);

  let worker = null, fitting = null;      // fitting: { project, key, step, error }
  /** Checks the views and makes the first tries, as soon as there's enough to go by. */
  function check(again = false) {
    const r = run(), key = keyOf(r), all = Object.entries(views()).map(([view, f]) => [view, figure(f)]);
    if (!on() || !r.who || !all.length || r.checked === key || (!again && fitting?.key === key && fitting.project === app.project) || all.some(([, f]) => !f || f.error)) return;
    worker?.terminate();
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    const mine = (fitting = { project: app.project, key, step: 0, error: "" });
    worker.onmessage = ({ data: d }) => {
      if (fitting !== mine) return;
      if (d.step) mine.step = d.step;
      else if (d.error) mine.error = d.error;
      else {
        const to = S().projects[mine.project]?.body;
        if (to) { Object.assign(to, { checked: key, tries: d.tries, notes: d.notes }); app.save(); }
        fitting = null;
        if (on()) { app.render(); return; }        // the next step is open now
      }
      refresh();
    };
    worker.onerror = (e) => { if (fitting !== mine) return; e.preventDefault(); mine.error = "The check stopped. Try again."; refresh(); };
    worker.postMessage({ who: r.who, views: all.map(([view, { w, h, on: inside, past }]) => ({ view, w, h, on: inside, past })) });
  }
  const fresh = (r = run()) => !!r.tries && r.checked === keyOf(r);

  async function choose(view) {
    const id = app.project, got = await app.pickPicture(`${LABEL[view]} view`, false, id);
    if (!got || app.project !== id) return;
    await app.loadPictures();
    const r = run(id), was = r.from, now = { ...was, [view]: { name: got.name, i: 0, n: 1 } };
    set(id, { from: now }, { from: was });
  }
  /** Change part of what's kept, so that Undo puts it back. */
  function set(id, now, was) {
    const put = (v) => async () => { Object.assign(run(id), clone(v)); app.save(); if (app.project === id && V.tool !== "body") app.go({ tool: "body", step: "views", one: null, batch: null, open: false, edit: null }); };
    return app.perform(put(now), put(was));
  }

  // --- the body -----------------------------------------------------------------------------------------

  /** Loads the 3D body the first time. After a failure only when asked, or drawing the page would keep trying. */
  function prepare(again = false) {
    if (stage || loading || (broken && !again)) return;
    broken = "";
    loading = data.body(true).then((got) => {
      m = got;
      stage = new Stage(m, { begin, live, done, part: choosePart, turned: (view) => { if (view) pictures.match(view); bar(); }, ticked: (t) => { scrub.value = t; } });
      pictures = new Pictures(addPicture);
    }).catch((e) => { broken = /WebGL|context/i.test(e.message) ? "This browser can't show 3D here. Turn on hardware acceleration in its settings, or use another browser." : e.message; })
      .finally(() => { loading = null; app.render(); });
  }
  /** A body from before poses were kept stands as its reference does. */
  const settled = (b, r) => (b && !b.pose ? { ...b, pose: poseOf(r.places) || { ...APOSE } } : b);
  const shownBody = () => { const r = run(); if (r.now && !r.now.pose) r.now = settled(r.now, r); if (r.start && !r.start.pose) r.start = settled(r.start, r); if (r.done && !r.done.pose) r.done = settled(r.done, r); return V.step === "done" ? r.done : before ? r.start : r.now; };
  let seen = null;
  function paint(quick = false) {
    const b = shownBody();
    if (!stage || !b) return;
    stage.tool = V.step !== "shape" || before ? "look" : tool;
    stage.xray = V.step === "rig" && xray;
    stage.part = V.step === "shape" && !before && tool === "part" && !pick ? part : null;
    const now = [b, stage.part, stage.tool];
    if (!seen || now.some((x, i) => x !== seen[i])) { stage.show(b, quick); seen = quick ? null : now; }
    stage.dirty = true;
  }

  function begin() { before = false; change = { was: run().now, project: app.project, step: V.step === "rig" ? "rig" : "shape" }; }
  function live(b, quick = false) { run(change.project).now = b; paint(quick); }
  function done() {
    if (!change) return;
    const { was, project, step: made } = change, now = run(project).now;
    change = null;
    if (same(was, now)) { run(project).now = was; paint(); refresh(); return; }
    record(project, now, was, made);
  }
  /** Keeps a change of the body, so that Undo puts the old one back wherever the person is by then. made: the step it was made in. */
  function record(id, now, was, made) {
    let first = true;
    const put = (b) => async () => {
      if (run(id).now !== b) { run(id).now = b; letGo(); }
      if (!first) run(id).step = made;
      app.save();
      if (first) { first = false; return; }
      if (V.tool !== "body" || V.step !== made) app.go({ tool: "body", step: made, one: null, batch: null, open: false, edit: null });
    };
    return app.perform(put(now), put(was));
  }
  const edit = (f) => { begin(); live(f(clone(run().now))); done(); };
  /** Forget the part that's open, so the next change starts from what's shown. */
  function letGo() { part = pick = base = null; before = false; }

  function choosePart(name) {
    if (stage.moving) play(null);
    letGo();
    part = name; much = 1; base = run().now; cards = null; chosen++;
    refresh();
  }
  function pickVersion(name) {
    const v = versionsOf(part, run().now.who).find(([n]) => n === name)?.[1], now = v ? withVersion(base, v, much) : base;
    pick = v ? name : null;
    begin(); live(now); done();
  }
  function play(clip) { if (tool !== "look" && clip) before = false; stage.move(clip); refresh(); }

  const source = (f) => `${f.name}|${f.i}`;
  /** Where the body lies in the views, for those that are still the pictures it was measured in. */
  const placed = () => { const all = views(); return Object.fromEntries(Object.entries(run().places || {}).filter(([v, p]) => all[v] && p.of === source(all[v]))); };
  function start(b, at) {
    const all = views(), places = Object.fromEntries(Object.entries(at).filter(([v]) => all[v]).map(([v, p]) => [v, { ...p, of: source(all[v]) }]));
    const r = run(), id = app.project, was = { start: r.start, now: r.now, places: r.places, rigged: r.rigged, step: r.step }, now = { start: b, now: b, places, rigged: false, step: "shape" };
    letGo();
    const put = (v, step) => async () => { Object.assign(run(id), v); letGo(); seen = null; app.save(); app.go({ tool: "body", step, one: null, batch: null, open: false, edit: null }); };
    return app.perform(put(now, "shape"), put(was, was.now ? "shape" : run(id).tries ? "tries" : "views"));
  }
  const tallNow = () => { const r = run(); return r.now?.tall ?? r.tall ?? plain(r.who || "Woman").tall; };
  function setTall(cm) {
    const r = run(), tall = Math.round(Math.max(30, Math.min(400, cm || tallNow() * 100))) / 100;
    r.tall = tall;
    if (base) base = { ...base, tall };       // what the versions of a part start from
    if (r.now && r.now.tall !== tall) edit((b) => ({ ...b, tall })); else { app.save(); refresh(); }
  }

  function approve() {
    const r = run(), id = app.project, was = r.done, now = clone(r.now);
    const put = (v, step) => async () => { Object.assign(run(id), { done: v, step }); seen = null; app.save(); app.go({ tool: "body", step, one: null, batch: null, open: false, edit: null }); };
    if (stage.moving) stage.move(null);
    app.perform(put(now, "done"), put(was, "rig"));
  }
  function save() {
    const b = shownBody(), name = app.projectName() || "Character", S3 = baked(m, stage.builder.build(b), b.pose), file = new Blob([glbOf(m, S3, { scale: b.tall / SIZE, name: `${name} body`, how: rigOf(b), moves: forFile(m, S3) })], { type: "model/gltf-binary" }), href = URL.createObjectURL(file);
    const a = el("a", { href, download: `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "character"}-body.glb` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }

  // --- pictures of bodies ----------------------------------------------------------------------------------

  const shots = new Map();      // what a body looked like: its description → canvas
  function shot(list, w, h, aims, tag, quick = false) {
    const key = (b) => `${tag}|${JSON.stringify({ ...b, tall: 0, rig: 0 })}`, left = list.filter((b) => !shots.has(key(b)));
    if (left.length) { const was = stage.moving; stage.shots(left, w, h, aims, quick).forEach((c, i) => shots.set(key(left[i]), c)); if (was) stage.moving = was; seen = null; }
    for (const k of shots.keys()) { if (shots.size <= 60) break; shots.delete(k); }
    return list.map((b) => { const c = shots.get(key(b)), copy = el("canvas", { width: c.width, height: c.height }); copy.getContext("2d").drawImage(c, 0, 0); return copy; });
  }

  // --- on the page ----------------------------------------------------------------------------------------

  const sideBox = el("div", { class: "stack loose" }), sheetBox = el("div", { class: "views" }), work = el("div", { class: "bodywork" }), underBox = el("div", { class: "row moves" }), barBox = el("div", { class: "looks" });
  const scrub = el("input", { type: "range", min: 0, max: 1, step: .001, "aria-label": "Moment", oninput: () => { stage.paused = true; stage.time = +scrub.value; stage.dirty = true; }, onchange: () => drawMoves() });
  let keys = {}, cards = null, inputs = [];
  /** Fills a box again only when what it shows is another thing, so a slider under the finger stays. */
  function once(box, name, key, make) {
    if (change || (keys[name] === key && box.childNodes.length)) return;
    keys[name] = key;
    const at = box.contains(document.activeElement) && document.activeElement.dataset.id;
    fill(box, make());
    if (at) box.querySelector(`[data-id="${CSS.escape(at)}"]`)?.focus();
  }
  /** Draws what belongs to this step again, without the rest of the page. */
  function refresh() { if (on() && app.project) { app.drawStage(); app.drawSide(); } }
  const pressed = (label, id, yes, act, more = {}) => button(label, act, { "aria-pressed": String(!!yes), "data-id": id, ...more });

  const framed = (c, w, h, label) => { const o = el("canvas", { width: w, height: h, "aria-label": label, role: "img" }); o.getContext("2d").drawImage(c, (w - c.width) / 2, h - c.height); return o; };
  function sheet() {
    const all = views(), r = run(), note = Object.fromEntries((fresh(r) ? r.notes : []).map((n) => [n.view, n.text])), figs = Object.fromEntries(VIEWS.map((v) => [v, figure(all[v])]));
    // Every view in a frame of the same shape, so the figures keep their sizes next to each other.
    const high = Math.max(1, ...Object.values(figs).map((f) => f?.h || 0)), wide = Math.max(1, ...Object.values(figs).map((f) => f?.w || 0));
    once(sheetBox, "sheet", JSON.stringify([app.project, all, note, VIEWS.map((v) => figs[v] && (figs[v].error || true))]), () => VIEWS.map((v) => {
      const f = figs[v];
      return el("figure", { class: note[v] ? "off" : "" },
        el("div", { class: "figure" }, f?.canvas ? framed(f.canvas, wide, high, `${LABEL[v]} view`)
          : el("p", { class: "dim sm" }, f?.error || (all[v] ? "Loading…" : "No picture yet"))),
        el("figcaption", {}, el("strong", {}, LABEL[v]), note[v] ? el("p", { class: "sm", role: "alert" }, note[v]) : null, button(all[v] ? "Use another picture" : "Choose a picture", () => choose(v), { "data-id": v })));
    }));
    return sheetBox;
  }
  function triesView() {
    const r = run(), ready = Object.values(views()).map((f) => !!figure(f));       // the pictures may still be loading
    once(work, "work", JSON.stringify(["tries", app.project, r.checked, !!stage, ready]), () => {
      const aims = [0, Math.PI / 2, Math.PI].map((a) => Stage.whole(a)), W = 340, H = 480, list = [...r.tries.map((t) => ({ ...plain(r.who), sliders: t.sliders, points: t.points, details: t.details || {}, pose: poseOf(t.places) || plain(r.who).pose })), { ...plain(r.who), pose: poseOf(r.tries[0].places) || plain(r.who).pose }], pics = shot(list, W, H, aims, "try");
      const drawn = el("canvas", { width: W * 3, height: H }), g = drawn.getContext("2d"), all = views();
      ["front", all.left ? "left" : "right", "back"].forEach((v, i) => {
        const f = figure(all[v]);
        if (!f?.canvas) return;
        const k = H / 1.08 / f.h;
        g.drawImage(f.canvas, W * (i + .5) - (f.w * k) / 2, H * .963 - f.h * k, f.w * k, f.h * k);
      });
      return el("div", { class: "bodies" }, el("div", { class: "one" }, drawn, el("span", {}, "Your pictures")),
        [...r.tries, { name: "Plain body", places: r.tries[0].places }].map((t, i) => button([pics[i], el("span", {}, t.name)], () => start({ ...list[i], tall: tallNow() }, t.places), { class: "one" })));
    });
    work.classList.remove("beside-it");       // Shape it leaves room there for the pictures
    return work;
  }
  /** The pictures beside the body: the plain views first, then the approved ones, then what was added. */
  function besides() {
    const r = run(), all = views(), places = placed(), out = [];
    const measured = (name, n, i) => () => { const c = cut(name, n), f = c?.figures?.[i]; return f ? { width: c.width, height: c.height, k: f.h / SIZE, x: f.at[0] + f.w / 2, y: f.at[1] + f.h } : null; };
    // Only the figure that's asked for, with a little room; with one figure the whole picture.
    const around = (name, n, i) => () => {
      const c = n > 1 && cut(name, n), f = c?.figures?.[i], room = f && f.h * .05;
      if (!f) return null;
      const l = Math.max(0, f.at[0] - room), t = Math.max(0, f.at[1] - room), r = Math.min(c.width, f.at[0] + f.w + room), b = Math.min(c.height, f.at[1] + f.h + room);
      return [l / c.width, t / c.height, (r - l) / c.width, (b - t) / c.height];
    };
    const put = (id, label, view, kind, { name, i, n }, place) => { const p = app.byName(name); if (p && !out.some((o) => o.id === id)) out.push({ id, label, view, kind, i, n, url: p.url, thumb: p.thumb, part: around(name, n, i), place: place || measured(name, n, i) }); };
    for (const v of VIEWS) if (all[v]) put(`${all[v].name}|${all[v].i}`, `${LABEL[v]}, plain`, v, "plain", all[v], () => {
      const c = cut(all[v].name, all[v].n), f = c?.figures?.[all[v].i], at = places[v];
      return f && at ? { width: c.width, height: c.height, k: at.k, x: f.at[0] + at.x, y: f.at[1] + at.y } : measured(all[v].name, all[v].n, all[v].i)();
    });
    for (const a of app.approved()) put(`${a.name}|${a.i}`, a.label, a.view, "drawn", a);
    for (const name of r.extra || []) put(`${name}|0`, "Added picture", null, "own", { name, i: 0, n: 1 });
    return out;
  }
  async function addPicture() {
    const id = app.project, got = await app.pickPicture("Add a picture", false, id);
    if (!got || app.project !== id) return;
    await app.loadPictures();
    const r = run(id);
    r.extra = [...new Set([...(r.extra || []), got.name])];
    app.save();
    refresh();
    pictures.open(pictures.items.findIndex((p) => p.id === `${got.name}|0`));
  }
  const overlay = el("input", { type: "range", min: 0, max: 1, step: .05, value: 0, "aria-label": "Character overlay", oninput: () => { const was = stage.overlay > 0; stage.overlay = +overlay.value; if (stage.overlay && !stage.view) stage.look(stage.nearest()); if (was !== stage.overlay > 0 && !stage.moving) stage.stand(); stage.dirty = true; bar(); } });
  function bar() {
    if (!stage) return;
    const some = Object.keys(placed()).length > 0;
    once(barBox, "bar", JSON.stringify([stage.view, showPictures, stage.grid, some, V.step === "rig", xray]), () => [
      Object.keys(ANGLE).map((v) => pressed(LABEL[v], v, stage.view === v, () => { stage.look(v); pictures.match(v); bar(); })),
      pressed("Pictures", "pictures", showPictures, () => { showPictures = !showPictures; refresh(); }),
      pressed("Grid", "grid", stage.grid, () => { stage.grid = pictures.grid = !stage.grid; stage.dirty = true; pictures.draw(); bar(); }, { title: "Squares of 10 cm over the body and the pictures" }),
      V.step === "rig" ? pressed("Bones", "bones", xray, () => { xray = !xray; paint(); bar(); }, { title: "Shows the skeleton through the skin. An animation moves the main bones; the helper bones follow by themselves and keep the joints in shape." }) : null,
      V.step === "rig" && xray ? el("div", { class: "legend" }, [["Main bones", COLORS.bone], ["Helper bones", COLORS.helper]].map(([name, color]) => el("span", {}, el("i", { class: "key", style: `background:${color}` }), name))) : null,
      some ? el("label", { title: "Lays the drawn view over the body, which then stands as the drawing does" }, "Character overlay", overlay) : null,
      button("−", () => stage.zoom(1 / 1.25), { "aria-label": "Zoom out" }), button("+", () => stage.zoom(1.25), { "aria-label": "Zoom in" })]);
  }
  function room() {
    const items = besides(), places = placed(), all = views(), ready = Object.keys(places).filter((v) => figure(all[v])?.canvas);
    once(work, "work", JSON.stringify(["room", app.project, showPictures]), () => [showPictures ? pictures.el : null, stage.el]);
    work.classList.toggle("beside-it", showPictures);
    if (!stage.el.contains(barBox)) stage.el.append(barBox);
    const key = JSON.stringify([app.project, places, ready, ready.map((v) => all[v])]);
    if (keys.plates !== key) { keys.plates = key; stage.pictures(Object.fromEntries(ready.map((v) => [v, figure(all[v]).canvas])), places); if (!stage.moving && stage.S) stage.stand(); }
    const list = JSON.stringify([app.project, items.map((p) => [p.id, p.label, p.part()])]);
    if (keys.list !== list) { keys.list = list; pictures.show(items); }
    pictures.tall = stage.body?.tall ?? SIZE;
    if (showPictures) requestAnimationFrame(() => pictures.draw());
    bar();
    paint();
    stage.wake();
    return work;
  }

  const range = (label, id, lo, hi, step, value, oninput, more = {}) => el("label", { class: "slide", title: more.title }, label, el("input", { type: "range", min: lo, max: hi, step, value, "data-id": id, ...more, oninput }));
  /** A slider of the body: what it shows, and what a move of it changes. */
  function slide(label, id, lo, hi, read, write, ofPart = false) {
    const i = el("input", { type: "range", min: lo, max: hi, step: .01, value: read(run().now), "data-id": id });
    i.addEventListener("input", () => { if (!change) { if (stage.moving && tool === "points") play(null); begin(); pick = null; if (!ofPart) part = base = null; } live(write(clone(run().now), +i.value), true); });
    // The part stays open with a slider of its own, and its versions start from the body as it is now.
    i.addEventListener("change", () => { if (change && ofPart && part) { base = run().now; cards = null; chosen++; } done(); });
    inputs.push([i, read]);
    return el("label", { class: "slide" }, label, i);
  }
  const group = (name, inside) => el("details", { open: open === name, ontoggle: (e) => { if (e.target.open) { open = name; for (const d of sideBox.querySelectorAll("details")) if (d !== e.target) d.open = false; } else if (open === name) open = ""; } }, el("summary", { "data-id": name }, name), el("div", { class: "stack" }, inside));

  const plainStart = () => button("Start from a plain body", () => start({ ...plain(run().who), tall: tallNow() }, {}), { disabled: !run().who || !stage });
  const bringIn = () => el("div", { class: "row" }, button("Bring in a finished model", () => {}, { disabled: true }), tip("For a model made in another program or by a service. It isn't ready yet."));
  const height = () => el("label", { class: "slide" }, "Height in cm", el("input", { type: "number", min: 30, max: 400, value: Math.round(tallNow() * 100), "data-id": "tall", onchange: (e) => setTall(+e.target.value) }));

  function sideViews() {
    const r = run(), busy = fitting?.project === app.project && fitting.key === keyOf(r) ? fitting : null, ok = fresh(r), none = !Object.keys(views()).length;
    return [
      choices("who", "Whose body is it?", [["Woman", "A woman's"], ["Man", "A man's"]], r.who, (v) => { const was = { who: r.who, tall: r.tall }; if (v !== r.who) set(app.project, { who: v, tall: null }, was); }),
      r.who ? height() : null,
      none ? app.ownViews() ? helped(el("h3", {}, "Choose your body reference"), "One picture for each side you have: the whole body without the outfit, on a plain background, arms held away from it. The front alone is enough to begin, but each side makes the body more like yours.")
        : [el("p", {}, "There is no body reference yet."), button("Draw it first", () => app.openViews())] : null,
      busy?.error || broken ? [el("p", { class: "note bad", role: "alert" }, busy?.error || broken), button("Try again", () => { if (broken) prepare(true); if (busy?.error) check(true); app.render(); })] : null,
      busy && !busy.error ? el("div", { class: "stack", role: "status" }, el("span", {}, "Checking that the views match"), el("progress", { max: 1, value: busy.step })) : null,
      ok && !r.notes.length ? el("p", { role: "status" }, "The views match each other.") : null,
      ok && r.notes.length ? el("div", { class: "note bad" }, r.notes.map((n) => el("p", {}, n.text)), el("span", { class: "sm" }, "Redraw that view or choose another picture for it. You can also go on.")) : null,
      button("Generate 3D bodies", () => step("tries"), { class: "main", disabled: !ok, title: ok ? "" : none ? "First choose your body reference" : !r.who ? "First say whose body it is" : "" }),
      plainStart(), bringIn()];
  }
  function sideTries() {
    return helped(el("h3", {}, "Click the one you like best"), "Each one is only a start. They follow the outline of your pictures, which doesn't show the muscles inside it. You bring those out in Shape it, and everything else can be changed there too.");
  }
  function sideShape() {
    const r = run(), who = r.now.who, parts = Object.entries(PARTS_OF);
    inputs = [];
    if (tool === "part" && part && !cards) {
      const list = versionsOf(part, who);
      cards = shot([base, ...list.map(([, v]) => withVersion(base, v, 1.5))], 220, 220, [() => stage.aim(part)], `part ${part} ${JSON.stringify(base)}`, true);
      paint();
    }
    return [
      el("div", { class: "stack" }, el("h3", {}, "Shape with"), el("div", { class: "row" }, TOOLS.map(([id, name, help]) => pressed(name, id, tool === id, () => { tool = id; if (id === "joints") open = "Pose"; letGo(); if (stage.moving) stage.move(null); stage.locking = false; refresh(); }, { title: help })))),
      tool === "part" ? el("div", { class: "pick-part" }, helped(el("label", { htmlFor: "part" }, "Part"), "Choose it here, or click it on the body."),
        el("select", { id: "part", "data-id": "which", onchange: (e) => { if (e.target.value) choosePart(e.target.value); else { letGo(); refresh(); } } },
          [["", ["Choose a part"]], ...parts].map(([id, [name]]) => el("option", { value: id, selected: id === (part || "") }, name)))) : null,
      tool === "part" && part ? el("div", { class: "stack" },
        el("div", { class: "takes" }, ["As it was", ...versionsOf(part, who).map(([n]) => n)].map((n, i) => pressed([cards[i], el("span", {}, n)], "v-" + n, i ? pick === n : !pick, () => pickVersion(i ? n : null)))),
        pick ? muchSlider() : null,
        had(INSIDE[part] || [], who).map((k) => under(k, undefined, "q-", true))) : null,
      tool === "points" ? el("div", { class: "stack" }, range("Reach", "reach", 3, 28, .5, stage.reach, (e) => { stage.reach = +e.target.value; }, { title: "How far around a point the body follows when you pull it" }),
        el("div", { class: "row" }, pressed("Lock points", "lock", stage.locking, () => { stage.locking = !stage.locking; refresh(); }, { title: "Turn this on, then click the points that have to stay where they are" }),
          Object.keys(r.now.lock).length ? button("Unlock all", () => edit((b) => ({ ...b, lock: {} }))) : null)) : null,
      tool === "grab" ? range("Size", "size", 3, 20, .5, stage.size, (e) => { stage.size = +e.target.value; }, { title: "How much skin comes along" }) : null,
      el("div", {}, GROUPS.map(([name, , keysFor]) => group(name, [name === "Build" ? height() : null, keysFor(who).map((k) => slide(SLIDERS[k][0], k, SLIDERS[k][1], SLIDERS[k][2], (b) => b.sliders[k] || 0, (b, v) => { b.sliders[k] = v; return b; })), name === "Chest" && who === "Man" ? nippleSliders() : null])),
        group("Muscles", [helped(under("definition", "Definition"), "From smooth to cut. It brings out every muscle at once; the sliders below change one at a time."), UNDER.map(([name, keys]) => [el("h4", {}, name), ...had(keys, who).map((k) => under(k))])]),
        group("Bones", BONES.map((k) => under(k))),
        group("Pose", poseGroup())),
      el("div", { class: "stack" }, el("h3", {}, "Versions"), el("div", { class: "row" }, button("Keep this one", keep, { disabled: before }), pressed("Show the first try", "before", before, () => { before = !before; refresh(); }, { disabled: !r.start })),
        r.kept.length ? el("div", { class: "takes kept" }, shot(r.kept.map((k) => k.b), 110, 220, [Stage.whole(.3)], "kept").map((c, i) => el("div", {}, button([c, el("span", {}, r.kept[i].name)], () => { const b = clone(r.kept[i].b); edit(() => b); letGo(); refresh(); }, { title: "Go back to this one" }),
          button("×", () => { const was = r.kept; set(app.project, { kept: was.filter((_, n) => n !== i) }, { kept: was }); }, { class: "x", "aria-label": `Remove ${r.kept[i].name}` })))) : null),
      button("Rig this body", () => step("rig"), { class: "main", disabled: before }),
    ];
  }
  const nippleSliders = () => Object.entries(NIPPLES).map(([k, [name, lo, hi, usual]], i) => { const s = slide(name, "d-" + k, lo, hi, (b) => b.details[k] ?? usual, (b, v) => { b.details[k] = v; return b; }); return i ? s : helped(s, "All the way to the left there are none."); });

  const rigOf = (b) => b.rig || RIG;
  function sideRig() {
    inputs = [];
    const ofJoint = (label, k) => slide(label, "j-" + k, -1, 1, (b) => rigOf(b).joints[joint]?.[k] || 0, (b, v) => { const r = rigOf(b); return { ...b, rig: { ...r, joints: { ...r.joints, [joint]: { ...r.joints[joint], [k]: v } } } }; });
    return [
      helped(slide("Muscle flex", "flex", 0, MOST_FLEX, (b) => rigOf(b).flex, (b, v) => ({ ...b, rig: { ...rigOf(b), flex: v } })), "How much muscles bulge when a joint bends, from not at all to exaggerated."),
      el("div", { class: "stack" }, helped(el("h3", {}, "Joint"), "Pick one to see it bent and to change how it folds. Left and right get the same."),
        el("div", { class: "row" }, Object.entries(JOINTS).map(([id, [name]]) => pressed(name, "joint-" + id, joint === id, () => { joint = id; if (!stage.moving || stage.moving in TESTS) stage.move(BENDS[id]); refresh(); }))),
        helped(ofJoint("Fullness", "full"), "How thick the joint stays when it bends."),
        helped(ofJoint("Fold sharpness", "fold"), "To the left the fold is soft and round, to the right it's tight, with a clearer corner on the outside.")),
      el("div", { class: "row" }, button("Reset", () => edit((b) => { delete b.rig; return b; }), { disabled: !run().now.rig, title: "Puts muscle flex and every joint back to where they started" })),
      button("Approve this body", approve, { class: "main" }),
    ];
  }
  /** A slider for what lies under the skin. */
  const under = (k, name = MUSCLES[k]?.[0] || DETAIL_NAMES[k], id = "d-", ofPart = false) => slide(name, id + k, leastOf(k), MAX_DETAIL, (b) => b.details[k] || 0, (b, v) => { b.details[k] = v; return b; }, ofPart);
  /** Those of these muscles that this kind of body has. */
  const had = (keys, who) => keys.filter((k) => !MUSCLES[k]?.[4] || MUSCLES[k][4] === who);
  /** How it stands. The sliders turn both sides, or only one. */
  function poseGroup() {
    const sides = stage.sides, h = sides === "r" ? "r" : "l", can = drawn();
    return [
      el("div", { class: "row small" }, [["both", "Both sides"], ["l", "Left"], ["r", "Right"]].map(([id, name]) => pressed(name, "side-" + id, sides === id, () => { stage.sides = id; refresh(); }))),
      TURNS.map(([k, name, lo, hi]) => slide(name, "p-" + k, lo, hi, (b) => b.pose?.[`${k}_${h}`] || 0, (b, v) => { b.pose = { ...b.pose, ...Object.fromEntries((sides === "both" ? ["l", "r"] : [h]).map((s) => [`${k}_${s}`, Math.round(v * 10) / 10])) }; return b; })),
      el("div", { class: "row small" }, can ? button(matching ? "Matching…" : "Match the reference", matchPose, { disabled: !!matching, title: "Finds how the figures in your reference stand, and lets the body stand like that. Its shape stays." }) : null,
        button("A-pose", () => { letGo(); edit((b) => ({ ...b, pose: { ...APOSE } })); }, { title: "Arms nearly straight and away from the body" }))];
  }
  /** Finds the pose of the drawn figures again for the body as it is now. */
  let matching = null;
  function matchPose() {
    const id = app.project, r = run(), all = Object.entries(views()).map(([view, f]) => [view, figure(f), f]).filter(([, f]) => f?.on);
    if (!all.length) return;
    const mine = (matching = new Worker(new URL("./worker.js", import.meta.url), { type: "module" })), over = () => { mine.terminate(); if (matching === mine) matching = null; };
    mine.onmessage = ({ data: d }) => {
      over();
      const to = S().projects[id]?.body;
      if (d.places && to?.now && app.project === id && V.tool === "body" && V.step === "shape") { letGo(); const was = { now: to.now, places: to.places }, places = Object.fromEntries(all.filter(([v]) => d.places[v]).map(([v, , f]) => [v, { ...d.places[v], of: source(f) }])); set(id, { now: { ...to.now, pose: poseOf(places) }, places }, was); }
      else if (d.error) app.fail(new Error(d.error));
      refresh();
    };
    mine.onerror = (e) => { e.preventDefault(); over(); app.fail(new Error("Matching stopped. Try again.")); refresh(); };
    mine.postMessage({ who: r.now.who, sliders: r.now.sliders, views: all.map(([view, { w, h, on: inside, past }]) => ({ view, w, h, on: inside, past })) });
    refresh();
  }
  /** How strong the picked version is. */
  function muchSlider() {
    const v = versionsOf(part, run().now.who).find(([n]) => n === pick)[1];
    const i = el("input", { type: "range", min: 0, max: 2.5, step: .05, value: much, "data-id": "much", oninput: () => { if (!change) begin(); much = +i.value; live(withVersion(base, v, much), true); }, onchange: done });
    return el("label", { class: "slide" }, "How much", i);
  }
  function keep() {
    const r = run(), n = 1 + Math.max(0, ...r.kept.map((k) => +k.name.split(" ")[1] || 0));
    set(app.project, { kept: [...r.kept, { name: `Version ${n}`, b: clone(r.now) }] }, { kept: r.kept });
  }
  function sideDone() {
    return [el("h2", {}, "The body is approved"), el("p", {}, "It's kept in this task, with its rig."),
      helped(button("Download it as GLB", save, { class: "main", title: "For Godot, Blender and other 3D programs" }), "The body with all its bones and the seven moves. In the moves the helper bones move too. An animation from somewhere else moves only the main bones, and the helpers go along with them.")];
  }
  /** The side of the page. It stays the same element, so nothing under the pointer is swapped while it's used. */
  function side() {
    const r = run(), b = V.step === "done" ? r.done : r.now;
    const key = JSON.stringify([app.project, V.step, r.who, !!stage, broken, V.step === "views" ? [views(), app.ownViews(), r.checked, tallNow(), fitting?.project === app.project && [fitting.step, fitting.error]] : V.step === "shape" ? [tool, part, pick, before, stage?.locking, stage?.sides, !!matching, drawn(), r.now?.who, r.kept, !!r.start, Object.keys(r.now?.lock || {}).length > 0, part && chosen] : V.step === "rig" ? [joint, !!r.now?.rig] : ""]);
    once(sideBox, "side", key, { views: sideViews, tries: sideTries, shape: () => (stage ? sideShape() : []), rig: () => (stage ? sideRig() : []), done: sideDone }[V.step]);
    if ((V.step === "shape" || V.step === "rig") && b && !change) { for (const [i, read] of inputs) i.value = read(b); const t = sideBox.querySelector("[data-id=tall]"); if (t && t !== document.activeElement) t.value = Math.round(b.tall * 100); }
    return sideBox;
  }
  function drawMoves() {
    if (!stage || !["shape", "rig", "done"].includes(V.step)) { keys.moves = ""; return null; }
    const tests = V.step === "rig", stand = pressed("Stand", "stand", !stage.moving, () => play(null));
    once(underBox, "moves", JSON.stringify([tests, stage.moving, stage.paused]), () => [
      tests ? [helped(el("span", { class: "dim" }, "Test pose"), "Each one bends some joints as far as they go, so you see where the skin gets thin or folds badly. Studios call it a range of motion test. Play goes into the pose and back."),
        stand, Object.entries(TESTS).map(([id, [name]]) => pressed(name, "test-" + id, stage.moving === id, () => play(id))), el("i", { class: "break" })] : null,
      helped(el("span", { class: "dim" }, "Move"), "To see whether the body holds its shape when it bends. They are test moves, not the character's own. The downloaded file has them too."),
      tests ? null : stand, MOVES.map(([name, clip]) => pressed(name, clip, stage.moving === clip, () => play(clip))),
      stage.moving ? [button(stage.paused ? "Play" : "Pause", () => { stage.paused = !stage.paused; drawMoves(); }, { "data-id": "pause" }), scrub,
        el("label", { class: "row" }, "Speed", el("input", { type: "range", min: .1, max: 1.5, step: .05, value: stage.speed, "data-id": "speed", oninput: (e) => { stage.speed = +e.target.value; } }))] : null]);
    return underBox;
  }

  function step(id) { const r = run(); r.step = id; if (id === "rig") r.rigged = true; letGo(); if (stage?.moving) stage.move(null); app.save(); app.go({ tool: "body", step: id, one: null, batch: null, open: false, edit: null }); }
  let where = "";
  const can = { views: () => true, tries: () => fresh(), shape: () => !!run().now, rig: () => !!run().now, done: () => !!run().done };
  /** The body of the open task, without starting one. */
  const sofar = () => S().projects[app.project]?.body;
  const begun = () => { const r = sofar(); return !!r && !!(r.start || r.now || r.done || Object.keys(r.from || {}).length); };
  const progress = () => { const r = sofar(); return r ? [!!r.now || fresh(r), !!r.now, !!(r.rigged || r.done), !!r.done, !!r.done] : STEPS.map(() => false); };

  return {
    enter: () => { const r = run(); r.who ||= app.whose(); step(r.step && can[r.step]?.() ? r.step : r.now ? "shape" : "views"); },
    steps: () => { const done = progress(); return STEPS.map(([id, name, about], i) => app.stepButton({ name, about, done: done[i], now: V.step === id, disabled: !can[id]() }, i, () => step(id))); },
    begun, progress, stepName: () => STEPS.find(([id]) => id === V.step)?.[1] || "Base mesh & rig",
    /** The step before this one. */
    behind: () => { const at = STEPS.findIndex(([id]) => id === V.step), to = STEPS.slice(0, Math.max(0, at)).filter(([id]) => can[id]()).at(-1); return to ? { name: to[1], act: () => step(to[0]) } : null; },
    /** What goes on the stage, in the one element it always uses for that. */
    stage: () => {
      prepare();
      if (!can[V.step]?.()) V.step = "views";        // such as after an Undo, or another computer starting over
      if (V.step === "views") { check(); return sheet(); }
      if (broken) return el("div", { class: "empty" }, el("p", { role: "alert" }, broken), button("Try again", () => { prepare(true); app.render(); }));
      if (!stage) return el("div", { class: "empty" }, el("p", {}, "Getting the 3D body…"));
      return V.step === "tries" ? triesView() : room();
    },
    side, under: drawMoves,
    /** Every picture this step uses, so the page keeps them at hand. */
    pictures: () => { const b = S().projects[app.project]?.body; return b ? [...Object.values(b.from || {}).map((f) => f?.name), ...(b.extra || [])].filter(Boolean) : []; },
    /** Going somewhere else, also to another step of this one, ends whatever was being dragged. here: still on the Body screen. */
    arrived: (here) => { const now = here ? `${app.project}|${V.step}` : ""; if (now !== where) { where = now; letLoose(); if (stage?.moving) stage.move(null); } if (!here) left(); },
    left,
  };
  function letLoose() { stage?.stopFollowing?.(); done(); }
  function left() { letLoose(); if (stage?.moving) stage.move(null); letGo(); }
}
