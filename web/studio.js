// Golem Studio's page. It talks straight to InvokeAI's own API on the same address; there is no
// server code of ours behind it. The pictures are InvokeAI's, on the board "Golem Studio", and deleted
// ones wait on "Golem Studio bin". What else has to last (the current picture, named parts, the
// words typed) is in S, which is kept on that machine too, so it's the same from every computer.
import {
  RECIPES, SETS, SHAPES, STYLES, ANGLES, NEW_REQUEST, MOVE_REQUEST, MAX_REFS, MAX_TRIES, MAX_SEED, BIG,
  batchFor, seedsFrom, bigSize, cutFor, newEngine, OLD_REQUEST,
} from "./recipes.js";
import { $, api, el, fill, gb, words, upload, recall, remember } from "./base.js";
import * as models from "./models.js";
import * as eye from "./view.js";
import { VARIETY, THIS_ONE, varies } from "./variety.js";
import { mark } from "./logo.js";

const BOARD = "Golem Studio", BIN = "Golem Studio bin", OLD_BOARDS = ["New concept", "Show her back", "Make her walk"];
const PAGE = 120, FAST = 1200, SLOW = 6000;     // pictures at a time; ms between looks while busy, and otherwise
const LOOKS = {
  lagoon: ["Lagoon", "Navy with teal", ["#0f1722", "#182434", "#1b4250", "#45c4c6"]],
  dusk: ["Dusk", "Plum with sky blue", ["#1a1529", "#271f3b", "#33386a", "#7fb2ff"]],
  reef: ["Reef", "Deep sea green with lilac", ["#0d1f26", "#143039", "#35356b", "#a99bff"]],
};
const TOOLS = {
  new: ["New picture", "A fresh one in the style you choose."],
  change: ["Change a part", "Paint over an area and say what should be different. The rest stays as it is."],
  angle: ["Another angle", "The same character from behind, the side or the front."],
  move: ["Make it move", "A five-second clip that starts from this picture."],
};

// --- what lasts (S) and where you are (V) ------------------------------------------------------------

const fresh = () => ({
  look: "lagoon", current: null, parts: {}, batches: [],
  style: "semi-realistic", words: {},
  ask: { change: "", new: NEW_REQUEST, move: MOVE_REQUEST, angle: {} },
  opt: {
    amount: 100, helper: true, face: false, best: false, big: true, engine: "moss", shape: "portrait", take: "design", strength: 1,
    angle: "behind", angleShape: "same", angleHelper: false, clip: "480", tries: 4, vary: { new: 2, face: 1, part: 0 }, keepSeed: false, seed: Math.floor(Math.random() * MAX_SEED),
  },
});
let S = fresh();
const V = { tool: "change", part: null, batch: null, one: null };
let trail = [], view = null, brush = 16, mode = "paint", cut = 50, compare = false, full = false, showAll = false;
let marks = [];                 // what's painted on the current picture
let extra = { like: null, by: null, more: [], caption: "", captionOf: null };   // pictures added to a request, and the helper's words once edited, with the batch they were edited beside
let pics = [], total = 0, bin = [], loaded = false, limit = PAGE;
let selected = [], lastPicked = null, past = [], future = [];
let jobs = new Map(), previews = new Map(), litter = new Set(), sending = false, message = "";
const about = new Map();        // picture → what was saved with it

const save = () => remember(S, fail);
const byName = (name) => pics.find((p) => p.name === name) || null;
const current = () => byName(S.current);
const batchNow = () => S.batches.find((b) => b.id === V.batch) || null;
const shown = () => (V.one ? byName(V.one) : current());
const rootOf = (name) => about.get(name)?.studio?.root || name;
const parts = () => (S.current && S.parts[rootOf(S.current)]) || [];
const partNow = () => parts().find((p) => p.name === V.part) || null;
const ratioOf = (p) => p.height / p.width;
const small = (p) => Math.max(p.width, p.height) < BIG;
const isImage = (p) => p && !p.video;

/** InvokeAI's record of a picture or clip, as the page uses it. */
function known(dto) {
  const name = dto.image_name || dto.video_name, video = !!dto.video_name, kind = video ? "videos" : "images";
  return {
    name, video, width: dto.width, height: dto.height, at: dto.created_at, used: dto.starred, mine: dto.image_category === "user",
    url: `/api/v1/${kind}/i/${encodeURIComponent(name)}/full`, thumb: `/api/v1/${kind}/i/${encodeURIComponent(name)}/thumbnail`,
  };
}

/** Everything saved with a picture: its request, seed and where it came from. Read once. */
async function learn(name) {
  if (!name || about.has(name)) return about.get(name);
  const p = byName(name);
  let meta = null;
  try { meta = await api("GET", `v1/${p?.video ? "videos" : "images"}/i/${encodeURIComponent(name)}/metadata`); } catch (e) { if (e.offline) throw e; }
  about.set(name, meta || {});
  return about.get(name);
}

// --- moving around, undo and redo ---------------------------------------------------------------------

function go(to, keepView = false) {
  trail.push({ ...V });
  if (trail.length > 60) trail.shift();
  Object.assign(V, to);
  if (V.tool !== "change") V.part = null;
  if (!V.one) compare = false;
  if (!keepView) view = null;
  message = "";
  arrive();
}

function back() {
  if (!trail.length) return;
  Object.assign(V, trail.pop());
  if (V.one && !byName(V.one)) V.one = null;
  if (V.batch && !batchNow()) V.batch = null;
  view = null;
  message = "";
  arrive();
}

/** Draw where we are now, and again once what was saved with its picture is known. */
function arrive() {
  render();
  const name = V.one || S.current;
  if (name && !about.has(name)) learn(name).then(render).catch(fail);
  if (S.current && !about.has(S.current)) learn(S.current).then(render).catch(fail);
}

/** Do something that can be undone. `act` and `undo` may take a while. */
async function perform(act, undo) {
  message = "";
  past.push({ act, undo });
  if (past.length > 80) past.shift();
  future = [];
  try { await act(); } catch (e) { past.pop(); fail(e); }
  render();
}
async function step(from, to, which) {
  const item = from.pop();
  if (!item) return;
  try { await item[which](); to.push(item); } catch (e) { from.push(item); fail(e); }
  hush();
  render();
}
const undo = () => step(past, future, "undo");
const redo = () => step(future, past, "act");

let hiding = 0;
function toast(text, withUndo = false, bad = false) {
  const e = $("toast");
  e.setAttribute("role", bad ? "alert" : "status");
  fill(e, el("span", {}, text), withUndo ? el("button", { type: "button", onclick: undo }, "Undo") : null,
    bad ? el("button", { type: "button", onclick: hush }, "OK") : null);
  e.hidden = false;
  clearTimeout(hiding);
  hiding = setTimeout(hush, bad ? 20000 : withUndo ? 8000 : 3500);
}
function hush() { $("toast").hidden = true; }
function fail(e) { toast(e.message, false, true); }

// --- pictures and boards ----------------------------------------------------------------------------

let boards = null;
/** Every board by name. Read once, and made once, however many ask at the same time. */
function allBoards() {
  boards ??= api("GET", "v1/boards/?all=true").catch((e) => { boards = null; throw e; });
  return boards;
}
const making = {};
function board(name) {
  making[name] ??= (async () => {
    const found = (await allBoards()).find((b) => b.board_name === name && !b.archived);
    return (found || await api("POST", "v1/boards/?board_name=" + encodeURIComponent(name))).board_id;
  })().catch((e) => { delete making[name]; throw e; });
  return making[name];
}

async function onBoard(id, count) {
  const q = `board_id=${encodeURIComponent(id)}&is_intermediate=false&limit=${count}&offset=0&order_dir=DESC&starred_first=false`;
  const [a, b] = await Promise.all([api("GET", "v1/images/?" + q), api("GET", "v1/videos/?" + q)]);
  const list = [...a.items, ...b.items].map(known).sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
  return { list, total: a.total + b.total };
}

async function loadPictures() {
  const [work, thrown] = await Promise.all([board(BOARD).then((id) => onBoard(id, limit)), board(BIN).then((id) => onBoard(id, 500))]);
  pics = work.list;
  total = work.total;
  bin = thrown.list;
  // The current picture can be older than the ones shown.
  if (S.current && !byName(S.current)) {
    try {
      const p = known(await api("GET", "v1/images/i/" + encodeURIComponent(S.current)));
      if (bin.some((b) => b.name === p.name)) S.current = null; else pics.push(p);
    } catch (e) { if (e.status !== 404) throw e; S.current = null; }
  }
  if (!S.current) S.current = (pics.find((p) => isImage(p) && (p.used || p.mine)) || null)?.name || null;
  selected = selected.filter(byName);
  loaded = true;
}

