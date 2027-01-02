// Matching views: a character from the front, the back and both sides, first dressed and then as a plain body, with every
// picture approved and touched up on the way. The steps and their words are in recipes.js.
//
// `app` is what studio.js lends: its state (S and V), its tools and its small elements. What has to last is the run, in
// S.projects[<project>].views: { step, from, box, who, left, right, words, kind, sets: step → [batch], pick: step → picture, swapped: [picture],
// mine: step → [picture with small fixes that was put aside for another] }.
import { VIEW_STEPS, BODIES, viewRequest, viewSides, ERASE_REQUEST } from "./recipes.js";
import { $, el, upload, words as count } from "./base.js";
import * as eye from "./view.js";
import * as fix from "./fixes.js";

/** The names of the views as the 3D body knows them. */
const SIDE = { Front: "front", Back: "back", "Left side": "left", "Right side": "right" };
const WHO = "Such as: an old wizard with a long grey beard, a dark blue robe and bare feet.";
/** The first step, in front of those in VIEW_STEPS. */
const FIRST = { id: "character", name: "Your character", about: "Who is drawn" };

export function matching(app) {
  const { V, button, tip, helped, more, choices } = app;
  const S = () => app.S;
  let floating = null, loop = null, held = null, donor = null, lines = true, busy = "";

  const chosen = {}, nth = () => chosen[V.step] ?? 0;      // which view of a step is the one to redraw
  const run = () => {
    const all = S().projects, id = app.project;
    all[id] ??= {};
    return (all[id].views ??= { step: "character", from: null, box: null, who: "", words: {}, kind: "blank", sets: {}, pick: {}, swapped: [] });
  };
  const stepOf = (id = V.step) => VIEW_STEPS.find((s) => s.id === id) || null;
  const picked = (id) => app.byName(id === "character" ? run().from : run().pick[id]);
  const ready = (step) => step.from.every(picked);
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
  const wordsOf = (step) => run().words[step.id] ?? step.words;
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
    const now = [app.project, V.tool, V.step, V.open, V.edit, S()?.current].join("|");
    if (now !== place) drop();
    place = now;
  }

  /** Go to a step: its picked picture, or its tries. */
  function show(id, to = {}) {
    drop();
    const p = id === "done" ? null : picked(id);
    run().step = id;
    app.save();
    app.go({ tool: "views", step: id, open: id !== "character" && !!p, edit: null, one: null, batch: null, ...to, on: p?.name });
  }
  function enter(name) {
    const r = run();
    if (!r.from || !app.byName(r.from)) { r.from = name || null; r.box = null; r.step = "character"; }
    const at = stepOf(r.step);
    show(r.step === "done" && VIEW_STEPS.every((s) => picked(s.id)) ? "done" : at && (ready(at) || r.sets[at.id]) ? at.id : "character");
  }
  function choose(name) {
    Object.assign(run(), { from: name, box: null });
    show("character");
  }
  async function another() {
    const got = await app.pickPicture("Which character?", false, app.project);
    if (got) choose(got.name);
  }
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
    const put = (n) => async () => { if (n) run().pick[id] = n; else delete run().pick[id]; app.save(); if (V.tool === "views") app.go({ step: id, open: !!n, batch: null, one: null, edit: n && was ? V.edit : null, on: n }, !!was); };
    app.perform(put(name), put(was));
  }

  const px = (box, p) => box && { x_min: Math.max(0, Math.round(box[0] * p.width)), y_min: Math.max(0, Math.round(box[1] * p.width)), x_max: Math.min(p.width, Math.round(box[2] * p.width)), y_max: Math.min(p.height, Math.round(box[3] * p.width)) };
  const bare = (step) => step.id === "body" || step.id === "bodies";
  /** What the person said that goes with the words of a step, for these of its views. */
  const ownWords = (step, views = step.views) => {
    const r = run();
    return bare(step) ? (r.kind === "own" ? r.own || "" : BODIES[r.kind].words) : `${r.who} ${viewSides(views, r.left, r.right)}`;
  };
  function settings(id = V.step === "character" ? "front" : V.step) {
    const step = stepOf(id) || VIEW_STEPS[0], r = run();
    const pictures = step.from.map((f) => { const p = picked(f); return p && { name: p.name, width: p.width, height: p.height, ...(f === "character" && r.box ? { box: px(r.box, p) } : {}) }; }).filter(Boolean);
    return { step: step.id, w: step.w, h: step.h, pictures, prompt: viewRequest(wordsOf(step), ownWords(step)) };
  }
  const draw = (id) => app.start("views", settings(id));
  /** Which character the open project's run is about, for record(). */
  const running = () => S()?.projects?.[app.project]?.views?.from || null;
  const has = (step, id) => !!run().sets[step]?.includes(id);
  /** Add a set of tries to a step of a project, open or not, unless that has begun with another character since. */
  function record(project, from, step, id) {
    const r = S().projects[project]?.views;
    if (r && r.from === from) (r.sets[step] ??= []).push(id);
    app.save();
  }
  /** Approve the open picture and go on. The next step draws its first tries by itself. */
  function use() {
    const i = VIEW_STEPS.findIndex((s) => s.id === V.step), next = VIEW_STEPS[i + 1], p = app.current();
    // Back can show the picture from before a small fix. What's on screen is what gets approved.
    if (run().pick[V.step] !== p.name) { keepMine(V.step); run().pick[V.step] = p.name; app.save(); }
    app.keepUsed([p]);
    if (!next) { show("done"); return; }
    show(next.id);
    if (!itemsOf(next.id).length) draw(next.id);
  }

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
  const change = (over = {}) => app.start("change", { prompt: S().ask.fix || "", kind: "part", vary: 0, face: false, best: false, amount: 1, blank: false, helper: false, caption: "", like: null, bigger: false, step: V.step, ...over });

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
    const p = app.current(), step = stepOf(), all = viewsOf(p, step), w = 1 / all.length, front = picked(step.id === "bodies" ? "body" : "front");
    const where = { Front: "from directly in front", Back: "from directly behind, facing away from the camera", "Left side": "from the character's left side in full profile", "Right side": "from the character's right side in full profile" }[all[nth()]];
    const back = step.id === "sides" ? picked("back") : null, whole = (q) => q && { name: q.name, width: q.width, height: q.height, box: { x_min: 0, y_min: 0, x_max: q.width, y_max: q.height } };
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
        marks: [fix.block(place)], clear: clear.image_name, like: whole(front), also: whole(back),
      });
    });
  }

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
    if (V.step === "character") {
      const b = run().box;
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
    const b = lines && bounds(p);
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
  const zoomButton = () => button("Lines", () => { lines = !lines; app.drawStage(); }, { "aria-pressed": String(lines), title: "Eight equal parts from head to feet, to compare the views" });

  /** A press on the picture. True when it was for something here. */
  function down(e, canvas) {
    if (V.tool !== "views" || V.one || V.batch || e.button || busy) return false;
    const q = eye.place(canvas, e), p = app.current(), near = (a, b) => Math.hypot((a[0] - b[0]) * canvas.at.k, (a[1] - b[1]) * canvas.at.k) < 16;
    if (V.step === "character") {
      const b = run().box, c = b && [[b[0], b[1], 2, 3], [b[2], b[1], 0, 3], [b[0], b[3], 2, 1], [b[2], b[3], 0, 1]].find((x) => near(x, q));
      held = { box: c ? [b[c[2]], b[c[3]]] : q, was: b, canvas };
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
      run().box = [Math.min(o[0], c[0]), Math.min(o[1], c[1]), Math.max(o[0], c[0]), Math.max(o[1], c[1])];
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
      const b = run().box;
      if (!b || b === h.was || b[2] - b[0] < 0.04 || b[3] - b[1] < 0.04) run().box = h.was;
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

  const STEPS = [FIRST, ...VIEW_STEPS];
  const steps = () => {
    const done = progress(), now = V.tool === "angle" ? "character" : V.step;
    return STEPS.map((s, i) => app.stepButton({ name: s.name, about: s.about, thumb: picked(s.id)?.thumb, done: done[i], now: now === s.id, disabled: i > 0 && !itemsOf(s.id).length && !(done[0] && ready(s)) }, i, () => show(s.id)));
  };
  /** The run of the open task, without starting one. */
  const sofar = () => S().projects[app.project]?.views;
  /** Whether anything was drawn or picked yet. */
  const begun = () => { const r = sofar(); return !!r && (Object.keys(r.sets).length > 0 || Object.keys(r.pick).length > 0); };
  const progress = () => (sofar() ? [begun() && !!picked("character"), ...VIEW_STEPS.map((s) => !!picked(s.id))] : STEPS.map(() => false));
  /** What comes before what's on screen: the tries of an open picture, or else the step before. */
  function behind() {
    const i = STEPS.findIndex((s) => s.id === V.step), before = V.step === "done" ? STEPS.at(-1) : STEPS[i - 1];
    if (V.open && itemsOf(V.step).length) return { name: "the tries", act: () => { drop(); app.go({ open: false, edit: null, batch: null }); } };
    return before ? { name: before.name, act: () => show(before.id) } : null;
  }

  const area = (id, label, value, oninput, placeholder = "", help = "") => el("div", { class: "stack" }, helped(el("label", { htmlFor: id }, label), help),
    el("textarea", { id, value, placeholder, oninput: (e) => { oninput(e.target.value); app.save(); } }));
  const plural = (step, n) => (n === 1 ? step.one : step.many || step.one + "s");

  function wordsBox(step) {
    const r = run(), now = wordsOf(step);
    return [
      step.id === "body" || step.id === "bodies" ? [
        choices("kind", "Body", Object.entries(BODIES).map(([k, b]) => [k, b.label]), r.kind, (v) => { r.kind = v; app.save(); app.drawSide(); }, "Blank mannequin is the easiest to shape and dress in 3D. Every choice draws an adult."),
        r.kind === "own" ? area("own", "What should the body look like?", r.own || "", (v) => { r.own = v; }) : null] : area("who", "What does the character look like?", r.who, (v) => { r.who = v; }, WHO,
          "One or two sentences about how they look, not a name or a life story. Say what is easy to get wrong, such as the hair, the clothes or bare feet. You can leave it empty: the picture says the rest."),
      bare(step) ? null : [helped(el("h3", {}, "Is anything only on one side?"), "Such as one metal hand, or a tattoo on one arm. The AI easily puts those on the wrong side once it draws the back and the sides, so say here where they belong. Leave both empty if the two sides are the same."),
        ...[["left", "On the left"], ["right", "On the right"]].map(([k, label], i) => area(k, label, r[k] || "", (v) => { r[k] = v; }, i ? "Such as: a tattoo on the upper arm" : "Such as: a metal hand",
          `The character's own ${k}, which is on your ${i ? "left" : "right"} when they face you.`))],
      more("words", ["The words it uses", "The pose, the plain background and “adult” are always added."], el("textarea", { value: now, "aria-label": "The words it uses", oninput: (e) => { r.words[step.id] = e.target.value; app.save(); } }),
        now !== step.words ? button("Put the original words back", () => { delete r.words[step.id]; app.save(); app.drawSide(); }) : null),
    ];
  }

  function sideCharacter() {
    const r = run(), step = VIEW_STEPS[0], from = picked("character");
    const have = button("I already have body views", app.bringViews, { title: "For when you have pictures of the plain body, without the outfit. It opens the Body stage, where you choose them." });
    if (!from) return [el("h3", {}, "Choose a picture of your character"), button("Choose a picture", another, { class: "main" }), have];
    return [
      helped(el("h3", {}, "Draw a box around the character"), "Drag on the picture. Everything outside the box is left out, so the AI draws only this character. Leave out most of a weapon and any lettering too, or they get drawn again."),
      el("div", { class: "row" }, button("Choose another picture", another), r.box ? button("Use all of it", () => { r.box = null; app.save(); app.render(); }) : null),
      wordsBox(step),
      app.starter("views", (n) => `Make ${n} ${plural(step, n)}`),
      Object.keys(r.sets).length ? button("Start over", startOver, { title: "Empties the steps for another character. The pictures stay in the task." }) : null,
      el("div", { class: "stack end" }, have, button("Another angle, as one loose picture", app.openAngle, { title: "One picture of the same character from another side. The matching views don't need it." })),
    ];
  }
  function sideTries(step) {
    const items = itemsOf(step.id), left = items.filter((i) => !i.name && !i.over && !i.error).length, some = items.some((i) => app.byName(i.name));
    return [
      left ? [el("p", {}, `Drawing ${count(left, step.one, step.many)}. You can leave; it carries on.`), button("Cancel", () => (run().sets[step.id] || []).forEach((b) => { const s = app.theSet(b); if (s?.invoke && s.items.some((i) => !i.name && !i.over && !i.error)) app.cancel(s); }))]
        : some ? helped(el("h3", {}, "Click the one you like best"), "It doesn't have to be perfect. You can fix small things next.") : null,
      wordsBox(step),
      app.starter("views", (n) => `Make ${n} ${items.length ? "more" : plural(step, n)}`),
    ];
  }

  const ICON = {
    change: "M4 20c3 0 5-1 5-4M9 16 19 5c1-1 2 0 1 1L11 17M9 16l2 1",
    move: "M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
    from: "M5 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM17 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-1M6 10h5M9 8l2 2-2 2",
    redraw: "M20 12a8 8 0 1 1-2.5-5.8M20 3v4h-4",
  };
  function fixer(id, label) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); path.setAttribute("d", ICON[id]); svg.append(path);
    return button([svg, el("span", {}, label)], () => edit(id), { "aria-pressed": String(V.edit === id) });
  }
  function panel(step, p) {
    const painted = app.marks().some((m) => !m.e), pair = (...x) => el("div", { class: "pair" }, x);
    const said = app.message() ? el("p", { class: "note bad", role: "alert" }, app.message()) : null;
    if (V.edit === "change") return [el("h3", {}, "Paint over the part"), area("want", "What should be there?", S().ask.fix || "", (v) => { S().ask.fix = v; }), said,
      pair(button("Change it", () => change(), { id: "go", disabled: !painted || app.sending() }), button("Remove it", () => change({ prompt: ERASE_REQUEST }), { disabled: !painted || app.sending() })), app.triesChoice()];
    if (V.edit === "move") return floating ? [helped(el("h3", {}, "Drag it where you want it"), "The top dot turns it. The corners resize it. If it left a gap in the figure, that gets filled in."), pair(button("Put it here", putDown, { class: "main" }), button("Cancel", () => { drop(); app.render(); }))]
      : [el("h3", {}, "Draw a loop around the part")];
    if (V.edit === "from") {
      const others = itemsOf(step.id).map((i) => app.byName(i.name)).filter((q) => q && q.name !== p.name && q.width === p.width && q.height === p.height);
      return [el("h3", {}, !others.length ? "There is no other try yet" : donor ? "Paint over the part to bring it in" : "Which one has the better part?"),
        el("div", { class: "pictures" }, others.map((q, i) => button(el("img", { src: q.thumb, alt: "" }), () => { donor = q.name; app.setMarks(p.name, []); app.setMode("paint"); app.render(); }, { "aria-pressed": String(donor === q.name), "aria-label": `Try ${i + 1}` }))),
        donor ? pair(button("Keep it", takePart, { disabled: !painted }), button("Start over", () => { app.setMarks(p.name, []); app.render(); }, { disabled: !painted })) : null];
    }
    if (V.edit === "redraw") {
      const all = viewsOf(p, step);
      return [el("h3", {}, "Which view?"), el("div", { class: "pair" }, all.map((v, i) => button(v, () => { chosen[V.step] = i; app.render(); }, { "aria-pressed": String(nth() === i) }))),
        area("redraw", "What should be different?", S().ask.redraw || "", (v) => { S().ask.redraw = v; }, "Leave it empty for a fresh try"), said, button(`Redraw: ${all[nth()]?.toLowerCase()}`, redraw, { disabled: app.sending() }), app.triesChoice()];
    }
    return null;
  }
  function sideOpen(step, p) {
    const many = step.views.length > 1, open = panel(step, p), gap = many ? measure(p)?.gap : null, r = run();
    const swap = () => { const n = root(p.name), was = r.swapped, now = was.includes(n) ? was.filter((x) => x !== n) : [...was, n], put = (v) => async () => { run().swapped = v; app.save(); }; app.perform(put(now), put(was)); };
    return [
      el("h3", {}, "Fix anything small"),
      el("div", { class: "fixes" }, fixer("change", "Change or remove"), fixer("move", "Move"), fixer("from", "Take from another try"), many ? fixer("redraw", "Redraw one view") : null),
      busy ? el("p", { role: "status" }, busy) : open ? el("div", { class: "panel" }, open) : null,
      many ? helped(button("Swap the two sides", swap), "For when the picture named “Left side” really shows the character's right side.") : null,
      gap === null || gap === undefined ? null : el("p", { class: "why" }, gap < 0.1 ? "All figures are the same height." : `The heights differ by ${gap}%.`),
      el("div", { class: "stack end" }, button(`Use this ${step.one}`, use, { class: "main", disabled: !!floating || !!busy || app.sending() }), button("Download", () => app.download([p]))),
    ];
  }
  const finals = () => VIEW_STEPS.map((s) => picked(s.id)).filter(Boolean);
  function sideDone() {
    return [el("h2", {}, "Your views are ready"), el("p", {}, "They are kept in this task."),
      button("Shape the 3D body", () => app.openBody(), { class: "main" }),
      button("Download", () => app.download(finals()))];
  }

  return {
    enter, choose, show, arrived, running, record, has, adopt, settings, steps, paints, through, frame, down, extras, zoomButton, chosenStep: () => stepOf(),
    pictures: () => { const v = S().projects[app.project]?.views; return v ? [v.from, ...Object.values(v.pick)].filter(Boolean) : []; },
    tries: () => (V.step && V.step !== "character" && V.step !== "done" && !V.open ? { id: null, recipe: "views", items: itemsOf(V.step) } : null),
    begun, progress, behind, left: () => { const done = progress(); return STEPS.filter((_, i) => !done[i]).map((s) => s.name); },
    stepName: () => (V.step === "done" ? "the finished views" : STEPS.find((s) => s.id === V.step)?.name || FIRST.name),
    /** The approved plain body, for the 3D body: { name, views: what it shows from left to right }. */
    sheet: () => { const s = ["bodies", "body"].map((id) => stepOf(id)).find((v) => picked(v.id)), p = s && picked(s.id); return p ? { name: p.name, views: viewsOf(p, s).map((v) => SIDE[v]) } : null; },
    /** Every other approved picture, one entry for each view in it: { label, name, i, n, view }. */
    approved: () => [...(picked("character") ? [{ label: "Your picture", name: run().from, i: 0, n: 1, view: null }] : []),
      ...["front", "back", "sides"].flatMap((id) => { const p = picked(id), all = p ? viewsOf(p, stepOf(id)) : []; return all.map((v, i) => ({ label: v, name: p.name, i, n: all.length, view: SIDE[v] })); })],
    cursor: () => (V.step === "character" || V.edit === "move" ? "pick" : "hand"),
    done: () => (V.step === "done" ? el("div", { class: "finals" }, VIEW_STEPS.filter((s) => picked(s.id)).map((s) => el("figure", { style: `flex:${s.w / s.h}` }, el("img", { src: picked(s.id).url, alt: s.name }), el("figcaption", {}, s.name)))) : null),
    side: () => {
      const step = stepOf(), p = app.current();
      if (V.step === "done") return sideDone();
      if (V.step === "character" || !step) return sideCharacter();
      if (V.batch) return null;                 // tries of a change: studio.js shows those
      return V.open && p ? sideOpen(step, p) : sideTries(step);
    },
  };
}
