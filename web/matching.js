// Turnaround and Body reference: a character from the front, the back and both sides, first dressed and then as a plain body, with every
// picture approved and touched up on the way. The steps and their words are in recipes.js.
//
// A step starts at its references: one of the kept pictures, clicked in the row below, and the approved views it builds on.
// From there one picture is drawn at a time. It opens by itself, and nothing is drawn without a press on a button.
//
// `app` is what studio.js lends: its state (S and V), its tools and its small elements. What has to last is the run, in
// S.projects[<project>].views: { id, step, from, box, who, left, right, words, kind, sets: step → [batch], pick: step → picture, swapped: [picture],
// mine: step → [picture with small fixes that was put aside for another], used: step → the picture that was approved,
// refs: step → [the person's own pictures to go by], boxes: step → picture → box, ask: step → what should be different,
// whose: "Woman" or "Man" for the plain body, due: step → the batch that opens by itself when it's drawn }. The front view keeps its reference in `from` and `box`.
import { VIEW_STEPS, PROP_STEPS, PROP_ALWAYS, STANDS, BODIES, PROFILE, viewRequest, viewSides, viewWords, ERASE_REQUEST } from "./recipes.js";
import { $, el, upload, words as count } from "./base.js";
import * as eye from "./view.js";
import * as fix from "./fixes.js";

/** The names of the views as the 3D body knows them. */
const SIDE = { Front: "front", Back: "back", "Left side": "left", "Right side": "right" };
const WHO = "Such as: an old wizard with a long grey beard, a dark blue robe and bare feet.";
/** The approved views a step is drawn from, in words. */
const BASE = { side: "your clean picture", ends: "your side view and your clean picture", back:"your front view", sides: "your front and back views", body: "your front view", bodies: "your plain body" };