async function moveTo(name, list) {
  const id = await board(name), images = list.filter(isImage).map((p) => p.name), videos = list.filter((p) => p.video).map((p) => p.name);
  if (images.length) await api("POST", "v1/board_images/batch", { board_id: id, image_names: images });
  for (const v of videos) await api("POST", "v1/videos/board", { board_id: id, video_name: v });
}

async function star(names, on) {
  if (names.length) await api("POST", `v1/images/${on ? "star" : "unstar"}`, { image_names: names });
}

function remove(names) {
  const list = names.map(byName).filter(Boolean), before = S.current;
  if (!list.length) return;
  selected = [];
  perform(async () => {
    await moveTo(BIN, list);
    if (names.includes(S.current)) S.current = null;
    if (names.includes(V.one)) V.one = null;
    await loadPictures();
    save();
    toast(list.length === 1 ? "Moved to the bin" : `${list.length} moved to the bin`, true);
    arrive();
  }, async () => {
    await moveTo(BOARD, list);
    S.current = before;
    await loadPictures();
    save();
  });
}

function use(name, keepPainting = false) {
  const before = S.current, painted = marks, p = byName(name), wasUsed = p.used;
  perform(async () => {
    await star([name], true);
    p.used = true;
    S.current = name;
    if (!keepPainting) marks = [];
    save();
  }, async () => {
    if (!wasUsed) await star([name], false);
    p.used = wasUsed;
    S.current = before;
    marks = painted;
    save();
  }).then(() => {
    go({ one: null, batch: null, tool: "change", ...(keepPainting ? {} : { part: null }) });
    toast("Now your current picture", true);
  });
}

async function download(list) {
  if (list.length > 1) toast(`Downloading ${list.length}. Your browser may ask to allow it.`);
  try {
    for (const p of list) {
      // Fetched first, because the engine's own answer would name the file by its long id.
      const r = await fetch(p.url);
      if (!r.ok) throw new Error("That one couldn't be downloaded.");
      const href = URL.createObjectURL(await r.blob());
      const a = el("a", { href, download: `golem-studio-${p.at.slice(0, 10)}-${p.name.slice(0, 8)}.${p.name.split(".").pop()}` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
    }
  } catch (e) { fail(e); }
}

async function addFiles(files) {
  const list = [...files];
  if (!list.length) return;
  toast(list.length === 1 ? "Adding the picture…" : `Adding ${list.length} pictures…`);
  let last = null;
  try {
    for (const f of list) last = known(await upload(f, await board(BOARD)));
    await loadPictures();
  } catch (e) { fail(e); }
  if (!last) return;
  hush();
  if (!current()) S.current = last.name;
  save();
  go({ one: last.name === S.current ? null : last.name, batch: null, tool: "change", part: null });
}

const filePicker = (label, take, many = false, kind = "file") => el("label", { class: kind }, label,
  el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: many, "aria-label": label, onchange: (e) => { const f = [...e.target.files]; e.target.value = ""; take(f); } }));

// --- starting something -----------------------------------------------------------------------------

/** The helper's words as edited beside batch `id`. They count only there, so no other request picks them up. */
const editedCaption = (id) => (id && extra.captionOf === id ? extra.caption : "");

/** The settings for the tool that's open, as its recipe wants them. The mask is added when it starts. */
function settings(tool = V.tool) {
  const { opt } = S, p = current(), caption = editedCaption(V.batch).trim();
  if (tool === "change") {
    const kind = opt.face ? "face" : "part";
    return { kind, vary: Math.min(opt.vary[kind], mostVariety(kind)), picture: p, prompt: S.ask.change, face: opt.face, best: opt.best, amount: opt.amount / 100, helper: opt.helper, caption: opt.face ? "" : caption, like: extra.like, bigger: !!p && opt.big && small(p) };
  }
  if (tool === "new") {
    return { kind: "new", vary: opt.vary.new, words: S.words[S.style] ?? STYLES[S.style].words, prompt: S.ask.new, engine: opt.engine, shape: opt.shape, helper: opt.helper, caption, picture: extra.by, take: opt.take, strength: opt.strength };
  }
  if (tool === "angle") {
    return { prompt: S.ask.angle[opt.angle] ?? ANGLES[opt.angle].request, shape: opt.angleShape, helper: opt.angleHelper, caption, pictures: [p, ...extra.more].filter(Boolean) };
  }
  if (tool === "move") return { prompt: S.ask.move, size: opt.clip, picture: p };
  return { picture: shown(), prompt: "" };       // big
}

const needs = (tool) => RECIPES[tool].needs(settings(tool));

async function start(tool, over = {}) {
  if (sending) return;
  const s = { ...settings(tool), ...over }, r = RECIPES[tool], from = s.picture || s.pictures?.[0] || null;
  message = "";
  let area = null;
  if (tool === "change") {
    area = eye.covered(marks, ratioOf(from));
    if (!area) message = "Paint over what you want to change first.";
    else if (!s.prompt.trim()) message = "Say what should change first.";
  } else if ("prompt" in s && tool !== "big" && !s.prompt.trim()) message = "Say what you want first.";
  if (message) { drawSide(); $("want")?.focus(); return; }
  if (models.missing(r.needs(s)).length) { models.open(); return; }
  sending = true;
  drawSide();
  try {
    let mask = null;
    if (area) {
      s.size = s.bigger ? bigSize(from.width, from.height) : { w: from.width, h: from.height };
      s.box = cutFor(area.map((v) => v * s.size.w), s.size.w, s.size.h);
      mask = (await upload(await eye.maskFile(marks, s.box, s.size.w), "", "mask")).image_name;
      s.mask = mask;
    }
    if (!S.opt.keepSeed) S.opt.seed = Math.floor(Math.random() * MAX_SEED);
    // Not crypto.randomUUID: browsers only offer that on secure addresses, and this one is plain http.
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const source = tool === "new" ? null : from.name, keepsShape = tool === "change" || tool === "big";
    const near = area && eye.around(area);
    const seeds = seedsFrom(S.opt.seed, r.count > 1 ? howMany() : 1);
    if (source) await learn(source);
    const installed = Object.fromEntries(r.needs(s).map((k) => [k, models.have(k)]));
    const queued = await api("POST", "v1/queue/default/enqueue_batch", batchFor(tool, s, installed, await board(BOARD), seeds, {
      batch: id, source, ...(keepsShape ? { root: rootOf(source) } : {}), ...(near ? { near } : {}), ask: s.prompt,
      ...(tool === "new" ? { style: S.style, words: s.words, shape: s.shape, engine: s.engine, vary: s.vary } : {}),
    }));
    S.batches.unshift({ id, recipe: tool, source, near, mask, invoke: queued.batch.batch_id, items: queued.item_ids.sort((a, b) => a - b).map((n) => ({ id: n })) });
    S.batches.length = Math.min(S.batches.length, 40);
    if (s.caption) extra.captionOf = id;     // the new tries were made with the edited words, so they stay in use there
    save();
    sending = false;
    go({ batch: id, one: null }, V.batch !== null);
  } catch (e) {
    sending = false;
    if (tool === "big") fail(e);       // it can be started beside any picture, where nothing else would say why
    else message = e.message;
    drawSide();
  }
  look();
}

// --- keeping up with the queue ------------------------------------------------------------------------

const waiting = () => S.batches.flatMap((b) => b.items.filter((i) => !i.name && !i.over && !i.error).map((i) => ({ ...i, batch: b })));

function whyItFailed(item) {
  const text = `${item.error_type || ""} ${item.error_message || ""}`;
  if (/out ?of ?memory/i.test(text)) return "The graphics card ran out of memory. Close other programs that use it, then try again.";
  return item.error_message || item.error_type || "The engine gave no reason. The log in the Golem Studio app may say more.";
}

/** Read what became of things in the queue. True if something finished. */
async function lookAtQueue() {
  const open = waiting();
  if (!open.length) { previews.clear(); return false; }
  const [now, drawing] = await Promise.all([
    api("POST", "v1/queue/default/item_summaries_by_ids", { item_ids: open.map((i) => i.id) }), api("GET", "v1/queue/default/previews")]);
  jobs = new Map(now.map((i) => [i.item_id, i.status]));
  previews = new Map(drawing.map((p) => [p.item_id, p]));
  let news = false;
  for (const { id, batch } of open) {
    const item = batch.items.find((i) => i.id === id), status = jobs.get(id);
    if (status === "pending" || status === "in_progress") continue;
    news = true;
    if (status !== "completed" && status !== "failed") { item.over = true; continue; }
    const done = await api("GET", `v1/queue/default/i/${id}`);
    const from = done.session.prepared_source_mapping || {}, nodes = done.session.graph.nodes;
    for (const [node, out] of Object.entries(done.session.results || {})) {
      const name = out.image?.image_name || out.video?.video_name;
      if (!name) continue;
      if (nodes[from[node]]?.is_intermediate === false) item.name = name; else if (out.image) litter.add(name);
    }
    if (batch.mask) litter.add(batch.mask);
    if (status === "failed") item.error = whyItFailed(done);
    else if (!item.name) item.over = true;
  }
  return news;
}

/** The working pictures behind the results (cut-outs, masks, enlargements) take up a lot of space: delete ours once nothing needs them. */
async function tidy() {
  if (!litter.size || waiting().length) return;
  const { queue } = await api("GET", "v1/queue/default/status");
  if (queue.pending || queue.in_progress) return;
  const names = [...litter].filter((n) => !byName(n));
  litter.clear();
  if (names.length) await api("POST", "v1/images/delete", { image_names: names });
}

let timer = 0, looking = false, lookAgain = false, drawn = "";
async function look() {
  if (looking) { lookAgain = true; return; }
  looking = true;
  clearTimeout(timer);
  try {
    const theirs = await recall();
    if (theirs) {
      const base = fresh();
      S = { ...base, ...theirs, ask: { ...base.ask, ...theirs.ask }, opt: { ...base.opt, ...theirs.opt } };
      S.opt.vary = { ...base.opt.vary, ...S.opt.vary };
      if (S.ask.new === OLD_REQUEST) S.ask.new = NEW_REQUEST;
      if (!STYLES[S.style]) S.style = base.style;
      if (!LOOKS[S.look]) S.look = base.look;
      if (!ANGLES[S.opt.angle]) S.opt.angle = base.opt.angle;
    }
    const news = await lookAtQueue();
    if (!models.known() || models.anyComing() || models.isOpen()) await models.refresh();
    if (!loaded || news || theirs) {
      await loadPictures();
      if (news) { save(); opened(); }
      await learn(S.current);
      arrive();
    }
    await tidy();
    const left = waiting().length;
    $("status").textContent = [left ? `${left} being drawn` : "", models.anyComing() ? "downloading models" : ""].filter(Boolean).join(" · ");
    // Redraw the tries only when something about them changed, so nothing loses its focus.
    const state = JSON.stringify([[...jobs], [...previews.values()].map((p) => [p.item_id, p.revision, p.percentage, p.message])]);
    if (state !== drawn) { drawn = state; if (V.batch && !V.one) drawStage(); drawBar(); }
  } catch (e) {
    $("status").textContent = e.message;
  }
  looking = false;
  if (lookAgain) { lookAgain = false; look(); return; }
  timer = setTimeout(look, waiting().length || models.anyComing() ? FAST : SLOW);
}

/** A batch of one opens by itself when it's done; nothing is there to choose from. */
function opened() {
  const b = batchNow();
  if (b && !V.one && b.items.length === 1 && b.items[0].name) { V.one = b.items[0].name; compare = b.recipe === "big"; }
}

async function cancel(b) {
  try { await api("PUT", "v1/queue/default/cancel_by_batch_ids", { batch_ids: [b.invoke] }); } catch (e) { fail(e); }
  look();
}

// --- the screen ---------------------------------------------------------------------------------------

const button = (label, onclick, props = {}) => el("button", { type: "button", onclick, ...props }, label);
const why = (text) => el("p", { class: "why" }, text);

function render() {
  document.documentElement.dataset.look = S.look;
  if ($("mark").dataset.look !== S.look) { $("mark").dataset.look = S.look; $("mark").replaceChildren(mark(S.look)); }
  $("back").disabled = !trail.length;
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  if (!loaded) { fill($("stage"), el("div", { class: "empty" }, el("p", {}, "Starting…"))); return; }
  drawMap(); drawHead(); drawStage(); drawSide(); drawBar(); drawStrip();
}

/** The left column: the current picture as a map of its named parts. */
function drawMap() {
  const p = current();
  if (!p) { fill($("map"), why("The picture you're working on will be here, with the parts you name.")); return; }
  const canvas = el("canvas", { id: "overview", "aria-label": "The whole picture" });
  const frame = el("div", { class: "overview" }, canvas);
  frame.style.aspectRatio = `${p.width} / ${p.height}`;
  const say = el("p", { class: "why" }, parts().length ? "Click a part to go to it." : "Paint an area and name it, and it becomes a part you can click.");
  canvas.addEventListener("click", (e) => { const part = eye.partAt(parts(), eye.place(canvas, e), ratioOf(p)); goPart(part?.name ?? null); });
  canvas.addEventListener("pointermove", (e) => {
    const part = eye.partAt(parts(), eye.place(canvas, e), ratioOf(p));
    if (canvas.over !== part) { canvas.over = part; say.textContent = part ? part.name : "Click a part to go to it."; drawOverview(); }
  });
  canvas.addEventListener("pointerleave", () => { if (canvas.over) { canvas.over = null; drawOverview(); } });
  fill($("map"), frame, V.one ? null : el("div", { class: "row keep" }, keepIt(p)), say,
    el("div", { class: "chips" }, button("All of it", () => goPart(null), { "aria-pressed": String(!V.part) }),
      parts().map((x) => button(x.name, () => goPart(x.name), { "aria-pressed": String(x.name === V.part) }))),
    V.part && partNow() ? el("div", { class: "row" }, button("Rename", () => renamePart(V.part)), button("Forget this part", () => forgetPart(V.part))) : null);
  drawOverview();
}

function drawOverview() {
  const canvas = $("overview"), p = current();
  if (!canvas || !p) return;
  const part = canvas.over || partNow();
  eye.draw(canvas, null, { ratio: ratioOf(p), img: eye.picture(p.thumb, frames), marks: part?.strokes });
  const seen = lens();
  if (!seen?.at || shown() !== p && rootOf(V.one) !== rootOf(p.name)) return;
  const v = canvas.at, s = seen.at, g = canvas.getContext("2d"), w = seen.clientWidth / s.k, h = seen.clientHeight / s.k;
  if (w >= 1 && h >= ratioOf(p)) return;
  g.strokeStyle = "#fff";
  g.lineWidth = 2 / v.k;
  g.strokeRect(s.x, s.y, w, h);
}

const goPart = (name) => {
  const part = parts().find((p) => p.name === name);
  if (part) { S.opt.face = /\b(face|head)\b/i.test(name); save(); }
  if (name !== V.part) marks = [];
  go({ part: part ? name : null, tool: "change", one: null, batch: null });
};

function setParts(list) {
  const root = rootOf(S.current), before = S.parts[root] || [];
  perform(async () => { S.parts[root] = list; if (!partNow()) V.part = null; save(); }, async () => { S.parts[root] = before; if (!partNow()) V.part = null; save(); });
}
function namePart(name) {
  name = name.trim();
  if (!name || !eye.covered(marks, ratioOf(current()))) return;
  const strokes = marks;
  V.part = name;
  setParts([...parts().filter((p) => p.name !== name), { name, strokes }]);
  toast(`“${name}” is now a part you can click`, true);
}
const forgetPart = (name) => { setParts(parts().filter((p) => p.name !== name)); toast(`Forgot “${name}”. The picture hasn't changed.`, true); };
function renamePart(name) {
  const input = el("input", { type: "text", value: name, "aria-label": "Name", maxLength: 40 });
  dialog("Rename this part", el("form", { class: "row", onsubmit: (e) => {
    e.preventDefault();
    const to = input.value.trim();
    $("dialog").close();
    if (!to || to === name || parts().some((p) => p.name === to)) return;
    V.part = to;
    setParts(parts().map((p) => (p.name === name ? { ...p, name: to } : p)));
  } }, el("div", { class: "sp" }, input), el("button", { class: "main" }, "Rename")));
  input.select();
}

function drawHead() {
  const b = batchNow(), p = shown(), one = V.one;
  const title = one ? (p?.video ? "Clip" : "One picture") : b ? RECIPES[b.recipe].title : V.tool !== "change" ? TOOLS[V.tool][0] : V.part || (p ? "All of it" : "Start here");
  fill($("head"), el("h2", {}, title), el("span", { class: "sp" }),
    one || b ? button("✕ Leave these", () => go({ one: null, batch: null })) : V.tool !== "change" || V.part ? button("✕ Back to all of it", () => { marks = []; go({ tool: "change", part: null }); }) : null);
  $("tools").hidden = !pics.length;
  fill($("tools"), Object.entries(TOOLS).map(([id, [name, text]]) => button([el("span", {}, name), el("small", {}, text)], () => go({ tool: id, one: null, batch: null }),
    { "aria-pressed": String(id === V.tool && !one && !b), disabled: id !== "new" && !current() })));
}