export function matching(app) {
  const { V, button, tip, helped, more, choices } = app;
  const S = () => app.S;
  let floating = null, loop = null, held = null, donor = null, lines = true, busy = "";

  const chosen = {}, nth = () => chosen[V.step] ?? 0;      // which view of a step is the one to redraw
  const run = () => {
    const all = S().projects, id = app.project;
    all[id] ??= {};
    const r = (all[id].views ??= { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), step: "front", from: null, box: null, who: "", words: {}, kind: "blank", sets: {}, pick: {}, swapped: [], used: {} });
    r.used ??= { ...r.pick };                                // before 0.14.0 picking one was enough to approve it
    return r;
  };
  /** A weapon or prop has steps of its own, all in Turnaround. */
  const prop = () => app.kind() === "weapon", sequence = () => (prop() ? PROP_STEPS : VIEW_STEPS), isFirst = (step) => step.from[0] === "character";
  const stepOf = (id = V.step) => sequence().find((s) => s.id === id) || null;
  /** The steps of one of the two stages, or all of them; and the stage a step is in. The finished pictures are the end of the second. */
  const inStage = (stage) => sequence().filter((s) => !stage || s.stage === stage);
  const stageAt = (id = V.step) => (id === "done" ? "plain" : stepOf(id)?.stage || "views");
  /** The picture of a step that's open to look at and change. */
  const picked = (id) => app.byName(run().pick[id]);
  /** The picture of a step that was approved, which is what everything after it goes by. It stays that one while another is tried. */
  const approvedIn = (r, id) => app.byName(id === "character" ? r.from : (r.used || r.pick)[id]);
  const approved = (id) => approvedIn(run(), id);
  const ready = (step) => step.from.every((id) => !!approved(id));

  // --- the pictures a view goes by -----------------------------------------------------------------------

  /** The person's own pictures that this step goes by. The front always has one. */
  const refsOf = (step) => (isFirst(step) ? [run().from] : run().refs?.[step.id] || []).filter((n) => n && app.byName(n));
  const boxOf = (step, name) => (isFirst(step) ? run().box : run().boxes?.[step.id]?.[name]) || null;
  function setBox(step, name, box) {
    const r = run();
    if (isFirst(step)) r.box = box;
    (((r.boxes ??= {})[step.id] ??= {})[name]) = box;
  }
  /** What's on the stage at the references: the one chosen last, or else the view this one is drawn from. */
  const firstShown = (step) => app.byName(refsOf(step).at(-1)) || approved(step.from[0]);
  /** Whether the references are on screen: always before the first picture of a step, and when they're asked for. */
  const atRefs = () => V.tool === "views" && !!stepOf() && !V.one && !V.batch && !V.open && (V.ref || !itemsOf(V.step).length);
  /** One of the kept pictures was clicked: the open step goes by it. Clicked again while it's on screen, it doesn't any more. */
  function useRef(name) {
    const step = stepOf(), r = run(), now = refsOf(step);
    let on = name;
    if (isFirst(step)) { if (r.from !== name) { r.from = name; r.box = r.boxes?.[step.id]?.[name] || null; } }
    else if (!now.includes(name)) (r.refs ??= {})[step.id] = [...now, name].slice(step.id === "sides" ? -2 : -1);
    else if (atRefs() && app.current()?.name === name) { r.refs[step.id] = now.filter((n) => n !== name); on = firstShown(step)?.name; }
    app.save();
    app.go({ tool: "views", ref: true, open: false, edit: null, one: null, batch: null, on });
    app.render();                 // it may be the same picture that stays on the stage
  }
  const triesOf = (id) => (run().sets[id] || []).flatMap((b) => app.theSet(b)?.items || []);
  /** A picked picture with small fixes isn't one of the tries. Keep it beside them when another takes its place. */
  function keepMine(id) {
    const r = run(), name = r.pick[id], mine = ((r.mine ??= {})[id] ??= []);
    if (name && !mine.includes(name) && !triesOf(id).some((i) => i.name === name)) mine.unshift(name);
  }
  /** The tries of a step, and the picked one when that was changed since. */
  const itemsOf = (id) => {
    const all = [...(run().mine?.[id] || []).filter(app.byName).map((name) => ({ name })), ...triesOf(id)], now = run().pick[id];
    return now && app.byName(now) && !all.some((i) => i.name === now) ? [{ name: now }, ...all] : all;
  };
  // The words name the pictures by number, and a reference changes the count, so each way has words of its own.
  const wordsKey = (step) => (!isFirst(step) && refsOf(step).length ? `${step.id}+${refsOf(step).length}` : step.id);
  const usualWords = (step) => viewWords(step, isFirst(step) ? 0 : refsOf(step).length);
  const wordsOf = (step) => run().words[wordsKey(step)] ?? usualWords(step);
  const full = (p) => eye.picture(p.url, app.frames);
  const root = (name) => app.about(name)?.studio?.root || name;
  const viewsOf = (p, step = stepOf()) => {
    if (!step) return [];
    const flip = { "Left side": "Right side", "Right side": "Left side" };
    return run().swapped.includes(root(p.name)) ? step.views.map((v) => flip[v] || v) : step.views;
  };
  const drop = () => { floating = null; loop = null; donor = null; held = null; };
  /** A lifted part or a chosen other try belongs to one picture and one fix: leaving either, also with Back, lets go of it. */
  let place = "";
  function arrived() {
    const now = [app.project, V.tool, V.step, V.open, V.ref, V.edit, S()?.current].join("|");
    if (now !== place) drop();
    place = now;
  }

  /** Whether the picture that a step waits for is still being drawn. */
  const drawing = (id) => { const set = run().due?.[id] && app.theSet(run().due[id]); return !!set && set.items.some((i) => !i.name && !i.over && !i.error); };
  /** The picture a step was waiting for, once: when it's there, and read. Null while it isn't, or when there won't be one. */
  function arrival(id) {
    const r = run(), due = r.due?.[id];
    if (!due || drawing(id)) return null;
    const name = app.theSet(due)?.items.find((i) => i.name)?.name;
    if (name && !app.byName(name)) return null;
    delete r.due[id];
    return name || null;
  }
  /** Called when pictures have come in: the one that's waited for opens. */
  function landed() {
    if (V.tool !== "views" || V.one || V.batch || V.open || V.ref || !stepOf()) return;
    const name = arrival(V.step);
    if (name) adopt(name);
  }

  /** Go to a step: its picture, the one being drawn, or its references. */
  function show(id, to = {}) {
    drop();
    const step = stepOf(id), went = step && app.theSet(run().due?.[id])?.items.some((i) => i.error), new_ = step && arrival(id);
    if (went) to = { open: false, ...to };                   // among the tries it says why it failed
    if (new_) { keepMine(id); run().pick[id] = new_; }
    const p = step && !run().due?.[id] ? picked(id) : null, open = to.open ?? !!p;
    run().step = id;
    app.save();
    app.go({ tool: "views", step: id, open, ref: false, edit: null, one: null, batch: null, ...to, on: open ? p?.name : step && !itemsOf(id).length ? firstShown(step)?.name : undefined });
  }
  /** Go to where the work is, or with `stage` to where it is in that one: the step left there, or the first that isn't done. */
  function enter(name, stage) {
    const r = run();
    if (!r.from || !app.byName(r.from)) { r.from = name || null; r.box = null; r.step = sequence()[0].id; }
    const at = stepOf(r.step), here = inStage(stage);
    if (stage && stageAt(r.step) !== stage) { show((here.find((s) => !approvedIn(r, s.id)) || here[0]).id); return; }
    show(r.step === "done" && sequence().every((s) => approvedIn(r, s.id)) ? "done" : at && (ready(at) || r.sets[at.id]) ? at.id : sequence()[0].id);
  }
  /** Begin with this picture. */
  function choose(name) {
    Object.assign(run(), { from: name, box: null });
    show(sequence()[0].id);
  }
  const refsButton = () => button("The words and pictures it uses", toRefs, { title: "What this is drawn from. You can change it and draw again." });
  const toRefs = () => { drop(); app.go({ open: false, ref: true, edit: null, batch: null, one: null, on: firstShown(stepOf())?.name }); };
  /** Begin again with another character. The pictures made so far stay in the project. */
  function startOver() {
    const old = run(), id = app.project;
    app.perform(async () => { Object.assign(S().projects[id], { views: undefined, edited: true }); enter(app.current()?.name); }, async () => { S().projects[id].views = old; enter(); });
  }

  /** Make `name` the picture of the open step. */
  function adopt(name, id = V.step) {
    const was = run().pick[id];
    if (!V.open || was !== app.current()?.name) keepMine(id);
    drop();
    if (was) app.setMarks(was, []);
    const put = (n) => async () => { if (n) run().pick[id] = n; else delete run().pick[id]; app.save(); if (V.tool === "views") app.go({ step: id, open: !!n, ref: false, batch: null, one: null, edit: n && was ? V.edit : null, on: n }, !!was); };
    app.perform(put(name), put(was));
  }

  const px = (box, p) => box && { x_min: Math.max(0, Math.round(box[0] * p.width)), y_min: Math.max(0, Math.round(box[1] * p.width)), x_max: Math.min(p.width, Math.round(box[2] * p.width)), y_max: Math.min(p.height, Math.round(box[3] * p.width)) };
  const bare = (step) => step.id === "body" || step.id === "bodies";
  /** How the side view of a weapon or prop lies in its picture. */
  const standing = () => (STANDS[run().stand] ? run().stand : "tall");
  /** What the person said that goes with the words of a step, for these of its views. */
  const ownWords = (step, views = step.views) => {
    const r = run(), say = (text, before = "") => (text?.trim() ? `${before}${text.trim().replace(/[.\s]+$/, "")}.` : "");
    if (prop()) return [say(r.who, "It is: "), step.id === "alone" ? say(r.hidden, "What picture 1 doesn't show: ") : say(r.made, "What it's made of: "), step.id === "side" ? STANDS[standing()].words : ""].filter(Boolean).join(" ");
    return bare(step) ? `${r.whose ? `The character is a ${r.whose.toLowerCase()}. ` : ""}${r.kind === "own" ? r.own || "" : BODIES[r.kind].words}` :`${r.who} ${viewSides(views, r.left, r.right)}`;
  };
  /** What a step asks for. `different`: what should change from the picture before. */
  function settings(id = V.step, different = "") {
    const step = stepOf(id) || sequence()[0], { w, h } = prop() && step.id === "side" ? STANDS[standing()] : step;
    const as = (p, box) => p && { name: p.name, width: p.width, height: p.height, ...(box ? { box: px(box, p) } : {}) };
    const mine = refsOf(step).map((n) => as(app.byName(n), boxOf(step, n))), base = step.from.filter((f) => f !== "character").map((f) => as(approved(f)));
    const pictures = (step.own?.first ? [...mine, ...base] : [...base, ...mine]).filter(Boolean), change = different.trim().replace(/[.\s]+$/, "");
    return { step: step.id, w, h, pictures, madeFrom: base[0], prompt: viewRequest(wordsOf(step), `${ownWords(step)}${change ? ` Most important: ${change}.` : ""}`, prop() ? PROP_ALWAYS : undefined) };
  }
  /** Which run the open project is in, for record(). */
  const running = () => S()?.projects?.[app.project]?.views?.id || null;
  const has = (step, id) => !!run().sets[step]?.includes(id);
  /** Add a set of tries to a step of a project, open or not, unless that was started over since. `due`: its picture opens by itself. */
  function record(project, which, step, id, due = false) {
    const r = S().projects[project]?.views;
    if (r && (r.id || null) === which) { (r.sets[step] ??= []).push(id); if (due) (r.due ??= {})[step] = id; }
    app.save();
  }
  /** Approve the open picture and go on to the next step, which waits to be told to draw. */
  function use() {
    const all = sequence(), i = all.findIndex((s) => s.id === V.step), next = all[i + 1], p = app.current(), r = run();
    // Back can show the picture from before a small fix. What's on screen is what gets approved.
    if (r.pick[V.step] !== p.name) { keepMine(V.step); r.pick[V.step] = p.name; }
    r.used[V.step] = p.name;
    app.save();
    app.keepUsed([p]);
    // A weapon or prop goes straight on to its blockout, which is made from these.
    if (!next && prop()) app.openModel(); else show(next ? next.id : "done");
  }
  /** The person's own picture, or what's in its box, becomes the view without drawing anything. */
  const asItIs = () => busyWith("Bringing it in…", async () => {
    const p = app.current(), img = full(p), box = boxOf(stepOf(), p.name), b = box ? px(box, p) : { x_min: 0, y_min: 0, x_max: p.width, y_max: p.height };
    if (!img) throw new Error("The picture is still loading. Try again in a moment.");
    const c = Object.assign(document.createElement("canvas"), { width: b.x_max - b.x_min, height: b.y_max - b.y_min });
    c.getContext("2d").drawImage(img, -b.x_min, -b.y_min);
    await saveNew(c, "Your own picture");
  });

  // --- the small fixes ---------------------------------------------------------------------------------

  /** Gives a function that says whether this picture is still the open one. To ask again after every wait. */
  const staying = () => {
    const id = app.project, step = V.step, name = app.current()?.name;
    return () => app.project === id && V.tool === "views" && V.step === step && app.current()?.name === name;
  };
  /** Save a picture made here, as one made from the open one, and open it. Its name, or null if someone moved on meanwhile. */
  async function saveNew(canvas, ask) {
    const from = app.current(), step = V.step, id = app.project, here = staying();
    const dto = await upload(await fix.fileOf(canvas), id, "general",
      { studio: { recipe: "fix", batch: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), source: from.name, root: root(from.name), ask, step } });
    if (app.project === id) await app.loadPictures();
    if (app.project !== id) return null;
    if (!here()) {                     // it waits among the tries of its step
      ((run().mine ??= {})[step] ??= []).unshift(dto.image_name);
      app.save();
      return null;
    }
    adopt(dto.image_name, step);
    return dto.image_name;
  }
  /** Do something that takes a moment, one at a time. */
  async function busyWith(text, act) {
    if (busy) return;
    busy = text;
    app.drawSide();
    try { await act(); } catch (e) { app.fail(e); }
    busy = "";
    app.drawSide();
  }
  const change = (over = {}) => app.start("change", { prompt: S().ask.fix || "", kind: "part", vary: 0, face: false, best: false, amount: 1, blank: true, helper: false, caption: "", like: null, bigger: false, step: V.step, ...over });

  const putDown = () => busyWith("Putting it down…", async () => {
    const { done, gap } = fix.putDown(floating);
    drop();
    const name = await saveNew(done, "Moved a part");
    if (name && gap && app.current()?.name === name) await change({ prompt: ERASE_REQUEST, marks: [gap] });
  });
  const takePart = () => busyWith("Bringing it in…", async () => {
    const from = app.current(), marks = app.marks(), other = full(app.byName(donor)), img = full(from);
    if (!img || !other) throw new Error("The picture is still loading. Try again in a moment.");
    const done = fix.takeOver(img, other, marks);
    app.setMarks(from.name, []);
    await saveNew(done, "Part from another try");
  });
  function redraw() {
    const p = app.current(), step = stepOf(), all = viewsOf(p, step), w = 1 / all.length, front = isFirst(step) ? p : approved(step.id === "bodies" ? "body" : "front");
    const where = { Front: "from directly in front", Back: "from directly behind, facing away from the camera", ...PROFILE }[all[nth()]];
    const back = step.id === "sides" ? approved("back") : null, whole = (q) => q && { name: q.name, width: q.width, height: q.height, box: { x_min: 0, y_min: 0, x_max: q.width, y_max: q.height } };
    const place = [nth() * w, 0, w, p.height / p.width];
    const here = staying();
    return busyWith("Starting…", async () => {
      const img = full(p);
      if (!front) throw new Error("The picture this goes by is gone. Pick a front view first.");
      if (!img) throw new Error("The picture is still loading. Try again in a moment.");
      // The model gets to see the picture without the old figure, or it copies it.
      const clear = await upload(await fix.fileOf(fix.emptied(img, place)), "", "other");
      if (!here()) return;
      await change({
        prompt: `Picture 1 is a character sheet with one empty place. Picture 2 shows the character from the front${back ? ", picture 3 from behind" : ""}. Fill the empty place with one figure of this same character, seen ${where}, `
          + `exactly as tall as the other figures in picture 1, head and feet on the same level as theirs. ${S().ask.redraw || ""} ${viewRequest("", ownWords(step, [all[nth()]]))}`,
        marks: [fix.block(place)], blank: false, clear: clear.image_name, like: whole(front), also: whole(back),
      });
    });
  }

  /** Mirror one figure of the picture, for a side view that faces the wrong way. */
  const turn = (i) => busyWith("Turning it around…", async () => {
    const img = full(app.current());
    if (!img) throw new Error("The picture is still loading. Try again in a moment.");
    await saveNew(fix.turned(img, i, viewsOf(app.current()).length), `Turned around: ${viewsOf(app.current())[i].toLowerCase()}`);
  });

  function edit(id) {
    const on = V.edit === id ? null : id;
    drop();
    app.setMarks(S().current, []);
    app.setMode("paint");
    app.go({ edit: on, batch: null, one: null }, true);
  }

  // --- on the stage --------------------------------------------------------------------------------------

  /** Whether the brush works on the open picture, and what it uncovers. */
  const paints = () => V.tool === "views" && V.open && (V.edit === "change" || (V.edit === "from" && !!donor && !!app.byName(donor)));
  const through = () => (V.tool === "views" && V.edit === "from" && donor && app.byName(donor) ? full(app.byName(donor)) : null);

  const turned = (f, u, v, add = 0) => { const a = (u * f.cut.width * f.size) / 2, b = (v * f.cut.height * f.size) / 2 + add; return [f.x + a * Math.cos(f.turn) - b * Math.sin(f.turn), f.y + a * Math.sin(f.turn) + b * Math.cos(f.turn)]; };
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const knob = (f, k) => turned(f, 0, -1, -34 / k);

  /** Drawn over the picture: the box, the lines, a loop or a lifted part. */
  function frame(canvas) {
    const p = app.current(), at = canvas.at;
    if (!p || !at || V.one || V.batch) return;
    const d = canvas.width / canvas.clientWidth, g = canvas.getContext("2d"), ratio = p.height / p.width, dot = 1 / at.k;
    g.setTransform(at.k * d, 0, 0, at.k * d, -at.x * at.k * d, -at.y * at.k * d);
    if (atRefs()) {
      const b = refsOf(stepOf()).includes(p.name) && boxOf(stepOf(), p.name);
      if (!b) return;
      g.fillStyle = "#0b0f15a8";
      g.beginPath(); g.rect(0, 0, 1, ratio); g.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.fill("evenodd");
      g.strokeStyle = "#4fd3ea"; g.lineWidth = 2 * dot; g.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      g.fillStyle = "#fff";
      for (const [x, y] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) g.fillRect(x - 5 * dot, y - 5 * dot, 10 * dot, 10 * dot);
      return;
    }
    if (!V.open) return;
    if (floating) {
      g.save(); g.scale(1 / p.width, 1 / p.width);
      g.drawImage(floating.hole, 0, 0); fix.drop(g, floating);
      const k = at.k / p.width;
      g.strokeStyle = "#7a4dff"; g.lineWidth = 2 / k;
      g.beginPath(); CORNERS.forEach(([u, v], i) => (i ? g.lineTo(...turned(floating, u, v)) : g.moveTo(...turned(floating, u, v)))); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(...turned(floating, 0, -1)); g.lineTo(...knob(floating, k)); g.stroke();
      g.fillStyle = "#fff";
      for (const c of [knob(floating, k), ...CORNERS.map(([u, v]) => turned(floating, u, v))]) { g.beginPath(); g.arc(...c, 7 / k, 0, 7); g.fill(); g.stroke(); }
      g.restore();
    }
    if (loop) { g.strokeStyle = "#7a4dff"; g.lineWidth = 2.5 * dot; g.setLineDash([7 * dot, 5 * dot]); g.beginPath(); loop.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); g.setLineDash([]); }
    const b = lines && !prop() && bounds(p);
    if (b) for (let i = 0; i <= 8; i++) {
      const y = b[0] + ((b[1] - b[0]) * i) / 8;
      g.strokeStyle = i % 4 ? "#4b3fa655" : "#4b3fa6cc"; g.lineWidth = dot;
      g.beginPath(); g.moveTo(0, y); g.lineTo(1, y); g.stroke();
    }
    const all = viewsOf(p);
    if (V.edit === "redraw" && all.length > 1) { g.strokeStyle = "#7a4dff"; g.lineWidth = 3 * dot; g.strokeRect(nth() / all.length + 2 * dot, 2 * dot, 1 / all.length - 4 * dot, ratio - 4 * dot); }
    for (const [i, e] of [...document.querySelectorAll(".names button")].entries()) {
      const x = ((i + 0.5) / all.length - at.x) * at.k;
      e.style.left = x + "px";
      e.hidden = x < 30 || x > canvas.clientWidth - 30;
    }
  }
  const measured = new Map();
  /** The top and bottom of what's in a picture, and by how much its figures differ. Measured once. */
  function measure(p) {
    if (measured.has(p.name)) return measured.get(p.name);
    const img = full(p);
    if (!img) return null;
    const boxes = fix.figures(img, viewsOf(p).length).filter(Boolean);
    measured.set(p.name, { ends: boxes.length ? [Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[3]))] : null, gap: fix.heightGap(img, viewsOf(p).length) });
    return measured.get(p.name);
  }
  const bounds = (p) => measure(p)?.ends;

  const extras = () => {
    const p = app.current(), all = viewsOf(p);
    return [all.length > 1 ? el("div", { class: "names" }, all.map((v, i) => button(v, () => {
      chosen[V.step] = i;
      if (V.edit === "redraw") app.render(); else app.lookAt([i / all.length, 0, 1 / all.length, p.height / p.width]);
    }, { "aria-pressed": String(V.edit === "redraw" && nth() === i), title: V.edit === "redraw" ? "Redraw this one" : "Look closer" }))) : null];
  };
  const zoomButton = () => prop() ? null : button("Lines", () => { lines = !lines; app.drawStage(); }, { "aria-pressed": String(lines), title: "Eight equal parts from head to feet, to compare the views" });

  /** A press on the picture. True when it was for something here. */
  function down(e, canvas) {
    if (V.tool !== "views" || V.one || V.batch || e.button || busy) return false;
    const q = eye.place(canvas, e), p = app.current(), near = (a, b) => Math.hypot((a[0] - b[0]) * canvas.at.k, (a[1] - b[1]) * canvas.at.k) < 16;
    if (atRefs()) {
      const step = stepOf();
      if (!p || !refsOf(step).includes(p.name)) return false;
      const b = boxOf(step, p.name), c = b && [[b[0], b[1], 2, 3], [b[2], b[1], 0, 3], [b[0], b[3], 2, 1], [b[2], b[3], 0, 1]].find((x) => near(x, q));
      held = { box: c ? [b[c[2]], b[c[3]]] : q, was: b, set: (v) => setBox(step, p.name, v), now: b, canvas };
    } else if (V.open && V.edit === "move") {
      if (!floating) { loop = [q]; held = { loop: true, canvas }; } else {
        const f = floating, at = q.map((v) => v * p.width), unit = (c) => c.map((v) => v / p.width), k = canvas.at.k / p.width;
        if (near(unit(knob(f, k)), q)) held = { turn: Math.atan2(at[1] - f.y, at[0] - f.x) - f.turn, canvas };
        else if (CORNERS.some(([u, v]) => near(unit(turned(f, u, v)), q))) held = { size: f.size / Math.hypot(at[0] - f.x, at[1] - f.y), canvas };
        else held = { shift: [at[0] - f.x, at[1] - f.y], canvas };
      }
    } else return false;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    return true;
  }
  window.addEventListener("pointermove", (e) => {
    if (!held?.canvas.isConnected) return;
    const p = app.current(), [x, y] = eye.place(held.canvas, e), ratio = p.height / p.width, X = x * p.width, Y = y * p.width;
    if (held.box) {
      const c = [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(ratio, y))], o = [Math.max(0, Math.min(1, held.box[0])), Math.max(0, Math.min(ratio, held.box[1]))];
      held.now = [Math.min(o[0], c[0]), Math.min(o[1], c[1]), Math.max(o[0], c[0]), Math.max(o[1], c[1])];
      held.set(held.now);
    } else if (held.loop) loop.push([x, y]);
    else if ("turn" in held) floating.turn = Math.atan2(Y - floating.y, X - floating.x) - held.turn;
    else if (held.size) floating.size = Math.max(0.2, Math.min(5, Math.hypot(X - floating.x, Y - floating.y) * held.size));
    else Object.assign(floating, { x: X - held.shift[0], y: Y - held.shift[1] });
    app.frames();
  });
  for (const n of ["pointerup", "pointercancel"]) window.addEventListener(n, () => {
    if (!held) return;
    const h = held;
    held = null;
    if (h.box) {
      const b = h.now;
      if (b !== h.was && (b[2] - b[0] < 0.04 || b[3] - b[1] < 0.04)) h.set(h.was);      // a click, or next to nothing
      app.save();
    }
    if (h.loop) {
      const l = loop, img = full(app.current());
      loop = null;
      floating = n === "pointerup" && l.length > 5 && img ? fix.lift(img, l) : null;
      if (!floating && l.length > 5) app.toast("Nothing in there. Draw the loop around something.");
    }
    app.drawSide();
    app.frames();
  });

  // --- the top row and the side ---------------------------------------------------------------------------

  const steps = (stage) => {
    const done = progress(stage), now = V.tool === "angle" ? "front" : V.step;
    return inStage(stage).map((s, i) => app.stepButton({ name: s.name, about: s.about, thumb: (approved(s.id) || picked(s.id))?.thumb, done: done[i], now: now === s.id, disabled: !isFirst(s) && !itemsOf(s.id).length && !ready(s) }, i, () => show(s.id)));
  };
  /** The run of the open task, without starting one. */
  const sofar = () => S().projects[app.project]?.views;
  /** Whether anything was drawn or picked yet, in all or in one of the stages. */
  const begun = (stage) => { const r = sofar(); return !!r && [...Object.keys(r.sets), ...Object.keys(r.pick)].some((id) => !stage || stageAt(id) === stage); };
  const progress = (stage) => inStage(stage).map((s) => !!sofar() && !!approvedIn(sofar(), s.id));
  /** What comes before what's on screen: the other tries of an open picture, the view whose words and pictures these are, or else the step before. */
  function behind() {
    const all = sequence(), i = all.findIndex((s) => s.id === V.step), before = V.step === "done" ? all.at(-1) : all[i - 1];
    if (V.open && itemsOf(V.step).length > 1) return { name: "the tries", act: () => { drop(); app.go({ open: false, ref: false, edit: null, batch: null }); } };
    if (atRefs() && itemsOf(V.step).length) return { name: `the ${stepOf().one}`, act: () => show(V.step) };
    return before ? { name: before.name, act: () => show(before.id) } : null;
  }

  const area = (id, label, value, oninput, placeholder = "", help = "") => el("div", { class: "stack" }, helped(el("label", { htmlFor: id }, label), help),
    el("textarea", { id, value, placeholder, oninput: (e) => { oninput(e.target.value); app.save(); } }));

  /** What a weapon or prop is asked about: in the step where the answer is used. */
  function propBox(step) {
    const r = run(), first = isFirst(step);
    return [
      area("who", "What is it?", r.who, (v) => { r.who = v; }, "Such as: a short sword with a broad blade and a round pommel", "One or two sentences. Say what's easy to get wrong. You can leave it empty: the picture says the rest."),
      first ? area("hidden", "What's hidden?", r.hidden || "", (v) => { r.hidden = v; }, "Such as: the grip, which is under a hand", "What the picture doesn't show, because something is in front of it. It gets filled in.")
        : area("made", "What is it made of?", r.made || "", (v) => { r.made = v; }, "Such as: a steel blade, a grip of dark wood", "For when the picture doesn't show it well. You can leave it empty."),
      step.id === "side" ? choices("stand", "How should it lie in the picture?", Object.entries(STANDS).map(([k, s]) => [k, s.label]), standing(), (v) => { r.stand = v; app.save(); app.drawSide(); }, "Upright suits a sword or a staff, level suits something like a saddle bag or a crossbow. The 3D model stands the same way.") : null,
    ];
  }
  function wordsBox(step) {
    const r = run(), now = wordsOf(step);
    return [
      prop() ? propBox(step) : bare(step) ? [
        choices("whose", "Whose body is it?", [["Woman", "A woman's"], ["Man", "A man's"]], r.whose, (v) => { r.whose = v; app.save(); app.drawSide(); }, "An outfit can hide the body, and then the AI guesses wrong. Base mesh & rig starts with the same answer."),
        choices("kind", "Body", Object.entries(BODIES).map(([k, b]) => [k, b.label]), r.kind, (v) => { r.kind = v; app.save(); app.drawSide(); }, "Blank mannequin is the easiest to shape and dress in 3D. Your own words takes any body you describe: what you write isn't checked or blocked. Every choice draws an adult."),
        r.kind === "own" ? area("own", "What should the body look like?", r.own || "", (v) => { r.own = v; }) : null] : area("who", "What does the character look like?", r.who, (v) => { r.who = v; }, WHO,
          "One or two sentences about how they look, not a name or a life story. Say what is easy to get wrong, such as the hair, the clothes or bare feet. You can leave it empty: the picture says the rest."),
      bare(step) || prop() ? null : [helped(el("h3", {}, "Is anything only on one side?"), "Such as one metal hand, or a tattoo on one arm. The AI easily puts those on the wrong side once it draws the back and the sides, so say here where they belong. Leave both empty if the two sides are the same."),
        ...[["left", "On the left"], ["right", "On the right"]].map(([k, label], i) => area(k, label, r[k] || "", (v) => { r[k] = v; }, i ? "Such as: a tattoo on the upper arm" : "Such as: a metal hand",
          `The character's own ${k}, which is on your ${i ? "left" : "right"} when they face you.`))],
      more("words", ["The words it uses", prop() ? "The straight view and the plain background are always added." : "The pose, the plain background and “adult” are always added."], el("textarea", { value: now, "aria-label": "The words it uses", oninput: (e) => { r.words[wordsKey(step)] = e.target.value; app.save(); } }),
        now !== usualWords(step) ? button("Put the original words back", () => { delete r.words[wordsKey(step)]; app.save(); app.drawSide(); }) : null),
    ];
  }

  const BOX = "Drag on the picture. Everything outside the box is left out, so the AI draws only this character. Leave out most of a weapon and any lettering too, or they get drawn again.";
  const ROW = "A picture that shows this side makes the view follow it. Click one in the row below to use it, and click it again to go without.";
  /** Before a view is drawn: what it goes by, and the button that draws it. */
  function sideRefs(step) {
    const r = run(), front = isFirst(step), mine = refsOf(step), p = app.current(), on = !!p && mine.includes(p.name);
    const have = prop() ? button("I already have a 3D model", app.bringModel, { title: "Skips the drawings. It opens High poly, where you bring in the file." }) : button("I already have a body reference", app.bringViews, { title: "For when you have pictures of the plain body, without the outfit. It opens Base mesh & rig, where you choose them." });
    if (front && !mine.length) return [el("h3", {}, prop() ? "Click a picture of it in the row below" : "Click a picture of your character in the row below"), have];
    return [
      front ? null : helped(el("h3", {}, `Drawn from ${BASE[step.id]}${mine.length ? ` and your picture${mine.length > 1 ? "s" : ""}` : ""}`), ROW),
      on ? helped(el("h3", {}, prop() ? "Draw a box around it" : "Draw a box around the character"), prop() ? "Drag on the picture. Everything outside the box is left out." : BOX) : null,
      on && boxOf(step, p.name) ? button("Use all of it", () => { setBox(step, p.name, null); app.save(); app.render(); }) : null,
      wordsBox(step),
      busy ? el("p", { role: "status" }, busy) : app.starter("views", () => `Make ${itemsOf(step.id).length ? "another" : "the"} ${step.one}`, bare(step) && !r.whose && r.kind !== "own" ? "First say whose body it is" : ""),
      on && !busy && step.views.length === 1 ? button("Use my picture as it is", asItIs, { title: `Makes what's in the box the ${step.one}, without drawing anything` }) : null,
      front && begun() ? button("Start over", startOver, { title: `Empties the steps for another ${prop() ? "picture" : "character"}. The pictures stay in the task.` }) : null,
      step.id === "body" ? el("div", { class: "stack end" }, have) : null,
      front ? el("div", { class: "stack end" }, have, prop() ? null : button("Another angle, as one loose picture", app.openAngle, { title: "One picture of the same character from another side. The steps here don't need it." })) : null,
    ];
  }
  function sideTries(step) {
    const items = itemsOf(step.id), left = items.filter((i) => !i.name && !i.over && !i.error).length, some = items.some((i) => app.byName(i.name));
    return [
      left ? [el("p", {}, `Drawing ${count(left, step.one, step.many)}. You can leave; it carries on.`), button("Cancel", () => (run().sets[step.id] || []).forEach((b) => { const s = app.theSet(b); if (s?.invoke && s.items.some((i) => !i.name && !i.over && !i.error)) app.cancel(s); }))]
        : some ? helped(el("h3", {}, "Click the one you like best"), "It doesn't have to be perfect. You can fix small things next.") : null,
      left ? null : [app.starter("views", () => `Make another ${step.one}`), refsButton()],
    ];
  }

  const ICON = {
    change: "M4 20c3 0 5-1 5-4M9 16 19 5c1-1 2 0 1 1L11 17M9 16l2 1",
    move: "M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
    from: "M5 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM17 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-1M6 10h5M9 8l2 2-2 2",
    redraw: "M20 12a8 8 0 1 1-2.5-5.8M20 3v4h-4",
    turn: "M12 3v18M9 7v10H3L9 7ZM15 7v10h6L15 7Z",
  };
  function fixer(id, label) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); path.setAttribute("d", ICON[id]); svg.append(path);
    return button([svg, el("span", {}, label)], () => edit(id), { "aria-pressed": String(V.edit === id) });
  }
  function panel(step, p) {
    const painted = app.marks().some((m) => !m.e), pair = (...x) => el("div", { class: "pair" }, x);
    const said = app.message() ? el("p", { class: "note bad", role: "alert" }, app.message()) : null;
    if (V.edit === "change") return [helped(el("h3", {}, "Paint over the part"), "Go a little past its edges. The AI can't see what was there, so describe all of the new part, its colors too."), area("want", "What should be there?", S().ask.fix || "", (v) => { S().ask.fix = v; }), said,
      pair(button("Change it", () => change(), { id: "go", disabled: !painted || app.sending() }), button("Remove it", () => change({ prompt: ERASE_REQUEST }), { disabled: !painted || app.sending() })), app.triesChoice()];
    if (V.edit === "move") return floating ? [helped(el("h3", {}, "Drag it where you want it"), "The top dot turns it. The corners resize it. If it left a gap in the figure, that gets filled in."), pair(button("Put it here", putDown, { class: "main" }), button("Cancel", () => { drop(); app.render(); }))]
      : [el("h3", {}, "Draw a loop around the part")];
    if (V.edit === "from") {
      const others = itemsOf(step.id).map((i) => app.byName(i.name)).filter((q) => q && q.name !== p.name && q.width === p.width && q.height === p.height);
      return [el("h3", {}, !others.length ? "There is no other try yet" : donor ? "Paint over the part to bring it in" : "Which one has the better part?"),
        el("div", { class: "pictures" }, others.map((q, i) => button(el("img", { src: q.thumb, alt: "" }), () => { donor = q.name; app.setMarks(p.name, []); app.setMode("paint"); app.render(); }, { "aria-pressed": String(donor === q.name), "aria-label": `Try ${i + 1}` }))),
        donor ? pair(button("Keep it", takePart, { disabled: !painted }), button("Start over", () => { app.setMarks(p.name, []); app.render(); }, { disabled: !painted })) : null];
    }
    if (V.edit === "turn") return [helped(el("h3", {}, "Which one faces the wrong way?"), "It's mirrored, so nothing is drawn again. The left side should face left, and the right side should face right."),
      el("div", { class: "pair" }, viewsOf(p, step).map((v, i) => (/side/.test(v) ? button(v, () => turn(i)) : null)))];
    if (V.edit === "redraw") {
      const all = viewsOf(p, step);
      return [el("h3", {}, "Which view?"), el("div", { class: "pair" }, all.map((v, i) => button(v, () => { chosen[V.step] = i; app.render(); }, { "aria-pressed": String(nth() === i) }))),
        area("redraw", "What should be different?", S().ask.redraw || "", (v) => { S().ask.redraw = v; }, "Leave it empty for a fresh try"), said, button(`Redraw: ${all[nth()]?.toLowerCase()}`, redraw, { disabled: app.sending() }), app.triesChoice()];
    }
    return null;
  }
  function sideOpen(step, p) {
    // The front and the top of an object have no height or side in common.
    const many = step.views.length > 1 && !prop(), open = panel(step, p), gap = many ? measure(p)?.gap : null, r = run();
    if (many && gap === undefined) eye.picture(p.url, app.drawSide);
    const swap = () => { const n = root(p.name), was = r.swapped, now = was.includes(n) ? was.filter((x) => x !== n) : [...was, n], put = (v) => async () => { run().swapped = v; app.save(); }; app.perform(put(now), put(was)); };
    const ask = (r.ask ??= {}), label = () => (ask[step.id]?.trim() ? "Redraw" : "Try again");
    const redo = button(label(), () => app.start("views", settings(step.id, ask[step.id])), { disabled: !!busy || app.sending(), title: "Draws the whole picture again. This one stays among the tries." });
    return [
      area("different", "What should be different?", ask[step.id] || "", (v) => { ask[step.id] = v; redo.textContent = label(); }, "Leave it empty for a fresh try"),
      redo, refsButton(),
      !V.edit && app.message() ? el("p", { class: "note bad", role: "alert" }, app.message()) : null,
      el("h3", {}, "Fix anything small"),
      el("div", { class: "fixes" }, fixer("change", "Change or remove"), fixer("move", "Move"), fixer("from", "Take from another try"), many ? [fixer("redraw", "Redraw one view"), fixer("turn", "Turn one around")] : null),
      busy ? el("p", { role: "status" }, busy) : open ? el("div", { class: "panel" }, open) : null,
      many ? helped(button("Swap the two sides", swap), "For when the picture named “Left side” really shows the character's right side.") : null,
      gap === null || gap === undefined ? null : el("p", { class: "why" }, gap < 0.1 ? "All figures are the same height." : `The heights differ by ${gap}%.`),
      el("div", { class: "stack end" }, button(`Use this ${step.one}`, use, { class: "main", disabled: !!floating || !!busy || app.sending(),
        ...(approved(step.id) && approved(step.id).name !== p.name ? { title: `Until you click this, the ${step.one} you chose before stays in use.` } : {}) }), button("Download", () => app.download([p]))),
    ];
  }
  const finals = () => sequence().map((s) => approved(s.id)).filter(Boolean);
  function sideDone() {
    return [el("h2", {}, "Your reference is ready"), el("p", {}, "The pictures are kept in this task."),
      button("Make the base mesh", () => app.openBody(), { class: "main" }),
      button("Download", () => app.download(finals()))];
  }

  return {
    enter, choose, show, arrived, landed, running, record, has, adopt, settings, steps, paints, through, frame, down, extras, zoomButton, chosenStep: () => stepOf(),
    useRef, atRefs, uses: (name) => !!stepOf() && refsOf(stepOf()).includes(name),
    /** The picture of the character that the front view is drawn from. */
    character: () => sofar()?.from || null,
    pictures: () => { const v = sofar(); return v ? [...new Set([v.from, ...Object.values(v.pick), ...Object.values(v.used || {}), ...Object.values(v.refs || {}).flat()])].filter(Boolean) : []; },
    tries: () => (stepOf() && !V.open && !atRefs() ? { id: null, recipe: "views", items: itemsOf(V.step) } : null),
    begun, progress, behind, left: (stage) => { const done = progress(stage); return inStage(stage).filter((_, i) => !done[i]).map((s) => s.name); },
    stage: () => stageAt(),
    stepName: () => (V.step === "done" ? "the finished pictures" :(stepOf() || sequence()[0]).name),
    /** The name of the approved picture of a step, or null. */
    drawn: (id) => (sofar() && approvedIn(sofar(), id)?.name) || null,
    /** "Woman" or "Man", if that was said for the plain body. */
    whose: () => sofar()?.whose || null,
    /** The approved plain body, for the 3D body: { name, views: what it shows from left to right }. */
    sheet: () => { const s = ["bodies", "body"].map((id) => stepOf(id)).find((v) => approved(v.id)), p = s && approved(s.id); return p ? { name: p.name, views: viewsOf(p, s).map((v) => SIDE[v]) } : null; },
    /** Every other approved picture, one entry for each view in it: { label, name, i, n, view }. */
    approved: () => [...(approved("character") ?[{ label: "Your picture", name: run().from, i: 0, n: 1, view: null }] : []),
      ...["front", "back", "sides"].flatMap((id) => { const p = approved(id), all = p ? viewsOf(p, stepOf(id)) : []; return all.map((v, i) => ({ label: v, name: p.name, i, n: all.length, view: SIDE[v] })); })],
    cursor: () => (V.edit === "move" || (atRefs() && refsOf(stepOf()).includes(app.current()?.name)) ? "pick" : "hand"),
    done: () => (V.step === "done" ? el("div", { class: "finals" }, VIEW_STEPS.filter((s) => approved(s.id)).map((s) => el("figure", { style: `flex:${s.w / s.h}` }, el("img", { src: approved(s.id).url, alt: s.name }), el("figcaption", {}, s.name)))) : null),
    side: () => {
      const step = stepOf(), p = app.current();
      if (V.step === "done") return sideDone();
      if (V.batch) return null;                 // tries of a change: studio.js shows those
      if (atRefs() || !step) return sideRefs(step || sequence()[0]);
      return V.open && p ? sideOpen(step, p) : sideTries(step);
    },
  };
}