const lens = () => $("cv") || document.querySelector(".tries canvas");

/** What the stage looks at: the zoom if there is one, else the area that matters here. */
function spot() {
  if (view) return view;
  if (V.one) return about.get(V.one)?.studio?.near || batchNow()?.near || null;
  if (V.batch) return batchNow()?.near || null;
  const part = V.tool === "change" && partNow();
  return part ? eye.around(part.box ??= eye.covered(part.strokes, ratioOf(current())), 0.2) : null;
}

const painting = () => V.tool === "change" && !V.one && !V.batch && !!current();
const sourceOf = (name) => byName(about.get(name)?.studio?.source) || null;
const canCompare = () => isImage(shown()) && V.one && about.get(V.one)?.studio?.root && sourceOf(V.one);

function drawStage() {
  const stage = $("stage"), p = shown(), b = batchNow();
  stage.className = painting() ? mode : "hand";
  if (V.one && p?.video) {
    if (stage.dataset.clip !== p.name) {
      stage.dataset.clip = p.name;
      fill(stage, el("video", { src: p.url, controls: true, loop: true, autoplay: true, muted: true }));
    }
    fill($("under"));
    return;
  }
  delete stage.dataset.clip;
  const zoomer = () => el("div", { class: "zoom" },
    button("−", () => zoom(1 / 1.4), { "aria-label": "Zoom out" }), el("output", { id: "zoom" }), button("+", () => zoom(1.4), { "aria-label": "Zoom in" }),
    button("100%", real, { title: "One pixel of the picture for one on your screen" }),
    (V.one || b) && (batchNow()?.near || about.get(V.one)?.studio?.near) ? button("What changed", () => { view = null; frames(); }) : null,
    button(V.one || b ? "Whole picture" : "Fit", fit), button(full ? "✕ Leave full screen" : "Full screen", fullScreen, { "aria-pressed": String(full) }));

  if (b && !V.one) {
    fill(stage, el("div", { class: "tries", style: `grid-template-columns:repeat(${Math.ceil(Math.sqrt(b.items.length))},minmax(0,1fr))` }, b.items.map((i, n) => tryTile(b, i, n))), b.items.some((i) => byName(i.name)) ? zoomer() : null);
  } else if (V.tool === "new" && !V.one) {
    const style = STYLES[S.style];
    fill(stage, el("div", { class: "empty" }, example(S.style, "big"), el("p", {}, `${style.label}: ${style.note.toLowerCase()}`)));
  } else if (!p) {
    fill(stage, el("div", { class: "empty" }, el("h2", {}, "Start with a picture"), el("p", { class: "dim" }, "Add one from this computer, or drop it here. Or have one drawn."),
      el("div", { class: "row" }, filePicker("Add a picture", addFiles, true), button("Draw a new one", () => go({ tool: "new" }), { class: "main" }))));
  } else {
    const both = compare && canCompare();
    fill(stage, el("canvas", { id: "cv", "aria-label": "The picture" }),
      both ? [el("canvas", { id: "cvb", class: "after" }), slider(), el("div", { class: "ba" }, "Before on the left, after on the right")] : null,
      painting() ? el("div", { class: "ring", id: "ring" }) : null,
      painting() && !marks.some((s) => !s.e) ? el("div", { class: "say" }, "Paint over what you want to change") : null,
      zoomer(), el("div", { class: "size" }, `${p.width} × ${p.height}`));
  }
  drawUnder();
  document.body.classList.toggle("full", full && !!stage.querySelector(".zoom"));
  frames();
}

function example(id, kind = "") {
  // The examples ship with the page; a style without one yet just shows its name.
  return el("img", { src: `styles/${id}.jpg`, alt: "", class: kind, onerror: (e) => { e.target.hidden = true; } });
}

function tryTile(b, i, n) {
  const p = byName(i.name);
  if (p) return button(el("canvas", { "data-name": p.name }), () => { if (!moved) { go({ one: p.name }, true); } }, { "aria-label": `Open try ${n + 1}` });
  if (i.error) return el("div", {}, el("div", { class: "words sm", role: "alert" }, el("strong", {}, "This one failed"), el("span", {}, i.error)));
  if (i.name || i.over) return el("div", {}, el("div", { class: "words dim" }, i.name ? "In the bin" : "Cancelled"));
  const now = previews.get(i.id), working = jobs.get(i.id) === "in_progress";
  return el("div", {}, now?.image?.dataURL ? el("img", { src: now.image.dataURL, alt: "" }) : null,
    el("div", { class: "words sm" }, el("span", {}, working ? now?.message || "Loading the models" : "Waiting for its turn"),
      working ? el("progress", { max: 1, value: now?.percentage ?? undefined, "aria-label": "Progress" }) : null));
}

function slider() {
  const set = (v) => {
    cut = Math.max(2, Math.min(98, v));
    handle.style.left = cut + "%";
    handle.setAttribute("aria-valuenow", String(Math.round(cut)));
    if ($("cvb")) $("cvb").style.clipPath = `inset(0 0 0 ${cut}%)`;
  };
  const handle = el("div", { class: "cut", role: "slider", tabIndex: 0, "aria-label": "Before and after",
    onpointerdown: (e) => { e.preventDefault(); handle.setPointerCapture(e.pointerId); handle.held = true; },
    onpointermove: (e) => { if (handle.held) { const r = $("stage").getBoundingClientRect(); set((100 * (e.clientX - r.left)) / r.width); } },
    onpointerup: () => { handle.held = false; },
    onkeydown: (e) => { if (/^Arrow(Left|Right)$/.test(e.key)) { e.stopPropagation(); set(cut + (e.key === "ArrowRight" ? 4 : -4)); } } });
  requestAnimationFrame(() => set(cut));
  return handle;
}

function drawUnder() {
  const under = $("under"), p = shown();
  if (painting()) {
    const part = partNow(), set = (m) => () => { mode = m; $("stage").className = m; drawUnder(); };
    fill(under, [["paint", "Paint"], ["rub", "Rub out"], ["hand", "Move around"]].map(([m, name]) => button(name, set(m), { "aria-pressed": String(mode === m) })),
      el("label", { class: "row" }, "Size", el("input", { type: "range", min: 3, max: 90, value: brush, oninput: (e) => { brush = +e.target.value; } })),
      button("Clear", () => paint([]), { disabled: !marks.length }),
      part ? button("Fill the whole part", () => paint(part.strokes)) : null);
  } else if (V.one && isImage(p)) {
    const all = tries();
    fill(under, all.length > 1 ? [button("← Previous", () => flip(-1)), button("Next →", () => flip(1))] : null,
      canCompare() ? [button("Before and after", () => { compare = !compare; drawStage(); }, { "aria-pressed": String(compare) }), holder()] : null,
      full ? button("Download", () => download([p])) : null,
      full ? [all.length > 1 ? button("All of them", allTries) : null, button("Delete", () => remove([p.name])), button("Use this one", () => use(p.name), { class: "main" })] : null);
  } else fill(under);
}

function holder() {
  const hold = (on) => () => { $("stage").dataset.before = on ? "1" : ""; if ($("cvb")) $("cvb").hidden = on; frames(); };
  return button("Hold to see before", () => {}, { onpointerdown: hold(true), onpointerup: hold(false), onpointerleave: hold(false),
    onkeydown: (e) => { if (e.key === " ") hold(true)(); }, onkeyup: hold(false) });
}

/** Draw every canvas again: after a zoom, or when a picture has finished loading. */
let queuedFrame = 0;
function frames() {
  cancelAnimationFrame(queuedFrame);
  queuedFrame = requestAnimationFrame(() => {
    const p = shown(), at = spot(), cv = $("cv");
    const put = (canvas, pic, more = {}) => eye.draw(canvas, at, { ratio: ratioOf(pic), low: eye.picture(pic.thumb, frames), img: eye.picture(pic.url, frames), ...more });
    if (cv && p) {
      const before = V.one && sourceOf(V.one), held = $("stage").dataset.before === "1";
      put(cv, before && canCompare() && (compare || held) ? before : p, { marks: painting() ? marks : null });
      if ($("cvb")) put($("cvb"), p);
    }
    for (const c of document.querySelectorAll(".tries canvas")) {
      const q = byName(c.dataset.name);
      if (!q) continue;
      // Sixteen full pictures are a lot to load, so a small tile only gets one once it can show more than the small version has.
      const low = eye.picture(q.thumb, frames);
      eye.draw(c, at, { ratio: ratioOf(q), low });
      if (!low || eye.percent(c, low.naturalWidth) > 100) put(c, q);
    }
    const seen = lens(), q = cv ? p : byName(seen?.dataset.name);
    if (seen?.at && q && $("zoom")) $("zoom").textContent = eye.percent(seen, q.width) + "%";
    drawOverview();
  });
}

const looked = () => { const c = lens(); return [c, $("cv") ? shown() : byName(c?.dataset.name)]; };
function zoom(by, x, y, canvas) { const [c, p] = looked(); if (c?.at && p) { view = eye.zoomed(canvas || c, by, p.width, x, y); frames(); } }
function real() { const [c, p] = looked(); if (c?.at && p) zoom(eye.toReal(c, p.width)); }
function fit() { const [, p] = looked(); if (p) { view = [0, 0, 1, ratioOf(p)]; frames(); } }
function fullScreen() { full = !full; drawStage(); }

const tries = () => (batchNow() ? batchNow().items.map((i) => i.name) : pics.filter(isImage).map((p) => p.name)).filter(byName);
function flip(n) {
  const all = tries(), i = all.indexOf(V.one);
  if (all.length > 1) { V.one = all[(i + n + all.length) % all.length]; if (!V.batch) view = null; arrive(); }
}
function allTries() {
  const id = V.batch || about.get(V.one)?.studio?.batch;
  if (S.batches.some((b) => b.id === id)) go({ batch: id, one: null }, true);
}

// Painting: every stroke can be undone.
function paint(next) {
  const before = marks;
  perform(async () => { marks = next; }, async () => { marks = before; });
}

// --- the panel on the right -----------------------------------------------------------------------------

function choices(name, title, options, value, onpick) {
  return el("fieldset", {}, el("legend", {}, title), el("div", { class: "choices" }, options.map(([v, label]) => el("label", {},
    el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onpick(v) }), el("span", {}, label)))));
}
const set = (key, redraw = true) => (v) => { S.opt[key] = v; save(); if (redraw) drawSide(); };
const tick = (label, checked, onchange) => el("label", { class: "tick" }, el("input", { type: "checkbox", checked, onchange: (e) => onchange(e.target.checked) }), label);
const more = (id, title, ...inside) => el("details", { "data-id": id }, el("summary", {}, title), el("div", { class: "stack" }, inside));
function box(label, value, oninput, placeholder = "Say it in your own words") {
  return el("div", { class: "stack" }, el("label", { htmlFor: "want" }, label), el("textarea", { id: "want", value, placeholder, oninput: (e) => { oninput(e.target.value); save(); } }));
}
function seedChoice() {
  const { opt } = S;
  return more("seed", "Seed", choices("seed", "", [["new", "New each time"], ["keep", "Keep this one"]], opt.keepSeed ? "keep" : "new", (v) => set("keepSeed")(v === "keep")),
    el("input", { type: "number", min: 0, max: MAX_SEED, value: opt.seed, disabled: !opt.keepSeed, "aria-label": "Seed number",
      onchange: (e) => { const n = Math.round(+e.target.value); opt.seed = Number.isFinite(n) ? Math.min(MAX_SEED, Math.max(0, n)) : 0; e.target.value = opt.seed; save(); } }),
    why("The same seed with the same settings gives the same result again."));
}

/** How many results to make at a time, for the tools that make several. */
const howMany = () => Math.max(1, Math.min(MAX_TRIES, Math.round(+S.opt.tries) || 4));

/** About how long `n` results take, from the times measured on an RTX 4090. Loading a model comes on top. */
function aboutHowLong(tool, n) {
  const s = settings(tool), engine = tool === "new" ? newEngine(s) : tool === "change" && s.face ? (s.best ? "best" : "face") : "edit";
  const each = { moss: 50, flux: 7, krea: 10, face: 20, best: 150, edit: 16 }[engine];
  const varied = s.vary && !s.caption, helper = s.helper && !s.caption && (engine === "flux" || engine === "edit");
  const t = each * n + (helper ? 40 * (varied ? n : 1) : 0);      // it writes once, or once for every try that differs
  return t < 90 ? `about ${Math.ceil(t / 10) * 10} seconds` : `about ${words(Math.round(t / 60), "minute")}`;
}

function triesChoice(tool, label) {
  const say = (n) => `${n}, ${aboutHowLong(tool, n)}`, now = el("output", { id: "tries-now" }, say(howMany()));
  return el("div", {}, el("label", { class: "ends", htmlFor: "tries" }, el("span", {}, "How many"), now),
    el("input", { type: "range", id: "tries", min: 1, max: MAX_TRIES, step: 1, value: howMany(), oninput: (e) => {
      S.opt.tries = +e.target.value;
      save();
      now.textContent = say(howMany());
      if (!sending) $("go").textContent = label(howMany());
    } }));
}

/** How far the slider goes. A face copied from another picture has to stay that face, so its last step is out. */
const mostVariety = (kind) => VARIETY[kind].length - (kind === "face" && extra.like ? 1 : 0);

const varietySays = (kind, vary, caption) => (caption ? "Off: your own words" : varies(kind, vary));

/** Bring the slider's words and the time up to date without drawing the side again, which would drop the cursor. */
function tellVariety(tool) {
  const { kind, vary, caption } = settings(tool);
  if ($("tries-now")) $("tries-now").textContent = `${howMany()}, ${aboutHowLong(tool, howMany())}`;
  if (!kind || !$("variety")) return;
  $("variety").disabled = !!caption;
  $("variety-now").textContent = varietySays(kind, vary, caption);
}

/** How different the tries should be from each other, and in what. */
function varietyChoice(tool) {
  const { kind, vary, caption } = settings(tool);
  return el("div", {}, el("label", { class: "ends", htmlFor: "variety" }, el("span", {}, "Variety"), el("output", { id: "variety-now" }, varietySays(kind, vary, caption))),
    el("input", { type: "range", id: "variety", min: 0, max: mostVariety(kind), step: 1, value: vary, disabled: !!caption, oninput: (e) => {
      S.opt.vary[kind] = +e.target.value;
      save();
      tellVariety(tool);
    } }),
    why(kind === "new" ? "Each picture gets its own mix of these. If your request names a pose or a camera angle, it holds them all closer to that." : "Each try gets its own mix of these on top of your request."));
}

/** The button that starts a tool, with whatever stops it above it. */
function starter(tool, label) {
  const lacking = models.known() ? models.missing(needs(tool)) : [], coming = lacking.some(models.downloading);
  return [
    message ? el("p", { class: "note bad", role: "alert" }, message) : null,
    lacking.length ? el("div", { class: "note" }, el("p", {}, coming ? "Its models are downloading." : `This needs models that aren't here yet: about ${gb(models.sizeOf(lacking))}.`),
      button(coming ? "See the progress" : "Get the models", models.open)) : null,
    button(sending ? "Starting…" : label(howMany()), () => start(tool), { class: "main", id: "go", disabled: sending || !models.known() || lacking.length > 0 }),
    RECIPES[tool].count > 1 ? triesChoice(tool, label) : null,
    settings(tool).kind ? varietyChoice(tool) : null,
  ];
}

/** The helper, and its own words once it has written some, so they can be changed. */
function helperBox(on, key) {
  return [tick("Fill in the detail for me", on, (v) => { if (!v) extra.caption = ""; set(key)(v); }),
    why("A helper turns a short request into a full description. You can read and change what it wrote next to the tries.")];
}

function slot(p, label, remove) {
  return el("div", { class: "slot" }, el("img", { src: p.thumb, alt: "" }), el("div", { class: "stack" }, el("span", {}, label), button("Remove", remove)));
}

function sideChange() {
  const { opt, ask } = S, p = current(), area = eye.covered(marks, ratioOf(p));
  return [
    box("What should change?", ask.change, (v) => { ask.change = v; extra.caption = ""; }, opt.face ? "Bored, half-closed eyes, chin raised" : "Give her solid armoured briefs in the style of her existing armour"),
    choices("face", "What is it?", [["no", "Armour, clothes, anything else"], ["yes", "A face"]], opt.face ? "yes" : "no", (v) => set("face")(v === "yes")),
    opt.face ? choices("best", "", [["quick", "Quick, about 20 s each"], ["best", "Best quality, about 2½ min each"]], opt.best ? "best" : "quick", (v) => set("best")(v === "best")) : null,
    starter("change", (n) => `Make ${words(n, "try", "tries")}`),
    area ? el("form", { class: "row", onsubmit: (e) => { e.preventDefault(); namePart(e.target.elements.part.value); } },
      el("div", { class: "sp" }, el("input", { type: "text", name: "part", maxLength: 40, placeholder: "Name this area, such as Hips", "aria-label": "Name this area" })), el("button", {}, "Save")) : null,
    el("div", {}, el("label", { htmlFor: "amount" }, "How much to change"),
      el("input", { type: "range", id: "amount", min: 20, max: 100, step: 5, value: opt.amount, oninput: (e) => { opt.amount = +e.target.value; save(); } }),
      el("div", { class: "ends" }, el("span", {}, "Touch it up"), el("span", {}, "Redraw it"))),
    opt.face ? null : helperBox(opt.helper, "helper"),
    small(p) ? [tick("Bring the picture to 4K first", opt.big, set("big")), why(`This one is ${p.width} × ${p.height}. At 4K a small area has room for detail. Adds about 15 seconds.`)] : null,
    more("like", "Copy from another picture", extra.like ? slot(extra.like, "Call it “picture 2” in your request", () => { extra.like = null; drawSide(); })
      : button("Choose an area to copy from", async () => { const got = await pickPicture("Copy from which picture?", true); if (got) { extra.like = got; drawSide(); } }),
    why("Such as her face in the first picture, or a piece of her armour. It works best for faces.")),
    seedChoice(),
  ];
}

function sideNew() {
  const { opt, ask } = S, style = STYLES[S.style], by = extra.by;
  const kinds = [["moss", "Best quality, about 50 s each"], ["flux", "Quick draft, about 7 s each"]];
  if (S.style === "3d-animated" || opt.engine === "krea") kinds.push(["krea", "Krea look, about 10 s each"]);
  const now = S.words[S.style] ?? style.words, flux = by ? opt.take === "design" : opt.engine === "flux";
  return [
    el("div", { class: "styled" }, example(S.style), el("div", { class: "sp" }, el("span", {}, "Style: ", el("strong", {}, style.label))), button("Change", chooseStyle)),
    box("What do you want to see?", ask.new, (v) => { ask.new = v; extra.caption = ""; }),
    starter("new", (n) => `Make ${words(n, "picture")}`),
    by ? null : choices("engine", "", kinds, opt.engine, set("engine")),
    choices("shape", "Shape", Object.entries(SHAPES).map(([k, v]) => [k, v.label]), opt.shape, set("shape", false)),
    more("words", "Starting words of this style",
      el("textarea", { value: now, "aria-label": "Starting words", oninput: (e) => { S.words[S.style] = e.target.value; extra.caption = ""; save(); } }),
      why("These go in front of your request. Local models follow the exact words, so this is where a look is set."),
      now !== style.words ? button("Put the original words back", () => { delete S.words[S.style]; save(); drawSide(); }) : null),
    more("by", "Go by a picture", by ? [slot(by, "The picture to go by", () => { extra.by = null; drawSide(); }),
      choices("take", "What to take from it", [["design", "Its design and proportions"], ["style", "Its colours and finish"]], opt.take, set("take")),
      opt.take === "style" ? el("div", {}, el("label", { htmlFor: "strength" }, "How strongly"), el("input", { type: "range", id: "strength", min: 0.1, max: 2, step: 0.05, value: opt.strength, oninput: (e) => { opt.strength = +e.target.value; save(); } }),
        el("div", { class: "ends" }, el("span", {}, "A hint"), el("span", {}, "All the way"))) : null,
      why(opt.take === "style" ? "Drawn with Krea 2. Your request decides what's in the picture." : "Drawn with FLUX.3. Call it “picture 1” in your request.")]
      : button("Choose a picture", async () => { const got = await pickPicture("Go by which picture?"); if (got) { extra.by = got; drawSide(); } })),
    flux ? helperBox(opt.helper, "helper") : null,
    seedChoice(),
  ];
}

function sideAngle() {
  const { opt, ask } = S, example = ANGLES[opt.angle].request, now = ask.angle[opt.angle] ?? example;
  return [
    choices("angle", "Look at her from", Object.entries(ANGLES).map(([k, a]) => [k, a.label]), opt.angle, set("angle")),
    starter("angle", (n) => `Make ${words(n, "view")}`),
    box("The request", now, (v) => { ask.angle[opt.angle] = v; }),
    now !== example ? button("Put the example back", () => { delete ask.angle[opt.angle]; save(); drawSide(); }) : null,
    more("more", "More pictures of her", extra.more.map((p, i) => slot(p, `Picture ${i + 2}`, () => { extra.more = extra.more.filter((x) => x !== p); drawSide(); })),
      extra.more.length < MAX_REFS - 1 ? button("Add one", async () => { const got = await pickPicture("Add which picture?"); if (got) { extra.more.push(got); drawSide(); } }) : null,
      why("Your current picture is picture 1. Another side you like helps the new ones match.")),
    more("shape", "Shape and helper", choices("angleShape", "", [["same", "Same as the picture"], ...Object.entries(SHAPES).map(([k, v]) => [k, v.label])], opt.angleShape, set("angleShape", false)),
      tick("Let the helper fill in the detail", opt.angleHelper, set("angleHelper"))),
    seedChoice(),
  ];
}

function sideMove() {
  const { opt, ask } = S;
  return [
    box("What does she do?", ask.move, (v) => { ask.move = v; }),
    starter("move", () => "Make the clip"),
    why("The clip starts on exactly this picture. It takes about a minute and a half at 480p."),
    ask.move !== MOVE_REQUEST ? button("Put the example back", () => { ask.move = MOVE_REQUEST; save(); drawSide(); }) : null,
    choices("clip", "Size", [["480", "480p, faster"], ["720", "720p, sharper and slower"]], opt.clip, set("clip", false)),
    seedChoice(),
  ];
}

/** What to do with a finished picture: take it to 4K, or save it on this computer. */
const keepIt = (p) => [
  isImage(p) && small(p) ? button("Make it 4K", () => start("big", { picture: p }), { title: "Enlarges it with a model made for that. About 15 seconds." }) : null,
  button("Download", () => download([p]), { title: "Saves it on this computer, full size" }),
];

/** The request behind these tries, to change and run again, and what the helper wrote. */
function askAgain(b) {
  const first = b.items.find((i) => byName(i.name));
  const said = first && about.get(first.name)?.flux3_caption;
  if (first && !about.has(first.name)) learn(first.name).then(drawSide).catch(fail);
  const tool = b.recipe, again = tool === "change" || tool === "new" || tool === "angle";
  const ask = tool === "angle" ? S.ask.angle[S.opt.angle] ?? ANGLES[S.opt.angle].request : S.ask[tool];
  if (!again || V.tool !== tool) return null;
  return [
    box("Not quite? Change the words", ask, (v) => { if (tool === "angle") S.ask.angle[S.opt.angle] = v; else S.ask[tool] = v; extra.caption = ""; tellVariety(tool); }),
    said ? more("caption", "What the helper wrote", el("textarea", { value: editedCaption(b.id) || said, "aria-label": "What the helper wrote", oninput: (e) => { extra.caption = e.target.value; extra.captionOf = b.id; tellVariety(tool); } }),
      why(tool !== "angle" ? "For the first of them. Change it here and the next ones all use your words exactly, without Variety." : "Change it here and the next ones use your words exactly.")) : null,
    starter(tool, (n) => `Make ${n} more`),
    button(tool === "change" ? "Go back to painting" : "Go back to the settings", () => go({ batch: null, one: null }, true)),
  ];
}

/** Beside the tries, while they are drawn and after. */
function sideTries(b) {
  const left = b.items.filter((i) => !i.name && !i.over && !i.error).length, any = b.items.some((i) => byName(i.name));
  return [
    left ? [el("p", {}, `${left === b.items.length ? "Drawing" : "Still drawing"} ${words(left, "picture")}. You can leave; they carry on.`), button("Cancel", () => cancel(b))]
      : [el("h3", {}, any ? "Click one to see it big" : "Nothing to show"), b.items.length > 1 ? why("Zoom or drag any of them and the others follow, so you compare the same spot.") : null],
    any && !left ? button(`Download ${b.items.length > 1 ? "all of them" : "it"}`, () => download(b.items.map((i) => byName(i.name)).filter(Boolean))) : null,
    askAgain(b),
  ];
}

function sideOne(p) {
  const meta = about.get(p.name) || {}, made = meta.studio, isNow = p.name === S.current;
  return [
    p.video ? null : isNow ? el("p", {}, "This is your current picture.") : [button("Use this one", () => use(p.name), { class: "main" }), why("It becomes your current picture.")],
    ...keepIt(p),
    made?.recipe === "change" && !isNow && marks.length ? [button("Use it and keep changing", () => use(p.name, true)), why("Same, but your painted area stays so you can go again.")] : null,
    S.batches.some((b) => b.id === (V.batch || made?.batch) && b.items.length > 1) ? button("See all of them", allTries) : null,
    made?.recipe === "new" ? button("Use its request again", () => {
      S.ask.new = made.ask;
      if (STYLES[made.style]) { S.style = made.style; if (made.words !== STYLES[made.style].words) S.words[made.style] = made.words; }
      Object.assign(S.opt, SHAPES[made.shape] ? { shape: made.shape } : {}, made.engine ? { engine: made.engine } : {}, { keepSeed: true, seed: meta.seed });
      S.opt.vary.new = made.vary ?? 0;      // the same seed only gives the same picture with the same variety
      save();
      go({ tool: "new", one: null, batch: null });
    }, { title: "Its words, style and seed go back into New picture" }) : null,
    isNow ? null : button("Delete it", () => remove([p.name])),
    batchNow()?.items.length === 1 && batchNow().items[0].name === p.name ? askAgain(batchNow()) : null,     // a single try opens by itself, so asking again is here
    el("p", { class: "why" }, `${p.width} × ${p.height}${meta.seed ? ` · seed ${meta.seed}` : ""}`),
    meta.positive_prompt ? more("said", "Its request", el("p", { class: "said sm" }, made?.ask || meta.positive_prompt),
      meta.positive_prompt.includes(THIS_ONE) ? [el("h3", {}, "What was different for this one"), el("p", { class: "said sm" }, meta.positive_prompt.split(THIS_ONE).pop())] : null, meta.flux3_caption ? [el("h3", {}, "What the helper wrote"), el("p", { class: "said sm" }, meta.flux3_caption)] : null) : null,
  ];
}

function drawSide() {
  const side = $("side"), b = batchNow(), p = shown(), typing = document.activeElement?.id === "want" ? [$("want").selectionStart, $("want").selectionEnd] : null;
  const open = [...side.querySelectorAll("details[open]")].map((d) => d.dataset.id);
  const inside = V.one && p ? sideOne(p) : b ? sideTries(b) : V.tool === "new" ? sideNew() : !p ? null : { change: sideChange, angle: sideAngle, move: sideMove }[V.tool]();
  side.hidden = !inside;
  fill(side, inside || []);
  for (const d of side.querySelectorAll("details")) d.open = open.includes(d.dataset.id);
  if (typing && $("want")) { $("want").focus(); $("want").setSelectionRange(...typing); }
}

// --- the strip of pictures ----------------------------------------------------------------------------

const unused = () => pics.filter((p) => !p.used && !p.mine && p.name !== S.current).map((p) => p.name);

function drawBar() {
  const n = selected.length, spare = unused(), busy = waiting(), b = busy[0]?.batch;
  fill($("bar"), n ? [el("strong", {}, `${n} selected`), button("Download", () => download(selected.map(byName))), button("Delete", () => remove(selected)),
    button("Cancel", () => { selected = []; drawBar(); drawStrip(); }), el("span", { class: "dim sm" }, "Shift-click selects a run")]
    : [el("h3", {}, "Pictures"), el("span", { class: "dim" }, String(total)),
      b && b.id !== V.batch ? button(`${busy.length} being drawn: see them`, () => go({ batch: b.id, one: null })) : null,
      spare.length ? button(`Select the ${spare.length} I didn't use`, () => { selected = spare; drawBar(); drawStrip(); }) : null, el("span", { class: "sp" }),
      filePicker("Add a picture from this computer", addFiles, true),
      pics.length > 6 ? button(showAll ? "One row" : "See all", () => { showAll = !showAll; drawBar(); drawStrip(); }, { class: "quiet" }) : null,
      bin.length ? button(`Bin (${bin.length})`, openBin, { class: "quiet" }) : null]);
}

function pick(name, run) {
  const order = pics.map((p) => p.name);
  if (run && lastPicked) {
    const [a, b] = [order.indexOf(lastPicked), order.indexOf(name)].sort((x, y) => x - y);
    selected = [...new Set([...selected, ...order.slice(Math.max(0, a), b + 1)])];
  } else selected = selected.includes(name) ? selected.filter((s) => s !== name) : [...selected, name];
  lastPicked = name;
  drawBar();
  drawStrip();
}

function drawStrip() {
  const strip = $("strip"), left = strip.scrollLeft, top = strip.scrollTop;
  strip.className = [showAll ? "all" : "", selected.length ? "picking" : ""].join(" ").trim();
  fill(strip, pics.map((p) => {
    const on = selected.includes(p.name), tag = p.name === S.current ? "Current" : p.video ? "▶ Clip" : p.used ? "Used" : p.mine ? "Added" : "";
    return el("div", { class: "th" + (on ? " on" : "") },
      el("button", { type: "button", "aria-current": String(p.name === (V.one || S.current)), "aria-label": `Open ${p.video ? "clip" : "picture"} from ${when(p.at)}`, title: when(p.at),
        onclick: (e) => (e.shiftKey || e.ctrlKey || e.metaKey || selected.length ? pick(p.name, e.shiftKey) : openOne(p.name)) }, el("img", { src: p.thumb, loading: "lazy", alt: "" })),
      el("label", {}, el("input", { type: "checkbox", checked: on, "aria-label": "Select", onclick: (e) => { e.preventDefault(); const run = e.shiftKey; setTimeout(() => pick(p.name, run)); } })),
      tag ? el("span", {}, tag) : null);
  }), total > pics.length ? button("Older ones", () => { limit += PAGE; loadPictures().then(render).catch(fail); }) : null);
  strip.scrollLeft = left;
  strip.scrollTop = top;
}

const when = (at) => new Date(at.replace(" ", "T") + (/Z|[+-]\d\d:\d\d$/.test(at) ? "" : "Z")).toLocaleString();
const openOne = (name) => { const same = V.batch && batchNow()?.items.some((i) => i.name === name); go({ one: name === S.current ? null : name, ...(same ? {} : { batch: null }), ...(name === S.current ? { tool: "change", part: null, batch: null } : {}) }); };

// --- windows ----------------------------------------------------------------------------------------

function dialog(title, ...inside) {
  const d = $("dialog");
  fill(d, el("div", { class: "stack loose" }, el("div", { class: "row" }, el("h2", {}, title), el("span", { class: "sp" }), button("Close", () => d.close())), inside));
  d.setAttribute("aria-label", title);
  if (!d.open) d.showModal();
}

function chooseStyle() {
  dialog("Style", el("p", { class: "dim" }, "The same character in each style. Choosing one fills in its starting words, which you can edit."),
    el("div", { class: "cards" }, Object.entries(STYLES).map(([id, s]) => button([example(id), el("strong", {}, s.label), el("span", { class: "dim sm" }, s.note)],
      () => { S.style = id; extra.caption = ""; if (S.opt.engine === "krea" && id !== "3d-animated") S.opt.engine = "moss"; save(); $("dialog").close(); render(); }, { "aria-pressed": String(id === S.style) }))));
}

function openBin() {
  const put = async (list) => { try { await moveTo(BOARD, list); await loadPictures(); render(); if (bin.length) openBin(); else $("dialog").close(); } catch (e) { fail(e); } };
  const empty = async () => {
    try {
      const images = bin.filter(isImage).map((p) => p.name), videos = bin.filter((p) => p.video).map((p) => p.name);
      if (images.length) await api("POST", "v1/images/delete", { image_names: images });
      if (videos.length) await api("POST", "v1/videos/delete", { video_names: videos });
      // An undo can't bring back what's gone for good.
      past = []; future = [];
      await loadPictures();
      $("dialog").close();
      render();
      toast("Bin emptied");
    } catch (e) { fail(e); }
  };
  const sure = () => fill(foot, el("p", {}, `Delete ${words(bin.length, "picture")} for good? This can't be undone.`), button("Delete for good", empty, { class: "main" }), button("Keep them", openBin));
  const foot = el("div", { class: "row" }, button("Put them all back", () => put(bin)), button("Empty the bin", sure));
  dialog("Bin", el("p", { class: "dim" }, "Click one to put it back. They take up space until you empty the bin."),
    el("div", { class: "thumbs" }, bin.map((p) => button(el("img", { src: p.thumb, alt: "", loading: "lazy" }), () => put([p]), { "aria-label": "Put this one back" }))), foot);
}

async function openSettings() {
  const draw = (old) => dialog("Settings",
    el("div", { class: "stack" }, el("h3", {}, "Colours"), el("div", { class: "cards" }, Object.entries(LOOKS).map(([id, [name, note, colours]]) => {
      const sample = el("span", { class: "swatch" }, colours.map((c) => { const i = el("i"); i.style.background = c; return i; }));
      return button([sample, el("strong", {}, name), el("span", { class: "dim sm" }, note)], () => { S.look = id; save(); render(); draw(old); }, { "aria-pressed": String(S.look === id) });
    }))),
    old?.length ? el("div", { class: "stack" }, el("h3", {}, "Pictures from 0.7.0"),
      el("p", { class: "dim" }, `The three buttons made ${words(old.reduce((n, b) => n + b.count, 0), "result")}. They're still in the engine's gallery.`),
      el("div", {}, button("Bring them in here", async (e) => {
        e.target.disabled = true;
        try {
          for (const b of old) await moveTo(BOARD, (await onBoard(b.id, 1000)).list);
          await loadPictures();
          render();
          draw([]);
          toast("They're in the strip now");
        } catch (x) { fail(x); }
      }))) : null,
    el("div", { class: "stack" }, el("h3", {}, "The engine"), el("p", { class: "dim" }, "Golem Studio draws with InvokeAI. Its own page has every control there is."),
      el("div", {}, el("a", { class: "button", href: "/", target: "_blank", rel: "noopener" }, "Open the engine"))));
  draw(null);
  try {
    boards = null;
    const old = (await allBoards()).filter((b) => OLD_BOARDS.includes(b.board_name)).map((b) => ({ id: b.board_id, count: (b.image_count || 0) + (b.asset_count || 0) + (b.video_count || 0) })).filter((b) => b.count);
    if (old.length && $("dialog").open) draw(old);
  } catch (e) { fail(e); }
}

/** Ask for a picture, and for an area of it if `area`. Gives { name, width, height, thumb, box } or null. */
function pickPicture(title, area = false) {
  return new Promise((done) => {
    const d = $("dialog");
    let answer = null;
    d.addEventListener("close", () => done(answer), { once: true });
    const give = (p, box) => { answer = { name: p.name, width: p.width, height: p.height, thumb: p.thumb, box: box || { x_min: 0, y_min: 0, x_max: p.width, y_max: p.height } }; d.close(); };
    const chosen = (p) => {
      if (!area) return give(p);
      const canvas = el("canvas", { "aria-label": "Drag a box around the area" }), ratio = ratioOf(p);
      let from = null, box = null;
      const redraw = () => {
        eye.draw(canvas, null, { ratio, low: eye.picture(p.thumb, redraw), img: eye.picture(p.url, redraw) });
        ok.disabled = !box;
        if (!box) return;
        const g = canvas.getContext("2d");
        g.strokeStyle = "#4fd3ea";
        g.lineWidth = 3 / canvas.at.k;
        g.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
      };
      const inside = ([x, y]) => [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(ratio, y))];
      canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); from = inside(eye.place(canvas, e)); box = null; redraw(); });
      canvas.addEventListener("pointermove", (e) => {
        if (!from) return;
        const to = inside(eye.place(canvas, e)), least = 32 / p.width;
        box = [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.max(from[0], to[0]), Math.max(from[1], to[1])];
        if (box[2] - box[0] < least || box[3] - box[1] < least) box = null;
        redraw();
      });
      canvas.addEventListener("pointerup", () => { from = null; });
      const ok = button("Use this area", () => { const [l, t, r, b] = box.map((v) => Math.round(v * p.width)); give(p, { x_min: l, y_min: t, x_max: Math.min(r, p.width), y_max: Math.min(b, p.height) }); }, { class: "main", disabled: true });
      dialog("Drag a box around the area", el("div", { class: "area" }, canvas), el("div", { class: "row" }, ok, button("Use the whole picture", () => give(p))));
      requestAnimationFrame(redraw);
    };
    const add = async ([f]) => { if (!f) return; try { const p = known(await upload(f, await board(BOARD))); await loadPictures(); drawBar(); drawStrip(); chosen(p); } catch (e) { fail(e); } };
    dialog(title, el("div", { class: "thumbs" }, pics.filter(isImage).map((p) => button(el("img", { src: p.thumb, alt: "", loading: "lazy" }), () => chosen(p), { "aria-label": `Picture from ${when(p.at)}` }))),
      el("div", {}, filePicker("Add one from this computer", add)));
  });
}

// --- pointer and keys ---------------------------------------------------------------------------------

let drag = null, moved = false, space = false;
const stage = $("stage");
stage.addEventListener("pointerdown", (e) => {
  moved = false;
  const canvas = e.target.closest("canvas");
  if (!canvas?.at) return;
  if (canvas.id === "cv" && painting() && mode !== "hand" && !space && e.button === 0) {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const s = { r: brush / canvas.at.k, p: [eye.place(canvas, e)], e: mode === "rub" };
    drag = { s, before: marks };
    marks = [...marks, s];
    frames();
  } else if (canvas.id !== "cv" || e.button !== 0 || space || !painting() || mode === "hand") {
    if (canvas.id === "cv") { e.preventDefault(); canvas.setPointerCapture(e.pointerId); }
    drag = { pan: [e.clientX, e.clientY, canvas.at.x, canvas.at.y], canvas };
  }
});
stage.addEventListener("pointermove", (e) => {
  const cv = $("cv"), ring = $("ring");
  if (ring && cv) {
    const r = cv.getBoundingClientRect(), on = e.target === cv && mode !== "hand" && !space && !drag?.pan;
    Object.assign(ring.style, { left: e.clientX - r.left + "px", top: e.clientY - r.top + "px", width: 2 * brush + "px", height: 2 * brush + "px", display: on ? "block" : "none" });
  }
  if (!drag) return;
  if (drag.s) {
    for (const x of e.getCoalescedEvents?.() || [e]) drag.s.p.push(eye.place(cv, x));
    frames();
  } else {
    const [x, y, vx, vy] = drag.pan, c = drag.canvas, k = c.at.k;
    if (!moved && Math.hypot(e.clientX - x, e.clientY - y) < 5) return;
    moved = true;
    view = [vx - (e.clientX - x) / k, vy - (e.clientY - y) / k, c.clientWidth / k, c.clientHeight / k];
    frames();
  }
});
for (const n of ["pointerup", "pointercancel"]) {
  window.addEventListener(n, () => {
    if (drag?.s) {
      const { before, s } = drag, after = marks;
      // Fewer points: enough for a smooth line, and small enough to keep with a named part.
      s.p = s.p.filter((q, i, all) => i === 0 || i === all.length - 1 || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > s.r / 12).map((q) => q.map((v) => Math.round(v * 1e5) / 1e5));
      perform(async () => { marks = after; }, async () => { marks = before; });
    }
    drag = null;
  });
}
stage.addEventListener("wheel", (e) => {
  const canvas = e.target.closest("canvas") || lens();
  if (!canvas?.at) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), e.clientX - r.left, e.clientY - r.top, canvas.id === "cvb" ? $("cv") : canvas);
}, { passive: false });
stage.addEventListener("contextmenu", (e) => { if (e.target.closest("canvas")) e.preventDefault(); });

document.addEventListener("keydown", (e) => {
  if ($("dialog").open || $("models").open) return;
  const t = e.target, typing = t.matches("textarea, input[type=text], input[type=number]"), key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !typing && (key === "z" || key === "y")) { e.preventDefault(); return key === "y" || e.shiftKey ? redo() : undo(); }
  if (ctrl && e.key === "Enter" && typing) { e.preventDefault(); return $("go")?.click(); }
  if (e.key === "Escape") return full ? fullScreen() : selected.length ? (selected = [], drawBar(), drawStrip()) : back();
  if (typing || ctrl) return undefined;
  if (e.key === "Delete") return selected.length ? remove(selected) : V.one ? remove([V.one]) : undefined;
  if (V.one && !t.matches("input") && /^Arrow(Left|Right)$/.test(e.key)) return flip(e.key === "ArrowRight" ? 1 : -1);
  if (e.key === " " && !t.matches("button, input, summary, a")) { e.preventDefault(); space = true; stage.className = "hand"; return undefined; }
  if (e.key === "+" || e.key === "=") return zoom(1.4);
  if (e.key === "-") return zoom(1 / 1.4);
  if (e.key === "0") return fit();
  if (key === "f" && stage.querySelector(".zoom")) return fullScreen();
  return undefined;
});
document.addEventListener("keyup", (e) => { if (e.key === " " && space) { space = false; if (painting()) stage.className = mode; } });
// A picture dropped anywhere is added; the browser would leave the page for it.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => { e.preventDefault(); if (!$("dialog").open && !$("models").open) addFiles(e.dataTransfer.files); });
window.addEventListener("resize", frames);
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });

$("back").addEventListener("click", back);
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
$("settings").addEventListener("click", openSettings);
$("models-open").addEventListener("click", models.open);
for (const id of ["models", "dialog"]) $(id).addEventListener("click", (e) => { if (e.target === $(id)) $(id).close(); });
models.onChange(() => { if (loaded) drawSide(); });

render();
look();
