// Golem Studio's page. It talks straight to InvokeAI's own API on the same address; there is no
// server code of ours behind it but the size of the pictures' folder. The pictures are InvokeAI's, on one board for each
// task of a project (boards.js). What else has to last (each task's current picture, the words typed) is in S, which is kept on
// that machine too, so it's the same from every computer.
import {
  RECIPES, SETS, SHAPES, STYLES, ANGLES, MOVE_REQUEST, MAX_REFS, MAX_TRIES, MAX_SEED, BIG,
  batchFor, seedsFrom, bigSize, cutFor, newEngine, withoutOld, ERASE_REQUEST, PICKER, pickFor, VIEW_STEPS, PROP_STEPS, OBJECT_STYLES,
} from "./recipes.js";
import { $, api, el, fill, gb, words, upload, recall, remember, downloads, copyText } from "./base.js";
import * as models from "./models.js";
import * as eye from "./view.js";
import { VARIETY, THIS_ONE, varies } from "./variety.js";
import { mark } from "./logo.js";
import { topRow, madeFrom, family, history, shortName } from "./stacks.js";
import * as store from "./boards.js";
import { BIN, OLD_BOARDS, isImage, known, allBoards, board, inOrder, onBoard, moveTo, find } from "./boards.js";
import { drawHome } from "./home.js";
import { guide } from "./guide.js";
import { matching } from "./matching.js";
import { body } from "./body/page.js";
import { prop } from "./prop/page.js";
import { createPage } from "./create.js";

const PAGE = 300, FAST = 1200, SLOW = 6000;     // pictures at a time; ms between looks while busy, and otherwise
const LOOKS = {
  lagoon: ["Lagoon", "Navy with teal", ["#0f1722", "#182434", "#1b4250", "#45c4c6"]],
  dusk: ["Dusk", "Plum with sky blue", ["#1a1529", "#271f3b", "#33386a", "#7fb2ff"]],
  reef: ["Reef", "Deep sea green with lilac", ["#0d1f26", "#143039", "#35356b", "#a99bff"]],
};
/**
 * The stages from a picture to a moving character, named the way game studios name them. A stage opens once the one in
 * `after` is done. `tools`: what V.tool is in it; two of them are made with "views", and the open step tells which.
 */
const STAGES = [
  { id: "pictures", name: "Concept art", tools: ["new", "change"], about: "The design. Draw or add a picture, and edit it until it looks the way you want." },
  { id: "views", name: "Turnaround", tools: ["views", "angle"], after: "pictures", about: "Your character from the front, the back and both sides, standing straight with the arms out (an A-pose). Also called a model sheet. It's what 3D artists model from." },
  { id: "plain", name: "Body reference", tools: ["views"], after: "views", about: "The body under the outfit, from all sides. The 3D body is shaped from this." },
  { id: "body", name: "Base mesh & rig", tools: ["body"], after: "plain", about: "The plain 3D body (the base mesh) with a skeleton inside (the rig). Clothes, hair and the face come on top of it later." },
  { id: "move", name: "Animation", tools: ["move"], after: "pictures", about: "Makes a five-second video clip that starts from your picture." },
];
/** Those of a weapon or prop. The first two are drawn with the same tools. */
const PROP_STAGES = [
  STAGES[0],
  { id: "views", name: "Turnaround", tools: ["views"], after: "pictures", about: "It by itself, drawn straight on from the side, the front and the top. Also called an orthographic sheet. It's what 3D artists model from." },
  { id: "high", name: "High poly", tools: ["prop"], after: "views", about: "The detailed 3D model. How many triangles it has doesn't matter yet." },
];
/** What the open task makes, which was picked when it was created. Tasks from before 0.18.0 make a character. */
const kind = () => (S.projects[project]?.kind === "weapon" ? "weapon" : "character");
const weapon = () => kind() === "weapon";
const stages = () => (weapon() ? PROP_STAGES : STAGES);
const stageOf = (id) => stages().find((s) => s.id === id);
/** The steps of the first stage. The others keep theirs themselves. */
const PICTURE_STEPS = [["new", "Make or add", "Keep the ones you like"], ["change", "Edit", "Fine-tune your design"]];

// --- what lasts (S) and where you are (V) ------------------------------------------------------------

const fresh = () => ({
  look: "lagoon", current: null, ref: null, batches: [],
  projects: {},           // task id → { kind, current, ref, ask, cover, opened, edited, ownViews, ownModel, and for the first one its name and project }; edited, ownViews and ownModel: see "how far a task is"
  home: { tips: true, picture: null, newest: false },
  style: "semi-realistic", words: {},
  ask: { change: "", new: "", like: "", move: MOVE_REQUEST, angle: {} },       // what's typed in the boxes of the open task
  opt: {
    amount: 100, helper: true, face: false, best: false, big: true, engine: "moss", shape: "portrait", take: "close", strength: 1,
    angle: "behind", angleShape: "same", angleHelper: false, clip: "480", tries: 4, vary: { new: 2, close: 0, object: 2, objectClose: 0, face: 1, part: 0 }, keepSeed: false, seed: Math.floor(Math.random() * MAX_SEED),
  },
});
let S = fresh();
/** How much of the old area shows through a change: the part of the drawing that is done new, in per cent. */
const REDRAW = [
  [100, "Draw it new", "The model can't see the old one, so say all it should be, colours too. It can look completely different."],
  [70, "Keep its shape", "About the same outline. The model can't see the rest of the old one either, so say that too."],
  [40, "Touch it up", "Small fixes only. The model sees the old one, and it stays nearly the same."],
];
/** What a new picture takes from its reference picture. */
const TAKE = [
  ["close", "Copy closely", "the same picture, with only the changes you ask for."],
  ["design", "Same character", "the same design and gear, in a new picture."],
  ["style", "Style only", "the colours and finish, for anything you ask for. Uses the Krea model."],
];
const reference = () => { const p = byName(S.ref) || (away?.name === S.ref ? away : null); return isImage(p) ? p : null; };
const copying = () => !!reference() && S.opt.take === "close";
const redrawn = () => REDRAW.reduce((a, b) => (Math.abs(b[0] - S.opt.amount) < Math.abs(a[0] - S.opt.amount) ? b : a));
// step is for Turnaround and for Body. The others are for Turnaround: whether the step's picked picture is open, whether its
// references were asked for, and which fix.
const V = { tool: "new", batch: null, one: null, step: null, open: false, ref: false, edit: null };
let trail = [], view = null, brush = 16, mode = "paint", finding = 0, cut = 50, compare = false, full = false, showAll = false;
let marks = [];                 // what's painted on S.current
const painted = new Map();      // what was painted on the others, for when they come back
let extra = { like: null, more: [], caption: "", captionOf: null };   // pictures added to a request, and the helper's words once edited, with the batch they were edited beside
let pics = [], total = 0, bin = [], loaded = false, limit = PAGE;
let selected = [], lastPicked = null, lastKept = null;
const inTask = { past: [], future: [] }, onHome = { past: [], future: [] };      // what can be undone: in the open task, and with projects and tasks
const steps = () => (project ? inTask : onHome);
let performed = null;           // the last thing done that can be undone
let turn = null;                // what is being done or undone now, as a promise
let jobs = new Map(), previews = new Map(), litter = new Set(), sending = false, message = "";
const about = new Map();        // picture → what was saved with it

// The open task, by its id (up to 0.11.0 that was a project), or the project whose page is open, by its name, or the one a new task
// is being created in, by its name; none of them on the home page.
let { project, folder, into } = address();
let creating = null;            // the page where that's done, while it's open
let tasks = [], home = null, last = null, remembered = false, onDisk = null, measuring = false;            // last: the task open before Home
let grouping = null;            // the names of the projects picked on Home to put together, while that's going on
let away = null;                // the reference picture, when it isn't among `pics`

const save = () => {
  if (project && loaded) S.projects[project] = { ...S.projects[project], current: S.current, ref: S.ref, ask: S.ask };
  remember(S, fail);
};
/** What was typed in task `id`. Words about one character have no business with the next one. */
const askOf = (id) => { const base = fresh().ask, own = S.projects[id]?.ask; return { ...base, ...own, angle: { ...own?.angle } }; };
const byName = (name) => pics.find((p) => p.name === name) || null;
const current = () => byName(S.current);
/** The stage with a 3D view that's on screen: the body's, a weapon's or prop's, or none. */
const solid = () => (V.one || V.batch ? null : { body: shape, prop: high }[V.tool] || null);
const shaping = () => !!solid();
const madeAs = (name) => about.get(name)?.studio;
const batchNow = () => (V.batch ? theSet(V.batch) : V.tool === "views" ? views.tries() : null);
const shown = () => (V.one ? byName(V.one) : current());
const rootOf = (name) => about.get(name)?.studio?.root || name;
const ratioOf = (p) => p.height / p.width;
const small = (p) => Math.max(p.width, p.height) < BIG;

/** Everything saved with a picture: its request, seed and where it came from. Read once. */
async function learn(name) {
  if (!name || about.has(name)) return about.get(name);
  const p = byName(name);
  let meta = null;
  try { meta = await api("GET", `v1/${p?.video ? "videos" : "images"}/i/${encodeURIComponent(name)}/metadata`); } catch (e) { if (e.offline) throw e; }
  about.set(name, meta || {});
  return about.get(name);
}

/** The same for every picture not read yet, a few at a time. Grouping them needs it. */
async function learnAll() {
  const left = pics.map((p) => p.name).filter((n) => !about.has(n));
  await Promise.all(Array.from({ length: 8 }, async () => { while (left.length) await learn(left.shift()); }));
}

/** One set of tries by its id: as queued from here, or put together from what was saved with its pictures. */
function theSet(id) {
  const queued = id && S.batches.find((b) => b.id === id);
  if (queued || !id) return queued || null;
  const items = pics.filter((p) => madeAs(p.name)?.batch === id).sort((a, b) => (a.at < b.at ? -1 : 1)).map((p) => ({ name: p.name }));
  if (!items.length) return null;
  const { recipe, source, near, ask, step } = madeAs(items[0].name);
  return { id, recipe, source, near, ask, step, items };
}

// --- moving around, undo and redo ---------------------------------------------------------------------

/** Work on another picture. What was painted stays with the picture it was painted on. */
function work(name) {
  if (!name || name === S.current || !byName(name)) return;
  if (S.current) painted.set(S.current, marks);
  marks = painted.get(name) || [];
  S.current = name;
  save();
}
const strokesOn = (name) => (name === S.current ? marks : painted.get(name)) || [];
const setMarks = (name, list) => { if (name === S.current) marks = list; else painted.set(name, list); };

/** Go somewhere: any of V, and `on`, the picture to work on. A set of tries always belongs to the picture they were made from. */
function go({ on, ...to }, keepView = false) {
  trail.push({ ...V, on: S.current });
  if (trail.length > 60) trail.shift();
  if (to.tool && to.tool !== V.tool) selected = [];      // other pictures are on screen there
  Object.assign(V, to);
  work(on || (to.batch && batchNow()?.source));
  // Pressing the step you're in goes nowhere, so there's nothing for Back to return from.
  if (JSON.stringify({ ...V, on: S.current }) === JSON.stringify(trail.at(-1))) trail.pop();
  if (!V.one) compare = false;
  if (!keepView) view = null;
  message = "";
  arrive();
}

function back() {
  if (!trail.length) { up(); return; }
  const { on, ...was } = trail.pop();
  Object.assign(V, was);
  work(on);
  if (V.one && !byName(V.one)) V.one = null;
  if (V.batch && !batchNow()) V.batch = null;
  view = null;
  message = "";
  arrive();
}

/** Draw where we are now, and again once what was saved with its picture is known. */
let sideOf = "";
function arrive() {
  views.arrived();
  shape.arrived(solid() === shape);
  high.arrived(solid() === high);
  render();
  const at = [project, V.tool, V.step, V.open, V.ref, V.batch, V.one].join("|");
  if (at !== sideOf) { sideOf = at; $("side").scrollTop = 0; }      // somewhere else: its panel begins at the top
  const name = V.one || S.current;
  if (name && !about.has(name)) learn(name).then(render).catch(fail);
  if (S.current && !about.has(S.current)) learn(S.current).then(render).catch(fail);
}

/**
 * Do something that can be undone. `act` and `undo` may take a while. `wait`: how it waits for the ones before it. What
 * changes the engine goes in turn; what only changes this page is done at once.
 */
async function perform(act, undo, wait = (f) => f()) {
  message = "";
  const { past, future } = steps(), item = { act, undo, wait, failed: false };
  past.push(item);
  if (past.length > 80) past.shift();
  future.length = 0;
  performed = item;
  await wait(async () => {
    try { await act(); } catch (e) { item.failed = true; drop(past, item); drop(future, item); fail(e); }
  });
  render();
}
async function step(from, to, which) {
  const item = from.pop();
  if (!item) return;
  to.push(item);
  hush();
  await item.wait(async () => {
    if (item.failed) return;       // it was still going on when Undo was pressed, and then came to nothing
    try { await item[which](); } catch (e) { if (drop(to, item)) from.push(item); fail(e); }
  });
  render();
}
const drop = (list, item) => { const at = list.indexOf(item); if (at >= 0) list.splice(at, 1); return at >= 0; };
/** One after the other, or an Undo could overtake what it takes back. With nothing going on it starts at once. */
async function inTurn(what) {
  const before = turn;
  let done;
  const mine = turn = new Promise((r) => { done = r; });
  if (before) await before;
  try { await what(); } finally { if (turn === mine) turn = null; done(); }
}
/** Once nothing is going on any more. What opens a window about a name waits for this, or it could start from an old one. */
const settled = async () => { while (turn) await turn; };
/** Forget what could be undone. New lists, so that something still going on doesn't add itself to them. */
const forget = (lists) => Object.assign(lists, { past: [], future: [] });
const undo = () => { const { past, future } = steps(); return step(past, future, "undo"); };
const redo = () => { const { past, future } = steps(); return step(future, past, "act"); };

let hiding = 0;
function toast(text, withUndo = false, bad = false) {
  const e = $("toast");
  e.setAttribute("role", bad ? "alert" : "status");
  // Something that took a while can end on another page, where Undo would take back something else.
  if (steps().past.at(-1) !== performed) withUndo = false;
  fill(e, el("span", {}, text), withUndo ? el("button", { type: "button", onclick: undo }, "Undo") : null,
    bad ? el("button", { type: "button", onclick: hush }, "OK") : null);
  e.hidden = false;
  clearTimeout(hiding);
  hiding = setTimeout(hush, bad ? 20000 : withUndo ? 8000 : 3500);
}
function hush() { $("toast").hidden = true; }
function fail(e) { toast(e.message, false, true); }

// --- pictures and boards ----------------------------------------------------------------------------

/** Read the pictures of the open project. */
async function loadPictures() {
  const id = project;
  if (!id) return;
  const binned = await board(BIN), [work, thrown] = await Promise.all([onBoard(id, limit), onBoard(binned, 500)]);
  const here = (name) => work.list.find((p) => p.name === name) || null;
  // The current picture and the reference picture can be older than the ones shown, and a reference can be another project's.
  const now = S.current && !here(S.current) ? await find(S.current) : null, ref = S.ref && !here(S.ref) ? await find(S.ref) : null;
  if (project !== id) return;         // another one was opened meanwhile
  if (now?.board === id) work.list.push(now);
  for (const name of [...views.pictures(), ...shape.pictures()].filter((n) => !here(n))) { const p = await find(name); if (p?.board === id) work.list.push(p); }
  if (project !== id) return;
  if (S.current && !here(S.current)) S.current = null;
  away = ref && ref.board !== binned ? ref : null;
  if (S.ref && !here(S.ref) && !away) S.ref = null;
  pics = work.list;
  total = work.total;
  bin = thrown.list;
  if (!S.current) { S.current = pics.find(isImage)?.name || null; marks = painted.get(S.current) || []; }
  selected = selected.filter(byName);
  await learnAll();
  if (project !== id || loaded) return;
  loaded = true;
  S.projects[id] = { ...S.projects[id], opened: Date.now() };
  save();
}

// --- projects, their tasks and the home page -------------------------------------------------------------

const task = (id) => tasks.find((t) => t.id === id);
const nameOfTask = (id) => task(id)?.name || "";
const firstTask = () => tasks.find((t) => t.first)?.id;
const tasksOf = (name) => tasks.filter((t) => t.project === name);
/** Whether a project is just one task with the same name. Then there's nothing to say about tasks. */
const alone = (t) => t.name === t.project && tasksOf(t.project).length === 1;
/** A task by its name, and its project's where that says more. */
const fullName = (t) => (t.name === t.project ? t.name : `${t.project} › ${t.name}`);
/** Whether a batch belongs to the open task. Those from before there were projects are the first one's. */
const ours = (b) => (b.project || firstTask()) === project;

async function loadTasks() {
  tasks = await store.tasks(S.projects);
  if (grouping) for (const name of grouping) if (!tasksOf(name).length) grouping.delete(name);
}

async function loadHome() {
  await loadTasks();
  const [cards, installed, chosen] = await Promise.all([
    Promise.all(tasks.map(async (t) => ({ ...t, ...(await store.peek(t.id)) }))),
    api("GET", "v2/models/").then((r) => r.models.length),
    S.home.picture ? find(S.home.picture) : null]);
  // One that went to the bin isn't shown.
  const shows = chosen && tasks.some((t) => t.id === chosen.board) ? chosen : null;
  // The cards are in the order they were opened, so the newest picture can be in any of them.
  const newest = cards.map((t) => t.newest).filter(Boolean).reduce((a, b) => (a && a.at >= b.at ? a : b), null);
  const slides = shows || S.home.newest ? [] : (await Promise.all(tasks.map((t) => store.namesOn(t.id)))).flat();
  home = { projects: store.grouped(cards), models: installed, space: onDisk, slides, picture: shows || newest };
  measure();
}

/** How much is on disk. Adding it all up can take a few seconds, so Home doesn't wait for it. */
async function measure() {
  if (measuring) return;
  measuring = true;
  const now = await fetch("size", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  measuring = false;
  if (!now || JSON.stringify(now) === JSON.stringify(onDisk)) return;
  onDisk = now;
  if (home) { home.space = onDisk; render(); }
}

/**
 * Where you are is in the address, so the browser's own Back, a reload and a bookmark work: #project-<id> for a task (from
 * when that was a project), #in-<name> for a project's page, #new-<name> for a new task in a project, or nothing for Home.
 */
function address() {
  const id = /^#project-([\w-]+)$/.exec(location.hash)?.[1] || null, [, page, name] = /^#(in|new)-(.+)$/.exec(location.hash) || [];
  try { const of = name ? decodeURIComponent(name) : null; return { project: id, folder: page === "in" ? of : null, into: page === "new" ? store.clean(of) || null : null }; } catch { return { project: null, folder: null, into: null }; }
}
const goTo = (hash) => { if (location.hash === hash) enter(address()); else location.hash = hash; };
/** Open a task, or Home without one. */
const visit = (id) => goTo(id ? "#project-" + id : "");
const visitProject = (name) => goTo("#in-" + encodeURIComponent(name));
/** Open a project: its page, or its task if there's only one. */
const openProject = (p) => { if (p.tasks.length === 1) visit(p.tasks[0].id); else visitProject(p.name); };
/** Where the open task belongs: its project's page, or Home. */
const up = () => { const t = task(project); if (t && !alone(t)) visitProject(t.project); else visit(null); };

/** What was open in task `id` when it was left. */
function takeUp(id) {
  const was = S.projects[id] || {};
  // Up to 0.8.6 there was one project, and these two stood by themselves.
  const old = id === firstTask();
  S.current = ("current" in was ? was.current : old && S.current) || null;
  S.ref = ("ref" in was ? was.ref : old && S.ref) || null;
  S.ask = askOf(id);
  marks = painted.get(S.current) || [];
}

/** Open a task, a project's page, or Home. */
function enter({ project: id, folder: name, into: inside }) {
  if (id === project && name === folder && inside === into) return;
  if (project) {
    shape.left();
    high.left();
    save();
    if (S.current) painted.set(S.current, marks);
    last = project;
  }
  if ($("dialog").open) $("dialog").close();
  full = false;
  trail = []; selected = []; pics = []; view = null; message = ""; limit = PAGE; showAll = false; compare = false; away = null; grouping = null;
  hush();
  spread.strip = spread.family = null;
  extra = { like: null, more: [], caption: "", captionOf: null };
  Object.assign(V, { tool: "new", batch: null, one: null, step: null, open: false, edit: null });
  lastKept = null;
  // Undo stays with the task it was done in.
  if (id && id !== last) forget(inTask);
  loaded = false;
  if (project || id) home = null;
  project = id;
  folder = name;
  into = inside;
  creating = null;
  if (id && remembered) takeUp(id);
  render();
  scrollTo(0, 0);
  look();
}

/** Ask for a name. `wrong` says what's wrong with one, if anything is. */
function askName(title, value, label, done, wrong = () => "") {
  const input = el("input", { type: "text", id: "name", value, maxLength: 60, autocomplete: "off", oninput: () => fill(note) }), note = el("p", { class: "why", role: "alert" });
  const send = async (e) => {
    e.preventDefault();
    await settled();
    if (!$("dialog").open || !input.isConnected) return;       // closed, or sent already
    const name = store.clean(input.value), no = name && wrong(name);
    if (no) fill(note, no);
    if (!name || no) { input.focus(); return; }
    $("dialog").close();
    done(name).catch(fail);
  };
  dialog(title, el("form", { class: "stack loose", onsubmit: send },
    el("div", { class: "stack" }, el("label", { htmlFor: "name" }, "Name"), input, note), el("div", {}, el("button", { class: "main" }, label))));
  input.focus();
  input.select();
}
/** Two projects can't have the same name, or they would be one. `but`: those that are about to get it. */
const taken = (but = []) => (name) => { const found = tasks.find((t) => t.project.toLowerCase() === name.toLowerCase() && !but.includes(t.project)); return found ? `There's already a project called ${found.project}` : ""; };

/**
 * A task was made or deleted. Undo on Home puts names back as they were, and that only goes well while there are the same
 * tasks: a new one could have the old name by now. A page open on another computer forgets its own steps too.
 */
function rearranged() {
  forget(onHome);
  S.arranged = Date.now();
}

/** Make a task in a project, which starts with it if there's no such project yet, and give its id. */
async function makeTask(inside, name, of = kind()) {
  const id = await store.createTask(inside, name);
  S.projects[id] = { kind: of, current: null, ref: null, opened: Date.now() };
  rearranged();
  save();
  await loadTasks();
  return id;
}
/** Ask what to create in a project, on a page of its own. A new project is there once its first task is. */
const newTask = (inside) => { $("dialog").close(); goTo("#new-" + encodeURIComponent(inside)); };
const newProject = () => askName("New project", "", "Go on", async (name) => newTask(name), taken());
const createIn = (inside) => createPage({
  inside, name: tasksOf(inside).length ? "" : inside, clean: store.clean, fail,
  make: async (of, name) => { await settled(); const id = await makeTask(inside, name, of); if (into === inside) visit(id); },
});

async function refreshHome() {
  if (project) { await loadTasks(); return; }       // a task was opened meanwhile; its names can be the ones that changed
  await loadHome();
  if (folder && !tasksOf(folder).length) { visit(null); return; }
  render();
}

/** Give tasks another name or project, all or none of them. `to`: [{ task, name, project }]. */
function arrange(to, said) {
  const was = to.map(({ task: t }) => ({ task: t, name: t.name, project: t.project }));
  const put = async (list, back) => {
    try { for (const x of list) await store.place(x.task, x, S.projects); } catch (e) {
      for (const x of back) await store.place(x.task, x, S.projects).catch(() => {});
      await refreshHome().catch(() => {});
      throw e;
    }
    S.arranged = Date.now();      // so that a page open on another computer reads the names again
    save();
    await refreshHome();
  };
  return perform(async () => { await put(to, was); toast(said, true); }, () => put(was, to), inTurn);
}
const moveInto = (list, name) => arrange(list.map((t) => ({ task: t, name: t.name, project: name })), list.length === 1 ? `${list[0].name} is in ${name} now` : `${list.length} tasks are in ${name} now`);

const picked = () => tasks.filter((t) => grouping.has(t.project));
const group = {
  start: (name) => { grouping = new Set(name ? [name] : []); render(); },
  stop: () => { grouping = null; render(); },
  pick: (name) => { if (!grouping.delete(name)) grouping.add(name); },
  into: async (name) => {
    await settled();
    if (!grouping || !tasksOf(name).length) return;
    const list = picked().filter((t) => t.project !== name);
    grouping = null;
    if (list.length) moveInto(list, name); else render();
  },
  intoNew: async () => {
    await settled();
    const list = grouping ? picked() : [];
    if (!list.length || $("dialog").open) return;
    askName("New project", "", "Put them in", async (name) => { grouping = null; await moveInto(list, name); }, taken([...grouping]));
  },
};

const isBusy = (list) => waiting().some((i) => list.some((t) => t.id === (i.batch.project || firstTask())));

async function removeTasks(list, name) {
  $("dialog").close();
  await inTurn(async () => {
    rearranged();
    try {
      for (const t of list) { await store.deleteTask(t.id); delete S.projects[t.id]; }
      toast(list.some((t) => t.pictures + t.clips) ? `${name} is deleted. Its pictures are in the bin.` : `${name} is deleted`);
    } catch (e) { fail(e); }
    save();
    await refreshHome().catch(fail);
  });
}
/** The button that deletes these tasks, and why it can't be used, if it can't. */
function deleting(list, name) {
  const first = list.find((t) => t.first), busy = isBusy(list), full = list.some((t) => t.pictures + t.clips);
  const sure = () => dialog(`Delete ${name}?`, list.length > 1 ? el("p", {}, `All ${list.length} tasks in it go too.`) : null, full ? el("p", {}, "Its pictures go to the bin. You can put them back into another project from there.") : null,
    list.some((t) => S.projects[t.id]?.high?.models.length) ? el("p", {}, "The 3D models you brought in stay in the folder 3d, with your pictures. What you changed about them here is lost.") : null,
    el("div", { class: "row" }, button("Delete", () => removeTasks(list, name), { class: "main" }), button("Keep it", () => $("dialog").close())));
  const no = first ? (list.length > 1 ? `${first.name} can't be deleted, because it was the first. Move it to another project, and then you can delete this one.` : "The first one can't be deleted, but you can rename it.") : busy ? "It can be deleted once nothing is being drawn for it." : "";
  return [button("Delete", sure, { disabled: !!no }), no ? el("p", { class: "why" }, no) : null];
}
async function chooseCover(t) {
  const got = await pickPicture(`Cover of ${t.name}`, false, t.id);
  if (!got) return;
  S.projects[t.id] = { ...S.projects[t.id], cover: got.name };
  save();
  await refreshHome();
}

/** What can be done with a card. A change that was still going on may have given it another name, or taken it away. */
const optionsOf = {
  project: async (p) => {
    await settled();
    const ids = (q) => q.tasks.map((t) => t.id).sort().join(), now = home?.projects.find((q) => ids(q) === ids(p));
    if (now && !$("dialog").open) projectOptions(now);
  },
  task: async (t) => {
    await settled();
    const now = home?.projects.flatMap((p) => p.tasks).find((x) => x.id === t.id);
    if (now && !$("dialog").open) taskOptions(now);
  },
};
function projectOptions(p) {
  const [only] = p.tasks, [remove, no] = deleting(p.tasks, p.name);
  const rename = () => askName("Rename the project", p.name, "Save",
    // One that is just a task goes by one name.
    (name) => arrange(p.tasks.map((t) => ({ task: t, project: name, name: alone(t) ? name : t.name })), `It's called ${name} now`), taken([p.name]));
  dialog(p.name, el("div", { class: "row" }, button("Rename", rename),
    p.tasks.length === 1 ? button("Change the cover", () => chooseCover(only).catch(fail), { disabled: !only.pictures }) : null,
    button("New task", () => newTask(p.name)),
    tasks.length > p.tasks.length ? button("Put into a project", () => { $("dialog").close(); group.start(p.name); }) : null, remove), no);
}

function taskOptions(t) {
  const [remove, no] = deleting([t], t.name);
  const rename = () => askName("Rename the task", t.name, "Save", (name) => arrange([{ task: t, name, project: t.project }], `It's called ${name} now`));
  const others = store.grouped(tasks).filter((p) => p.name !== t.project);
  const move = () => dialog(`Move ${t.name} to`, el("div", { class: "row" }, others.map((p) => button(p.name, () => { $("dialog").close(); moveInto([t], p.name); })),
    button("New project", () => askName("New project", taken()(t.name) ? "" : t.name, "Create it and move", (name) => moveInto([t], name), taken()))));
  dialog(t.name, el("div", { class: "row" }, button("Rename", rename), button("Change the cover", () => chooseCover(t).catch(fail), { disabled: !t.pictures }), button("Move to another project", move), remove), no);
}

/** The tasks to choose from in a list, under the names of their projects. The open project's come first. */
function taskList(now) {
  const here = task(project)?.project, option = (t) => el("option", { value: t.id, selected: t.id === now }, t.name);
  return store.grouped(tasks).sort((a, b) => (b.name === here) - (a.name === here)).map((p) => (alone(p.tasks[0]) ? option(p.tasks[0]) : el("optgroup", { label: p.name }, p.tasks.map(option))));
}

const moveButton = (p) => button("Move to…", () => moveOut([p.name]));

/** Move pictures from the open task to another one. */
function moveOut(names) {
  const list = names.map(byName).filter(Boolean), from = project, here = task(from).project;
  if (!list.length) return;
  const to = async (id) => {
    const before = S.current, title = nameOfTask(id);
    $("dialog").close();
    selected = [];
    await perform(async () => {
      await moveTo(id, list);
      forgetCover(from, names);
      await gone(names);
      toast(`${words(list.length, "picture")} moved to ${title}`, true);
    }, async () => {
      await moveTo(from, list);
      await loadPictures();
      if (names.includes(before)) work(before);
      save();
    }, inTurn);
  };
  const into = (t) => button(t.name, () => to(t.id)), others = store.grouped(tasks).filter((p) => p.name !== here), single = others.filter((p) => alone(p.tasks[0])), larger = others.filter((p) => !alone(p.tasks[0]));
  dialog(`Move ${words(list.length, "picture")} to`,
    el("div", { class: "stack" }, el("h3", {}, here), el("div", { class: "row" }, tasksOf(here).filter((t) => t.id !== from).map(into),
      button("New task", () => askName("New task", "", "Create it and move", async (name) => { await to(await makeTask(here, name)); })))),
    larger.map((p) => el("div", { class: "stack" }, el("h3", {}, p.name), el("div", { class: "row" }, p.tasks.map(into)))),
    el("div", { class: "stack" }, el("h3", {}, "Other projects"), el("div", { class: "row" }, single.map((p) => into(p.tasks[0])),
      button("New project", () => askName("New project", "", "Create it and move", async (name) => { await to(await makeTask(name, name)); }, taken())))));
}

/** A cover that left its project isn't its cover any more. */
function forgetCover(id, names) { if (names.includes(S.projects[id]?.cover)) delete S.projects[id].cover; }

/** Pictures left the open project: read it again, without them on screen. */
async function gone(names) {
  if (S.current) painted.set(S.current, marks);
  if (names.includes(S.current)) S.current = null;
  if (names.includes(V.one)) V.one = null;
  await loadPictures();
  save();
  arrive();
}

async function star(p, on) {
  const kind = p.video ? "video" : "image";
  await api("POST", `v1/${kind}s/${on ? "star" : "unstar"}`, { [`${kind}_names`]: [p.name] });
  p.used = on;
  const now = byName(p.name);      // the list may have been read again since
  if (now) now.used = on;
  inOrder(pics);
}
/** Mark one as kept: the next steps go on with those, and "Select the ones I didn't keep" leaves them alone. */
function keep(p, on) {
  lastKept = on ? p.name : null;
  perform(async () => { await star(p, on); }, async () => { await star(p, !on); }, inTurn);
}
/** What you build on or download is kept without asking. */
function keepUsed(list) {
  // One from another project isn't among `pics`, but is kept all the same.
  for (const p of list.map((x) => byName(x?.name) || x)) if (p && !p.used) star(p, true).then(render).catch(fail);
}

function remove(names) {
  const list = names.map(byName).filter(Boolean), before = S.current;
  if (!list.length) return;
  selected = [];
  const from = project;
  perform(async () => {
    await moveTo(await board(BIN), list);
    forgetCover(from, names);
    await gone(names);
    toast(list.length === 1 ? "Moved to the bin" : `${list.length} moved to the bin`, true);
  }, async () => {
    await moveTo(from, list);
    await loadPictures();
    if (names.includes(before)) work(before);
    save();
  }, inTurn);
}

/** What a picture is called when it is downloaded. The engine's own name for it is that long id. */
const fileName = (p) => `golem-studio-${p.at.slice(0, 10)}-${p.name.slice(0, 8)}.${p.name.split(".").pop()}`;

async function download(list) {
  if (list.length > 1) toast(`Downloading ${list.length}. Your browser may ask to allow it.`);
  try {
    for (const p of list) {
      // Fetched first, because the engine's own answer would name the file by its long id.
      const r = await fetch(p.url);
      if (!r.ok) throw new Error("That one couldn't be downloaded.");
      const href = URL.createObjectURL(await r.blob());
      const a = el("a", { href, download: fileName(p) });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
    }
    if (list.length === 1) keepUsed(list);      // a whole set may be downloaded only to look at
  } catch (e) { fail(e); }
}

async function addFiles(files) {
  const list = [...files], solid3D = list.find((f) => /\.gl(b|tf)$/i.test(f.name));
  if (!list.length) return;
  if (solid3D && project && weapon()) { if (!begun("high")) await note("ownModel", V.tool); await high.addFile(solid3D); return; }
  if (!project) { toast("Open a project first, then drop it there"); return; }
  toast(list.length === 1 ? "Adding the picture…" : `Adding ${list.length} pictures…`);
  const to = project;
  let added = null;
  try {
    for (const f of list) added = known(await upload(f, to));
    await loadPictures();
  } catch (e) { fail(e); }
  if (!added || project !== to) return;
  hush();
  save();
  if (stageNow().id !== "pictures") { toast(list.length === 1 ? "The picture is in the row below" : `${list.length} pictures are in the row below`); render(); return; }
  // One is ready to be edited. With more there is something to choose first.
  go(list.length === 1 ? { tool: "change", one: null, batch: null, on: added.name } : { tool: "new", one: null, batch: null });
}

/** Bring in a copy of another task's picture, such as the character's that holds this weapon. */
async function takeOne() {
  const to = project, got = await pickPicture("Take which picture?");
  if (!got || project !== to || byName(got.name)) return;
  try {
    const r = await fetch(got.url);
    if (!r.ok) throw new Error("That picture couldn't be read.");
    const blob = await r.blob();
    if (project === to) await addFiles([new File([blob], "picture", { type: blob.type })]);
  } catch (e) { fail(e); }
}
/** What a weapon or prop can also start from. */
const otherStarts = () => (weapon() ? [tasks.length > 1 ? button("Take one from another task", takeOne) : null, button("I already have a 3D model", bringModel, { title: "Goes to High poly, where you bring in the file" })] : null);

const filePicker = (label, take, many = false, kind = "file") => el("label", { class: kind }, label,
  el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: many, "aria-label": label, onchange: (e) => { const f = [...e.target.files]; e.target.value = ""; take(f); } }));

// --- starting something -----------------------------------------------------------------------------

/** The helper's words as edited beside batch `id`. They count only there, so no other request picks them up. */
const editedCaption = (id) => (id && extra.captionOf === id ? extra.caption : "");

/** Whether a change is to a face. A weapon or prop has none. */
const onFace = () => S.opt.face && !weapon();
/** The lists that make the tries of a new picture differ (variety.js). */
const newKind = () => (weapon() ? (copying() ? "objectClose" : "object") : copying() ? "close" : "new");
/** The starting words of a style: as they come, and as the person left them. Those for weapons and props are kept apart. */
const usualWords = (style = S.style) => (weapon() ? OBJECT_STYLES[style] : STYLES[style].words);
const wordsKey = (style = S.style) => (weapon() ? `object ${style}` : style);
const startingWords = () => S.words[wordsKey()] ?? usualWords();

/** The settings for the tool that's open, as its recipe wants them. The mask is added when it starts. */
function settings(tool = V.tool) {
  const { opt } = S, p = current(), caption = editedCaption(V.batch).trim();
  if (tool === "change") {
    const face = onFace(), kind = face ? "face" : "part";
    return { kind, vary: Math.min(opt.vary[kind], mostVariety(kind)), picture: p, prompt: S.ask.change, face, best: opt.best, amount: redrawn()[0] / 100, blank: !face && redrawn()[0] > 40, helper: opt.helper, caption: face ? "" : caption, like: extra.like, bigger: !!p && opt.big && small(p) };
  }
  if (tool === "new") {
    const kind = newKind();
    return { kind, vary: opt.vary[kind], words: startingWords(), prompt: copying() ? S.ask.like : S.ask.new, engine: opt.engine, shape: opt.shape, helper: opt.helper, caption, picture: reference(), take: opt.take, strength: opt.strength };
  }
  if (tool === "angle") {
    return { prompt: S.ask.angle[opt.angle] ?? ANGLES[opt.angle].request, shape: opt.angleShape, helper: opt.angleHelper, caption, pictures: [p, ...extra.more].filter(Boolean) };
  }
  if (tool === "views") return views.settings();
  if (tool === "move") return { prompt: S.ask.move, size: opt.clip, picture: p };
  return { picture: shown(), prompt: "" };       // big
}

const needs = (tool) => RECIPES[tool].needs(settings(tool));

async function start(tool, over = {}) {
  if (sending) return;
  const on = project, open = [V.tool, V.step, V.batch, S.current].join("|"), run = views.running();
  const s = { ...settings(tool), ...over }, r = RECIPES[tool], from = s.picture || s.madeFrom || s.pictures?.[0] || null;
  message = "";
  let area = null;
  const strokes = s.marks || marks;
  if (tool === "change") {
    area = eye.covered(strokes, ratioOf(from));
    if (!area) message = "Paint over what you want to change first.";
    else if (!s.prompt.trim()) message = "Say what should change first.";
  } else if ("prompt" in s && tool !== "big" && !(tool === "new" && copying()) && !s.prompt.trim()) message = "Say what you want first.";
  if (message) { drawSide(); $("want")?.focus(); return; }
  if (models.missing(r.needs(s)).length) { models.open(); return; }
  sending = true;
  drawSide();
  try {
    let mask = null;
    if (area) {
      s.size = s.bigger ? bigSize(from.width, from.height) : { w: from.width, h: from.height };
      s.box = cutFor(area.map((v) => v * s.size.w), s.size.w, s.size.h, s.blank);
      mask = (await upload(await eye.maskFile(strokes, s.box, s.size.w), "", "mask")).image_name;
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
    const queued = await api("POST", "v1/queue/default/enqueue_batch", batchFor(tool, s, installed, on, seeds, {
      batch: id, source, ...(keepsShape ? { root: rootOf(source) } : {}), ...(near ? { near } : {}), ask: s.prompt, ...(s.step ? { step: s.step } : {}),
      ...(tool === "new" ? { style: S.style, words: s.words, shape: s.shape, engine: s.engine, vary: s.vary, ...(s.picture ? { ref: s.picture.name, take: s.take } : {}) } : {}),
    }));
    S.batches.unshift({ id, project: on, recipe: tool, source, near, mask, ask: s.prompt, step: s.step, invoke: queued.batch.batch_id, items: queued.item_ids.sort((a, b) => a - b).map((n) => ({ id: n })) });
    S.batches.length = Math.min(S.batches.length, 40);
    if (s.caption) extra.captionOf = id;     // the new tries were made with the edited words, so they stay in use there
    save();
    sending = false;
    keepUsed([from, s.like, ...(s.pictures || [])]);
    // Sending takes a moment. Someone who moved on meanwhile stays where they are, and finds the tries where they belong.
    const here = project === on && open === [V.tool, V.step, V.batch, S.current].join("|");
    if (s.step && (tool === "views" || !here)) views.record(on, run, s.step, id, tool === "views");
    if (here) { if (tool === "views") views.show(s.step, { open: false }); else go({ batch: id, one: null }); }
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
  if (/ConnectionError|Max retries|Failed to resolve|Read timed out|Download interrupted/i.test(text)) return "The download didn't work. Check that the machine is online, then try again.";
  // The engine can answer with a whole trace; its last line says what went wrong.
  return item.error_message?.trim().split("\n").at(-1).slice(0, 300) || item.error_type || "The engine gave no reason. The log in the Golem Studio app may say more.";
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
    let shared = null;
    if (theirs) {
      const base = fresh();
      const { current: here, ref, arranged } = S;
      S = { ...base, ...theirs, ask: { ...base.ask, ...theirs.ask }, opt: { ...base.opt, ...theirs.opt }, home: { ...base.home, ...theirs.home } };
      if (S.arranged !== arranged) forget(onHome);              // names changed there: undoing ours could mix them up
      if (!Object.values(S.projects).some((p) => p.ask)) shared = S.ask;
      if (loaded) Object.assign(S, { current: here, ref, ask: askOf(project) });      // what another browser has on screen is its own business
      S.opt.vary = { ...base.opt.vary, ...S.opt.vary };
      if (!STYLES[S.style]) S.style = base.style;
      if (!LOOKS[S.look]) S.look = base.look;
      if (!ANGLES[S.opt.angle]) S.opt.angle = base.opt.angle;
    }
    if (theirs || !tasks.length) await loadTasks();
    if (shared) {
      // Up to 0.11.0 all tasks shared one set of words. They were most likely meant for the one opened last; up to
      // 0.8.6 there was only the first.
      const id = Object.entries(S.projects).sort(([, a], [, b]) => (b.opened || 0) - (a.opened || 0))[0]?.[0] || firstTask();
      S.projects[id] = { ...S.projects[id], ask: withoutOld(shared) };
      if (loaded) S.ask = askOf(project);
    }
    if (project ? !task(project) : folder && !tasksOf(folder).length) visit(null);        // deleted or renamed, or an old bookmark
    if (project && !loaded) takeUp(project);
    remembered = true;
    const news = await lookAtQueue();
    if (!models.known() || models.anyComing() || models.isOpen()) await models.refresh();
    if (!project) {
      if (news) save();
      if (!home || news || theirs) { await loadHome(); render(); }
    } else if (!loaded || news || theirs) {
      const first = !loaded;
      await loadPictures();
      if (news) { save(); opened(); }
      await learn(S.current);
      if (first && loaded) land();
      arrive();
    }
    await tidy();
    const left = waiting().length;
    $("status").textContent = [left ? `${left} being drawn` : "", models.anyComing() ? "downloading models" : ""].filter(Boolean).join(" · ");
    // Redraw the tries only when something about them changed, so nothing loses its focus.
    const state = JSON.stringify([[...jobs], [...previews.values()].map((p) => [p.item_id, p.revision, p.percentage, p.message])]);
    if (state !== drawn && loaded) { drawn = state; if (batchNow() && !V.one) drawStage(); drawBar(); tellUnderWay(); }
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
  if (V.tool === "views") { if (V.batch && b?.items.length === 1 && byName(b.items[0].name)) views.adopt(b.items[0].name, b.step); else views.landed(); return; }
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
  const { past, future } = steps(), now = task(project);
  for (const id of ["back", "which", "task-new"]) $(id).hidden = !project;
  for (const id of ["undo", "redo"]) $(id).hidden = !project && !past.length && !future.length;
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  $("inside").hidden = !now || alone(now);
  $("home").hidden = !!project;
  $("col").hidden = !project;
  document.title = [now && fullName(now), folder, into && "New task", "Golem Studio"].filter(Boolean).join(" · ");
  if (!project) {
    document.body.classList.remove("full");
    if (into) {
      // The same element for as long as it's open, or what's typed would be gone with every look at the engine.
      if (remembered) creating ??= createIn(into);
      if (!creating || $("home").firstChild !== creating) fill($("home"), creating);
      return;
    }
    drawHome(home, { look: S.look, tips: S.home.tips, folder, grouping }, { open: openProject, options: optionsOf.project, create: newProject, group,
      openTask: (t) => visit(t.id), taskOptions: optionsOf.task, createTask: () => newTask(folder),
      tipsOff: () => { S.home.tips = false; save(); render(); toast("Settings turns them on again"); } });
    return;
  }
  fill($("inside"), now?.project);
  fill($("which"), taskList(project));
  if (!loaded) { for (const id of ["stages", "tools", "side", "under", "bar", "strip"]) fill($(id)); $("behind").hidden = true; fill($("stage"), el("div", { class: "empty" }, el("p", {}, "Starting…"))); return; }
  drawSteps(); drawStage(); drawSide(); drawStrip(); drawBar();
}

/** The name of the one picture on screen. None while tries or a new picture's settings are there. */
const onScreen = () => V.one || (V.batch || V.tool === "new" || V.tool === "body" || V.tool === "prop" || (V.tool === "views" && !V.open && !views.atRefs()) ? null : S.current);

// --- how far a task is ------------------------------------------------------------------------------------
//
// It's read from what is in the task, so one made before there were stages opens where its work is. Three things can't be
// read from that and are kept with the task: `edited`, that its picture is the way it should be, `ownViews`, that
// the person brings the pictures of the plain body instead of having them drawn, and `ownModel`, the same for a weapon's 3D model.

const own = () => S.projects[project] || {};
const begun = (id) => ({ views: views.begun(), plain: views.begun("plain"), body: shape.begun() || !!own().ownViews, high: high.begun() || !!own().ownModel, move: pics.some((p) => p.video) })[id] || false;
/** Whether a picture was made in Turnaround or Body reference. Those aren't pictures to choose from or to edit in the first stage. */
const ofViews = (p) => { const made = madeAs(p.name); return !!(made?.step || madeAs(made?.root)?.step); };
/** A kept picture, or one the person added themselves. */
const counts = (p) => isImage(p) && (p.used || p.mine) && !ofViews(p);
const kept = () => pics.filter(counts);
/** For each step of a stage, whether it's done. */
const stepsDone = { pictures: () => [kept().length > 0, !!own().edited || begun("views") || begun("body")], views: () => views.progress("views"), plain: () => views.progress("plain"), body: () => shape.progress(), high: () => high.progress(), move: () => [] };
const isDone = (id) => { const all = stepsDone[id](); return all.length > 0 && all.every(Boolean); };
const isOpen = (s) => !s.after || isDone(s.after) || begun(s.id);
const stageNow = () => (V.tool === "views" ? stageOf(views.stage()) : stages().find((s) => s.tools.includes(V.tool)));
/** What a stage that isn't open yet waits for. */
const waitsFor = (s) => (s.after !== "pictures" ? `Finish the ${stageOf(s.after).name.toLowerCase()} first. Still to do: ${views.left(s.after).join(", ")}.` : !kept().length ? "Keep a picture first."
  : "Finish the concept art first: edit your picture, or press “No changes needed”.");

/** The picture the next steps go on with. */
function design() {
  const fits = (p) => (isImage(p) && !ofViews(p) ? p : null);
  return fits(byName(V.one)) || fits(current()) || fits(byName(views.character())) || kept()[0] || pics.find(fits) || null;
}
/** Remember something about the open task, in a way that can be undone. `home`: the tool it belongs to, to go back to on Undo. */
function note(key, tool) {
  const id = project, put = (v) => { S.projects[id] = { ...S.projects[id], [key]: v }; save(); };
  return perform(async () => put(true), async () => { put(false); if (project === id) pickTool(tool); });
}

/** Where a task opens: where its work is. */
function land() {
  if (weapon() && (begun("high") || (own().high && isOpen(stageOf("high"))))) high.enter();
  else if (shape.begun()) shape.enter();
  else if (begun("views") || own().edited) views.enter(design()?.name);
  else if (kept().length) { V.tool = "change"; work(design().name); }
  trail = [];
}

/** Go to a tool, with the picture on screen if it can use that. */
function pickTool(tool) {
  if (tool === "views") { views.enter(design()?.name); return; }
  if (tool === "body") { shape.enter(); return; }
  if (tool === "prop") { high.enter(); return; }
  const on = tool === "new" ? undefined : design()?.name;
  go({ tool, one: null, batch: null, on }, !!on && on === V.one && !!view);
}
const pickStage = (s) => (s.tools[0] === "views" ? views.enter(design()?.name, s.id) : pickTool(s.id === "pictures" && kept().length ? "change" : s.tools[0]));

/** From the kept pictures on to editing one: the one kept last, or the one that was open. */
const editKept = () => { const p = [byName(lastKept), current()].find((x) => x && counts(x)) || kept()[0]; go({ tool: "change", one: null, batch: null, on: p.name }); };
/** The picture is the way it should be: on to Turnaround with it, unless that already has one. */
function editingDone() {
  const p = design();
  keepUsed([p]);
  if (!own().edited) note("edited", "change");
  if (begun("views")) views.enter(); else views.choose(p.name);
}
/** For someone who has pictures of the plain body already. */
function bringViews() {
  if (!own().ownViews) note("ownViews", "views");
  shape.enter();
}

/** For someone who has a 3D model of the weapon or prop already: to where it's brought in. */
function bringModel() {
  if (!begun("high")) note("ownModel", V.tool);
  high.enter("first");
}

/** The stage where the 3D body's pictures come from: the body reference, or the turnaround while that isn't done. */
const drawnIn = () => stageOf(isOpen(stageOf("plain")) ? "plain" : "views");

/** One step back from here: what that is called, and how to get there. Null at the very beginning. */
function behind() {
  const here = { new: "your pictures", change: "Edit", angle: "Another angle", move: "Make it move", views: views.stepName(), body: shape.stepName(), prop: high.stepName() }[V.tool];
  const to = (name, act) => ({ name, act });
  if (V.one && V.batch && batchNow()?.items.length > 1) return to("the tries", () => go({ one: null }, true));
  if (V.one || V.batch) return to(here, () => go({ one: null, batch: null }, V.tool === "views"));
  if (V.tool === "new") return null;
  if (V.tool === "change") return to("Make or add", () => pickTool("new"));
  if (V.tool === "angle") return to("Front view", () => views.show("front"));
  if (V.tool === "views") return views.behind() || to("Edit", () => pickTool("change"));
  const on = (s) => to(s.name, () => pickStage(s));
  if (V.tool === "body") return shape.behind() || on(drawnIn());
  if (V.tool === "prop") return high.behind() || on(stageOf(isOpen(stageOf("views")) ? "views" : "pictures"));
  return isOpen(stageOf("body")) ? on(stageOf("body")) : to("Edit", () => pickTool("change"));
}

/** A step in the row under the stages. */
const stepButton = ({ name, about: text, thumb: pic, done, now, disabled }, i, act) => button([pic ? el("img", { src: pic, alt: "" }) : el("i", {}, i + 1), el("span", {}, name, el("small", {}, text)), done ? el("b", { "aria-label": "Done" }, "✓") : null],
  act, { class: "step", disabled, "aria-pressed": String(now), "aria-label": name });

function drawSteps() {
  const at = stageNow(), back = behind();
  $("stages").style.setProperty("--n", stages().length);
  fill($("stages"), stages().map((s, i) => {
    const open = isOpen(s) || s === at, all = stepsDone[s.id](), done = isDone(s.id), says = open ? null : explains(waitsFor(s));
    return button([el("i", { "aria-hidden": "true" }, done ? "✓" : i + 1), el("span", {}, el("strong", {}, s.name), el("small", {}, !all.length ? "Video clips" : done ? "Done" : `${all.filter(Boolean).length} of ${all.length} done`))],
      open ? () => pickStage(s) : says.onfocus, { class: done ? "ok" : null, "aria-current": s === at ? "step" : null, "aria-label": s.name, ...(open ? { title: s.about } : { "aria-disabled": "true", ...says }) });
  }));
  $("tools").hidden = V.tool === "move";
  fill($("tools"), { pictures: pictureSteps, views: () => views.steps("views"), plain: () => views.steps("plain"), body: shape.steps, high: high.steps, move: () => null }[at.id]());
  $("behind").hidden = !back;
  if (back) { $("behind").textContent = `← Back to ${back.name}`; goBehind = back.act; }
}
let goBehind = null;
function pictureSteps() {
  const done = stepsDone.pictures(), p = kept().find((x) => x === current()) || kept()[0];
  return PICTURE_STEPS.map(([tool, name, text], i) => stepButton({ name, about: text, thumb: i ? null : p?.thumb, done: done[i], now: V.tool === tool, disabled: tool === "change" && !done[0] && V.tool !== tool }, i, () => pickTool(tool)));
}

const lens = () => $("cv") || document.querySelector(".tries canvas");

/** Where a change was made, for the button that zooms in on it. Pictures themselves always start out whole. */
const changedArea = () => about.get(V.one)?.studio?.near || batchNow()?.near || null;

const painting = () => (V.tool === "change" || views.paints()) && !V.one && !V.batch && !!current();
const sourceOf = (name) => byName(about.get(name)?.studio?.source) || null;
const canCompare = () => isImage(shown()) && V.one && about.get(V.one)?.studio?.root && sourceOf(V.one);

function drawStage() {
  const stage = $("stage"), p = shown(), b = batchNow();
  if (shaping()) {
    // The 3D view stays the same element: taking it out and in again would end a pull halfway.
    const now = solid().stage(), moves = solid().under();
    stage.className = "shaping";
    delete stage.dataset.clip;
    if (stage.firstChild !== now || stage.childNodes.length > 1) fill(stage, now);
    if (!moves || $("under").firstChild !== moves) fill($("under"), moves);
    document.body.classList.remove("full");
    return;
  }
  stage.className = painting() ? mode : choosing() ? "choosing" : V.tool === "views" && !V.one && !V.batch ? views.cursor() : "hand";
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
    (V.one || b) && changedArea() ? button("What changed", () => { view = changedArea(); frames(); }, { title: "Zoom in on the part that was redrawn" }) : null,
    V.tool === "views" && V.open && !V.one && !V.batch ? views.zoomButton() : null,
    button(V.one || b ? "Whole picture" : "Fit", fit), button(full ? "✕ Leave full screen" : "Full screen", fullScreen, { "aria-pressed": String(full) }));

  if (V.tool === "views" && !V.one && V.step === "done") {
    fill(stage, views.done());
  } else if (b && !V.one && !b.items.length) {
    fill(stage, el("div", { class: "empty" }, el("p", { class: "dim" }, "The tries appear here")));
  } else if (b && !V.one) {
    fill(stage, el("div", { class: "tries", style: `grid-template-columns:repeat(${Math.ceil(Math.sqrt(b.items.length))},minmax(0,1fr))` }, b.items.map((i, n) => tryTile(b, i, n))), b.items.some((i) => byName(i.name)) ? zoomer() : null);
  } else if (choosing()) {
    const list = toChoose(), row = list.map((q) => ({ pics: [q], batch: null })), edits = madeFrom(pics, madeAs), top = stage.querySelector(".gallery")?.scrollTop || 0;
    fill(stage, list.length ? el("div", { class: `gallery${selected.length ? " picking" : ""}` }, row.map((t) => el("div", { class: "choice" }, thumb(t, row, { edits: edits.get(t.pics[0].name) }),
      t.pics[0].mine && !t.pics[0].used ? el("span", { class: "dim sm" }, "✓ Added") : keeper(t.pics[0]))), total > pics.length ? button("Older ones", older) : null)
      : el("div", { class: "empty" }, el("h2", {}, "Start with a picture"), el("p", { class: "dim" }, "Describe one on the right, or add one from this computer. You can also drop it here."), weapon() ? el("div", { class: "row" }, filePicker("Add a picture", addFiles, true), otherStarts()) : filePicker("Add a picture", addFiles, true)));
    if (stage.firstChild) stage.firstChild.scrollTop = top;
  } else if (!p) {
    fill(stage, el("div", { class: "empty" }, el("p", {}, "There's no picture to work on yet."), button("Make or add one", () => pickTool("new"), { class: "main" })));
  } else {
    const both = compare && canCompare();
    fill(stage, el("canvas", { id: "cv", "aria-label": "The picture" }),
      both ? [el("canvas", { id: "cvb", class: "after" }), slider(), el("div", { class: "ba" }, "Before on the left, after on the right")] : null,
      painting() ? [el("div", { class: "ring", id: "ring" }), el("div", { class: "lasso", id: "lasso", hidden: true })] : null,
      painting() && (finding || !marks.some((s) => !s.e)) ? el("div", { class: "say", role: "status" }, finding ? "Finding its edges…" : mode === "pick" ? "Drag a loose box around a piece, or click on it" : "Paint over what you want to change") : null,
      zoomer(), V.tool === "views" && !V.one ? (V.open ? views.extras() : null) : el("div", { class: "keeping" }, keeper(p), tip(KEEPING)), el("div", { class: "size" }, `${p.width} × ${p.height}`));
  }
  drawUnder();
  document.body.classList.toggle("full", full && !!stage.querySelector(".zoom"));
  frames();
}

function example(id, kind = "") {
  // The examples ship with the page; a style without one yet just shows its name.
  return el("img", { src: `styles/${id}.jpg`, alt: "", class: kind, onerror: (e) => { e.target.hidden = true; } });
}

/** Whether the pictures to choose from are on the stage. */
const choosing = () => V.tool === "new" && !V.one && !V.batch;
/** The pictures to choose from, newest first. An edit that wasn't kept is with the picture it was made from, and a view of Turnaround in that stage. */
function toChoose() {
  const { own: single, sets } = topRow(pics.filter((p) => isImage(p) && !ofViews(p)), madeAs);
  return [...single, ...sets].flatMap((t) => t.pics).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
const KEEPING = "The ones you keep go on to the next steps: you can edit them, and use them as references in Turnaround. Cleaning up leaves them alone. Pictures you build on or download are kept by themselves.";
/** Keep, on the picture itself. `name`: which one, among others. */
const keeper = (p, name = "") => button(p.used ? "✓ Kept" : "Keep", () => keep(p, !p.used), { class: "keeps", "aria-pressed": String(!!p.used), ...(name ? { "aria-label": `Keep ${name}` } : {}), title: KEEPING });

function tryTile(b, i, n) {
  const p = byName(i.name), inViews = V.tool === "views";
  if (p) return el("div", {}, button(el("canvas", { "data-name": p.name }), () => { if (moved) return; if (inViews) views.adopt(p.name, b.step); else go({ one: p.name }, true); }, { class: "open", "aria-label": `Open try ${n + 1}` }),
    inViews || p.video ? null : keeper(p, `try ${n + 1}`));
  if (i.error) return el("div", {}, el("div", { class: "words sm", role: "alert" }, el("strong", {}, "This one failed"), el("span", {}, i.error)));
  if (i.name || i.over) return el("div", {}, el("div", { class: "words dim" }, i.name ? "Not here any more" : "Cancelled"));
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
    const set = (m) => () => { if (m === "pick" && !S.picker) { askForPicker(); return; } mode = m; drawStage(); };
    fill(under, [["pick", "Pick a piece"], ["paint", "Paint"], ["unpaint", "Unpaint"], ["hand", "Move around"]].map(([m, name]) => button(name, set(m), { "aria-pressed": String(mode === m) })),
      mode === "pick" ? [button("Smaller", () => otherGuess(-1), { disabled: !!finding || !(lastPick()?.at > 0), title: "A smaller part of what you picked" }),
        button("Bigger", () => otherGuess(1), { disabled: !!finding || !(lastPick()?.at < lastPick()?.guesses.length - 1), title: "More of what you picked" }),
        tip("Drag a loose box around something, or click it. If it took too much, click a painted spot to leave that out, or press Smaller. Paint and Unpaint work on it too.")]
        : el("label", { class: "row" }, "Size", el("input", { type: "range", min: 3, max: 90, value: brush, oninput: (e) => { brush = +e.target.value; } })),
      button("Clear", () => paint([]), { disabled: !marks.length }));
  } else if (V.one && isImage(p)) {
    const all = tries();
    fill(under, all.length > 1 ? [button("← Previous", () => flip(-1)), button("Next →", () => flip(1))] : null,
      canCompare() ? [button("Before and after", () => { compare = !compare; drawStage(); }, { "aria-pressed": String(compare) }), holder()] : null,
      full ? button("Download", () => download([p])) : null,
      full ? [all.length > 1 ? button("All of them", allTries) : null, button("Delete", () => remove([p.name]))] : null, V.tool === "new" ? goOn() : null);
  } else fill(under, V.tool === "new" && pics.length ? goOn() : null);
}

/** From choosing pictures to editing one. */
function goOn() {
  const n = kept().length;
  return [el("span", { class: "sp" }), helped(el("span", { class: "dim" }, n ? `${n} kept` : "Keep at least one to go on"), KEEPING), button("Done", editKept, { class: "main", disabled: !n, title: "On to Edit, with the pictures you kept" })];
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
    const p = shown(), at = view, cv = $("cv");
    const put = (canvas, pic, more = {}) => eye.draw(canvas, at, { ratio: ratioOf(pic), low: eye.picture(pic.thumb, frames), img: eye.picture(pic.url, frames), ...more });
    if (cv && p) {
      const before = V.one && sourceOf(V.one), held = $("stage").dataset.before === "1";
      put(cv, before && canCompare() && (compare || held) ? before : p, { marks: painting() ? marks : null, through: views.through() });
      if (V.tool === "views") views.frame(cv);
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
  if (theSet(id)) openSet(id, true);
}

// Painting: every stroke can be undone.
function paint(next) {
  const before = marks;
  const on = S.current;
  perform(async () => { setMarks(on, next); }, async () => { setMarks(on, before); });
}

// Picking a piece: the engine finds its edges from a loose box around it, or from a click on it.

/** Run the step that finds a piece. Gives { img, best }: its guesses, one in each colour, and the one to start with. */
async function findPiece(name, cut, where) {
  const { item_ids: [id] } = await api("POST", "v1/queue/default/enqueue_batch", pickFor(name, cut, where));
  for (;;) {
    await new Promise((r) => setTimeout(r, 350));
    const [now] = await api("POST", "v1/queue/default/item_summaries_by_ids", { item_ids: [id] });
    if (now && (now.status === "pending" || now.status === "in_progress")) continue;
    const done = await api("GET", `v1/queue/default/i/${id}`), names = {};
    let best = 0;
    for (const [node, out] of Object.entries(done.session.results || {})) {
      const id = done.session.prepared_source_mapping[node];
      if (out.image) names[id] = out.image.image_name;
      if (id === "find") best = out.best ?? 0;
    }
    try {
      if (done.status === "failed") throw new Error(whyItFailed(done));
      if (!names.find) throw new Error("Looking for the piece was cancelled.");
      const img = new Image();
      img.src = `/api/v1/images/i/${encodeURIComponent(names.find)}/full`;
      await img.decode();
      return { img, best };
    } finally { for (const n of Object.values(names)) litter.add(n); }      // only now: tidy() may run while the mask is loading
  }
}

/** The last thing painted, if that's a picked piece: the one that Smaller, Bigger and "leave this out" work on. */
const lastPick = () => (marks.at(-1)?.guesses ? marks.at(-1) : null);

/** Paint the piece in `area` ([left, top, right, bottom]), or the one at `area` ([x, y]) as far as it can be seen now. */
function pickPiece(area) {
  const { width: W, height: H } = current(), cv = $("cv"), whole = area.length === 4, last = lastPick();
  const inside = (v, most) => Math.max(0, Math.min(most, Math.round(v)));
  // A click on the piece that was just picked: the same again, without that spot.
  if (!whole && last && eye.covers(last, area)) {
    const { cut, box, points } = last.asked;
    return seek(cut, { box, points: [...points, { x: inside(area[0] * W, W) - cut.x_min, y: inside(area[1] * W, H) - cut.y_min, keep: false }] }, last);
  }
  const [l, t, r, b] = whole ? area : [cv.at.x, cv.at.y, cv.at.x + cv.clientWidth / cv.at.k, cv.at.y + cv.clientHeight / cv.at.k];
  // Some of what's around a box helps to tell the piece from it.
  const room = whole ? Math.max(r - l, b - t) * 0.3 : 0;
  const cut = { x_min: inside((l - room) * W, W), y_min: inside((t - room) * W, H), x_max: inside((r + room) * W, W), y_max: inside((b + room) * W, H) };
  const x = (v) => inside(v * W, W) - cut.x_min, y = (v) => inside(v * W, H) - cut.y_min;
  if (cut.x_max - cut.x_min < 8 || cut.y_max - cut.y_min < 8) return null;
  return seek(cut, whole ? { box: { x_min: x(l), y_min: y(t), x_max: x(r), y_max: y(b) }, points: [] } : { box: null, points: [{ x: x(area[0]), y: y(area[1]), keep: true }] });
}

/** Look for a piece and paint it, in the place of `old` if it's another go at that one. */
async function seek(cut, asked, old = null) {
  const on = S.current, W = current().width;
  finding += 1;
  drawStage();
  try {
    const { img, best } = await findPiece(on, cut, asked), guesses = [];
    let at = 0;
    for (const i of [0, 1, 2]) {
      const one = eye.piece(img, cut, W, i);
      // Two that are nearly the same count as one, so each press of Smaller or Bigger shows something else.
      if (one && !(guesses.length && one.n < guesses.at(-1).n * 1.05)) guesses.push(one);
      if (i <= best) at = Math.max(0, guesses.length - 1);
    }
    const before = strokesOn(on);
    if (!guesses.length) toast(old ? "Nothing is left without that spot." : "Couldn't find a piece there. Try a box around it.");
    else {
      const found = { ...guesses[at], guesses, at, asked: { cut, ...asked } }, after = old && before.includes(old) ? before.map((s) => (s === old ? found : s)) : [...before, found];
      perform(async () => { setMarks(on, after); }, async () => { setMarks(on, before); });
    }
  } catch (e) { fail(e); }
  finding -= 1;
  drawStage();
  look();
}

/** Another of the guesses for the last pick: `by` is -1 for a smaller one, 1 for a bigger one. */
function otherGuess(by) {
  const p = lastPick(), at = p.at + by;
  paint([...marks.slice(0, -1), { ...p, ...p.guesses[at], at }]);
}

/** The picker's download while it runs: { files: bytes and size of each file }. */
let fetching = null;

/** Get the picker's model by looking for a piece once. It goes on when its window is closed. */
async function fetchPicker(p) {
  const files = new Map(), side = Math.min(64, p.width, p.height);
  fetching = { files };
  showFetching();
  const stop = downloads((d) => {
    if (!d.source.includes(PICKER.repo)) return;
    files.set(d.source, [Math.min(d.current_bytes, d.total_bytes || d.current_bytes), d.total_bytes]);      // small text files arrive packed, so they can go past their size
    showFetching();
  });
  try {
    await findPiece(p.name, { x_min: 0, y_min: 0, x_max: side, y_max: side }, { points: [{ x: side >> 1, y: side >> 1, keep: true }] });
    fetching = null;
    S.picker = true;
    save();
    mode = "pick";
    if ($("dialog").open && $("fetching")) $("dialog").close();
    toast("Pick a piece is ready");
    render();
  } catch (e) {
    fetching = null;
    if ($("dialog").open && $("fetching")) askForPicker(e.message); else fail(e);
  } finally { stop(); }
}

/** How far that download is, in its window if that's open. */
function showFetching() {
  const at = $("fetching");
  if (!at || !fetching) return;
  const sum = (i) => [...fetching.files.values()].reduce((n, f) => n + f[i], 0);
  const have = sum(0), all = Math.max(sum(1), PICKER.gb * 1e9), whole = have && sum(1) >= PICKER.gb * 0.9e9 && have >= sum(1);
  fill(at, el("progress", { max: 1, value: have ? have / all : undefined, "aria-label": PICKER.name }),
    el("p", {}, whole ? "Downloaded. Getting it ready…" : have ? `${gb(have / 1e9)} of ${gb(all / 1e9)}` : "Starting. If a picture is being drawn, that finishes first."),
    el("p", { class: "dim" }, "You can close this; it carries on. New pictures wait until it's done."));
}

/** The first time: say what it downloads, and get it only after a yes. */
function askForPicker(trouble = "") {
  const p = current();
  dialog("Pick a piece", el("p", {}, "Drag a loose box around something, or click on it, and it gets painted along its own edges. No steady hand needed."),
    el("p", { class: "dim" }, `It needs one more model, ${PICKER.name}. It's downloaded once and stays on the machine Golem Studio runs on.`),
    trouble ? el("p", { role: "alert" }, trouble) : null,
    fetching ? el("div", { class: "stack", id: "fetching" })
      : el("div", { class: "row" }, button(`Download it (${gb(PICKER.gb)})`, () => { const going = fetchPicker(p); askForPicker(); return going; }, { class: "main" })));
  showFetching();
}

// --- the panel on the right -----------------------------------------------------------------------------

/** What makes an element say `text` while the pointer or the keyboard is on it. */
function explains(text) {
  const hide = () => { $("tip").hidden = true; };
  const show = (e) => {
    const t = $("tip"), at = e.currentTarget.getBoundingClientRect();
    t.textContent = text;
    t.hidden = false;
    t.style.left = Math.max(8, Math.min(at.left - 20, innerWidth - t.offsetWidth - 8)) + "px";
    t.style.top = (at.bottom + t.offsetHeight + 14 > innerHeight ? at.top - t.offsetHeight - 6 : at.bottom + 6) + "px";
  };
  return { onpointerenter: show, onfocus: show, onpointerleave: hide, onblur: hide };
}
/** A small question mark that explains the thing beside it. */
function tip(text) {
  const says = explains(text);
  return button("?", (e) => { e.preventDefault(); says.onfocus(e); }, { class: "tip", "aria-label": text, ...says });
}
const helped = (title, help) => (help ? el("div", { class: "row helped" }, title, tip(help)) : title);

function choices(name, title, options, value, onpick, help = "") {
  return el("fieldset", { "aria-label": title }, title ? el("legend", {}, helped(title, help)) : null, el("div", { class: "choices" }, options.map(([v, label]) => el("label", {},
    el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onpick(v) }), el("span", {}, label)))));
}
const set = (key, redraw = true) => (v) => { S.opt[key] = v; save(); if (redraw) drawSide(); };
const tick = (label, checked, onchange) => el("label", { class: "tick" }, el("input", { type: "checkbox", checked, onchange: (e) => onchange(e.target.checked) }), label);
const more = (id, [title, help], ...inside) => el("details", { "data-id": id }, el("summary", {}, title, help ? tip(help) : null), el("div", { class: "stack" }, inside));
function box(label, value, oninput, placeholder = "Say it in your own words", help = "") {
  return el("div", { class: "stack" }, helped(el("label", { htmlFor: "want" }, label), help), el("textarea", { id: "want", value, placeholder, oninput: (e) => { oninput(e.target.value); save(); } }));
}
function seedChoice() {
  const { opt } = S;
  return more("seed", ["Seed", "The same seed with the same settings gives the same result again."], choices("seed", "", [["new", "New each time"], ["keep", "Keep this one"]], opt.keepSeed ? "keep" : "new", (v) => set("keepSeed")(v === "keep")),
    el("input", { type: "number", min: 0, max: MAX_SEED, value: opt.seed, disabled: !opt.keepSeed, "aria-label": "Seed number",
      onchange: (e) => { const n = Math.round(+e.target.value); opt.seed = Number.isFinite(n) ? Math.min(MAX_SEED, Math.max(0, n)) : 0; e.target.value = opt.seed; save(); } }));
}

/** How many results to make at a time, for the tools that make several. */
const howMany = () => Math.max(1, Math.min(MAX_TRIES, Math.round(+S.opt.tries) || 4));

/** About how long `n` results take, from the times measured on an RTX 4090. Loading a model comes on top. */
function aboutHowLong(tool, n) {
  const s = settings(tool), engine = tool === "new" ? newEngine(s) : tool === "change" && s.face ? (s.best ? "best" : "face") : "edit";
  const each = tool === "views" ? Math.round((15 * s.w * s.h) / 2 ** 20) : { moss: 50, flux: 7, krea: 10, face: 20, best: 150, edit: 16 }[engine];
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
      if (!sending && $("go")) $("go").textContent = label(howMany());
    } }));
}

/** How far the slider goes. A face copied from another picture has to stay that face, so its last step is out. When the
 * shape stays, only another finish makes sense, and a touch-up or a face that stays put gets no directions at all. */
function mostVariety(kind) {
  if (kind !== "face" && kind !== "part") return VARIETY[kind].length;
  const amount = redrawn()[0];
  if (amount < 100) return kind === "part" && amount === 70 ? 1 : 0;
  return VARIETY[kind].length - (kind === "face" && extra.like ? 1 : 0);
}

/** What the slider does now, or why it can't be moved. */
function varietySays(kind, vary, caption) {
  if (caption) return "Off: your own words";
  return mostVariety(kind) ? varies(kind, vary) : "Only with “Draw it new”";
}

/** Bring the slider's words and the time up to date without drawing the side again, which would drop the cursor. */
function tellVariety(tool) {
  const { kind, vary, caption } = settings(tool);
  if ($("tries-now")) $("tries-now").textContent = `${howMany()}, ${aboutHowLong(tool, howMany())}`;
  if (!kind || !$("variety")) return;
  $("variety").disabled = !!caption || !mostVariety(kind);
  $("variety-now").textContent = varietySays(kind, vary, caption);
}

/** How different the tries should be from each other, and in what. */
function varietyChoice(tool) {
  const { kind, vary, caption } = settings(tool);
  const help = "How different the tries are from each other. Each gets its own mix of what it says here."
    + (kind === "new" ? " If your request names a pose or a camera angle, it holds them all closer to that." : kind === "object" ? " If your request names a shape or an angle, it holds them all closer to that." : "")
    + (kind === "part" || kind === "face" ? " “Draw it new” under How to redraw it gives it the most room: what keeps its shape can't differ much." : "");
  return el("div", {}, el("div", { class: "ends" }, helped(el("label", { htmlFor: "variety" }, "Variety"), help), el("output", { id: "variety-now" }, varietySays(kind, vary, caption))),
    el("input", { type: "range", id: "variety", min: 0, max: mostVariety(kind) || 1, step: 1, value: vary, disabled: !!caption || !mostVariety(kind), oninput: (e) => {
      S.opt.vary[kind] = +e.target.value;
      save();
      tellVariety(tool);
    } }));
}

/** The way back to the tries of this tool that are still being drawn. */
function underWay(tool) {
  const b = S.batches.find((x) => x.recipe === tool && !x.step && ours(x) && x.id !== V.batch && waiting().some((i) => i.batch === x));
  if (!b) return null;
  const all = b.items.length, left = waiting().filter((i) => i.batch === b).length;
  return button(all > 1 ? `See the tries: ${all - left} of ${all} done` : "See how far it is", () => openSet(b.id));
}
/** Count along without drawing the side again, which would drop the cursor. */
function tellUnderWay() {
  const at = $("under-way");
  if (at) fill(at, underWay(at.dataset.tool));
}

/** The button that starts a tool, with whatever stops it above it. */
function starter(tool, label, first = "") {      // first: what has to be answered before it can start
  const lacking = models.known() ? models.missing(needs(tool)) : [], coming = lacking.some(models.downloading);
  return [
    message ? el("p", { class: "note bad", role: "alert" }, message) : null,
    lacking.length ? el("div", { class: "note" }, el("p", {}, coming ? "Its models are downloading." : `This needs models that aren't here yet: about ${gb(models.sizeOf(lacking))}.`),
      button(coming ? "See the progress" : "Get the models", models.open)) : null,
    button(sending ? "Starting…" : label(howMany()), () => start(tool), { class: tool === "change" ? null : "main", id: "go", title: first, disabled: !!first || sending || !models.known() || lacking.length > 0 }),
    el("div", { id: "under-way", "data-tool": tool }, underWay(tool)),
    RECIPES[tool].count > 1 ? triesChoice(tool, label) : null,
    settings(tool).kind ? varietyChoice(tool) : null,
  ];
}

/** The helper, and its own words once it has written some, so they can be changed. */
function helperBox(on, key) {
  return helped(tick("Fill in the detail for me", on, (v) => { if (!v) extra.caption = ""; set(key)(v); }),
    "A helper turns a short request into a full description. You can read and change what it wrote next to the tries.");
}

function slot(p, label, remove) {
  return el("div", { class: "slot" }, el("img", { src: p.thumb, alt: "" }), el("div", { class: "stack" }, label ? el("span", {}, label) : null, button("Remove", remove)));
}

/** Take what's painted out of the picture, whatever is in the box. A face or a picture to copy from has no part in it. */
const eraseButton = (label) => button([el("span", {}, label), el("small", {}, "Fills it in to match what's around it")],
  () => start("change", { prompt: ERASE_REQUEST, kind: "part", vary: 0, face: false, best: false, amount: 1, blank: true, helper: false, caption: "", like: null }), { class: "two", disabled: sending });

/** At the top of Edit: what says that the picture is ready. */
function readyButton() {
  const made = pics.some((p) => { const m = madeAs(p.name); return m?.recipe === "change" && !m.step; });
  return button(own().edited ? "Go on to Turnaround" : made ? "Done editing" : "No changes needed", editingDone, { class: "main", title: "Goes on to Turnaround with the picture that's open" });
}

function sideChange() {
  const { opt, ask } = S, p = current(), face = onFace();
  return [
    readyButton(),
    keepRow(p),
    box("What should change?", ask.change, (v) => { ask.change = v; extra.caption = ""; }, face ? "A tired smile, one eyebrow raised" : weapon() ? "A round bronze pommel with a green stone" : "A long red coat with a high collar"),
    weapon() ? null : choices("face", "What is it?", [["no", "Clothes, gear, anything else"], ["yes", "A face"]], face ? "yes" : "no", (v) => set("face")(v === "yes")),
    face ? choices("best", "", [["quick", "Quick, about 20 s each"], ["best", "Best quality, about 2½ min each"]], opt.best ? "best" : "quick", (v) => set("best")(v === "best")) : null,
    starter("change", (n) => `Make ${words(n, "try", "tries")}`),
    eraseButton("Erase the painted area"),
    choices("amount", "How to redraw it", REDRAW.map(([v, label]) => [v, label]), redrawn()[0], set("amount"), REDRAW.map(([, label, does]) => `${label}: ${does}`).join("\n")),
    face ? null : helperBox(opt.helper, "helper"),
    small(p) ? helped(tick("Bring the picture to 4K first", opt.big, set("big")), `This one is ${p.width} × ${p.height}. At 4K a small area has room for detail. Adds about 15 seconds.`) : null,
    more("like", ["Copy from another picture", weapon() ? "Such as the handle in an earlier picture." : "Such as the face in an earlier picture, or a piece of clothing. It works best for faces."], extra.like ? slot(extra.like, "Call it “picture 2” in your request", () => { extra.like = null; drawSide(); })
      : button("Choose an area to copy from", async () => { const got = await pickPicture("Copy from which picture?", true); if (got) { extra.like = got; drawSide(); } })),
    seedChoice(),
  ];
}

function sideNew() {
  const { opt, ask } = S, style = STYLES[S.style], ref = reference(), close = copying();
  const kinds = [["moss", "Best quality, about 50 s each"], ["flux", "Quick draft, about 7 s each"]];
  if (S.style === "3d-animated" || opt.engine === "krea") kinds.push(["krea", "Krea look, about 10 s each"]);
  const now = startingWords(), take = TAKE.map(([v, ...x]) => (v === "design" && weapon() ? [v, "Same design", "the same thing, in a new picture."] : [v, ...x])), flux = ref ? opt.take !== "style" : opt.engine === "flux";
  return [
    close ? el("div", {}, "Style: ", el("strong", {}, "same as the reference"))
      : el("div", { class: "styled" }, example(S.style), el("div", { class: "sp" }, el("span", {}, "Style: ", el("strong", {}, style.label))), button("Change", chooseStyle)),
    el("div", { class: "ref", id: "ref" }, helped(el("h3", {}, "Reference picture"), take.map(([, label, does]) => `${label}: ${does}`).join("\n")),
      ref ? [slot(ref, "", () => { S.ref = null; extra.caption = ""; save(); drawSide(); }), choices("take", "", take.map(([v, label]) => [v, label]), opt.take, (v) => { extra.caption = ""; set("take")(v); })]
        : button("Choose a picture", async () => { const got = await pickPicture("Which picture?"); if (got) { S.ref = got.name; away = got; extra.caption = ""; save(); drawSide(); } }),
      ref && opt.take === "style" ? el("div", {}, el("label", { htmlFor: "strength" }, "How strongly"), el("input", { type: "range", id: "strength", min: 0.1, max: 2, step: 0.05, value: opt.strength, oninput: (e) => { opt.strength = +e.target.value; save(); } })) : null),
    close ? box("What should be different?", ask.like, (v) => { ask.like = v; extra.caption = ""; }, weapon() ? "A wooden handle instead of a metal one" : "A blue coat instead of a red one", "Leave it empty for small variations.")
      : box("What do you want to see?", ask.new, (v) => { ask.new = v; extra.caption = ""; }, weapon() ? "A curved dagger with a bone handle and a green stone. The whole dagger from the side, plain background." : "An old wizard with a long grey beard, a dark blue robe and a crooked staff. Full body from head to feet, plain background."),
    starter("new", (n) => `Make ${words(n, "picture")}`),
    ref ? null : choices("engine", "", kinds, opt.engine, set("engine")),
    close ? null : choices("shape", "Shape", Object.entries(SHAPES).map(([k, v]) => [k, v.label]), opt.shape, set("shape", false)),
    close ? null : more("words", ["Starting words of this style", "These go in front of your request. Local models follow the exact words, so this is where a look is set."],
      el("textarea", { value: now, "aria-label": "Starting words", oninput: (e) => { S.words[wordsKey()] = e.target.value; extra.caption = ""; save(); } }),
      now !== usualWords() ? button("Put the original words back", () => { delete S.words[wordsKey()]; save(); drawSide(); }) : null),
    flux ? helperBox(opt.helper, "helper") : null,
    seedChoice(),
    weapon() && toChoose().length ? el("div", { class: "stack end" }, otherStarts()) : null,
  ];
}

function sideAngle() {
  const { opt, ask } = S, example = ANGLES[opt.angle].request, now = ask.angle[opt.angle] ?? example;
  return [
    choices("angle", "Seen from", Object.entries(ANGLES).map(([k, a]) => [k, a.label]), opt.angle, set("angle")),
    starter("angle", (n) => `Make ${words(n, "view")}`),
    box("The request", now, (v) => { ask.angle[opt.angle] = v; }),
    now !== example ? button("Put the example back", () => { delete ask.angle[opt.angle]; save(); drawSide(); }) : null,
    more("more", ["More pictures of the character", "The picture on screen is picture 1. Another side you like helps the new ones match."], extra.more.map((p, i) => slot(p, `Picture ${i + 2}`, () => { extra.more = extra.more.filter((x) => x !== p); drawSide(); })),
      extra.more.length < MAX_REFS - 1 ? button("Add one", async () => { const got = await pickPicture("Add which picture?"); if (got) { extra.more.push(got); drawSide(); } }) : null),
    more("shape", ["Shape and helper"], choices("angleShape", "", [["same", "Same as the picture"], ...Object.entries(SHAPES).map(([k, v]) => [k, v.label])], opt.angleShape, set("angleShape", false)),
      tick("Let the helper fill in the detail", opt.angleHelper, set("angleHelper"))),
    seedChoice(),
  ];
}

function sideMove() {
  const { opt, ask } = S;
  return [
    box("What should happen?", ask.move, (v) => { ask.move = v; }, undefined, "The clip starts on exactly this picture. It takes about a minute and a half at 480p."),
    starter("move", () => "Make the clip"),
    ask.move !== MOVE_REQUEST ? button("Put the example back", () => { ask.move = MOVE_REQUEST; save(); drawSide(); }) : null,
    choices("clip", "Size", [["480", "480p, faster"], ["720", "720p, sharper and slower"]], opt.clip, set("clip", false)),
    seedChoice(),
  ];
}

/** What to do with a finished picture: take it to 4K, or save it on this computer. */
const keepRow = (p) => [el("div", { class: "row keep" },
  isImage(p) && small(p) ? button("Make it 4K", () => start("big", { picture: p }), { title: "Enlarges it with a model made for that. About 15 seconds." }) : null,
  button("Download", () => download([p]), { title: "Saves it on this computer, full size" })),
isImage(p) ? button("Make more like this", () => { S.ref = p.name; extra.caption = ""; save(); go({ tool: "new", batch: null, one: null }); }, { title: "Goes back to Make or add, to draw new pictures based on this one" }) : null];

/** Paint the area again that was painted on `source`, now on `p`. */
function again(p, source) {
  const before = painted.get(p.name) || [], strokes = strokesOn(source);
  go({ tool: "change", one: null, batch: null, on: p.name }, true);
  if (strokes.length) perform(async () => { setMarks(p.name, strokes); }, async () => { setMarks(p.name, before); });
}

/** The request behind these tries, to change and run again, and what the helper wrote. */
function askAgain(b) {
  const first = b.items.find((i) => byName(i.name));
  const said = first && about.get(first.name)?.flux3_caption;
  if (first && !about.has(first.name)) learn(first.name).then(drawSide).catch(fail);
  const tool = b.recipe, again = tool === "change" || tool === "new" || tool === "angle";
  const words = tool === "new" && copying() ? "like" : tool;      // which of the kept requests this is
  const ask = tool === "angle" ? S.ask.angle[S.opt.angle] ?? ANGLES[S.opt.angle].request : S.ask[words];
  if (!again || V.tool !== tool || (b.source && b.source !== S.current)) return null;      // its picture may be in the bin
  if (b.ask === ERASE_REQUEST) return eraseButton("Erase it again");
  // The words in the box belong to the newest set. An older one shows its own instead.
  if (S.batches.find((x) => x.recipe === tool && ours(x))?.id !== b.id) return first ? [itsRequest(byName(first.name)), promptAgain(byName(first.name))] : null;
  return [
    box("Not quite? Change the words", ask, (v) => { if (tool === "angle") S.ask.angle[S.opt.angle] = v; else S.ask[words] = v; extra.caption = ""; tellVariety(tool); }),
    said ? more("caption", ["What the helper wrote", tool !== "angle" ? "For the first of them. Change it here and the next ones all use your words exactly, without Variety." : "Change it here and the next ones use your words exactly."], el("textarea", { value: editedCaption(b.id) || said, "aria-label": "What the helper wrote", oninput: (e) => { extra.caption = e.target.value; extra.captionOf = b.id; tellVariety(tool); } })) : null,
    starter(tool, (n) => `Make ${n} more`),
  ];
}

/** Beside the tries, while they are drawn and after. */
function sideTries(b) {
  const left = b.items.filter((i) => !i.name && !i.over && !i.error).length, any = b.items.some((i) => byName(i.name));
  return [
    left ? [el("p", {}, `${left === b.items.length ? "Drawing" : "Still drawing"} ${words(left, "picture")}. You can leave; they carry on.`), button("Cancel", () => cancel(b))]
      : helped(el("h3", {}, !any ? "Nothing to show" : V.tool === "views" ? "Click the one to use" : "Click one to see it big"), b.items.length > 1 ? "Zoom or drag any of them and the others follow, so you compare the same spot." : ""),
    any && !left ? button(`Download ${b.items.length > 1 ? "all of them" : "it"}`, () => download(b.items.map((i) => byName(i.name)).filter(Boolean))) : null,
    askAgain(b),
  ];
}

const sizeOf = (p) => {
  const seed = about.get(p.name)?.seed, name = fileName(p);
  return el("div", { class: "stack" }, el("div", { class: "row" }, el("span", { class: "sm file-name" }, name),
    button("Copy", () => copyText(name).then(() => toast("The file name is copied")).catch(fail), { class: "quiet copy", title: "Copies the file name" })),
  el("p", { class: "why" }, `${p.width} × ${p.height}${seed ? ` · seed ${seed}` : ""}`));
};
/** The way back to the set this one came from, if that had more than one. */
function setOf(p) {
  const id = V.batch || about.get(p.name)?.studio?.batch;
  return theSet(id)?.items.length > 1 ? button("See all of them", () => openSet(id, true)) : null;
}
function itsRequest(p, plain = false) {
  const meta = about.get(p.name);
  if (!meta?.positive_prompt) return null;
  const said = (title, text) => (text ? [title ? el("h3", {}, title) : null, el("p", { class: "said sm" }, text)] : null);
  const all = [said(plain ? "Prompt used" : "", meta.positive_prompt.split(THIS_ONE)[0]),
    said("What was different for this one", meta.positive_prompt.split(THIS_ONE)[1]), said("What the helper wrote", meta.flux3_caption)];
  return plain ? all : more("said", ["Prompt used"], all);
}

/** Put a picture's request back in the box it came from. */
function promptAgain(p) {
  const meta = about.get(p.name), made = meta?.studio;
  if ((made?.recipe !== "new" && made?.recipe !== "change") || made.ask === ERASE_REQUEST) return null;
  return button("Use this prompt again", async () => {
    extra.caption = "";
    if (made.recipe === "new") {
      S.ref = made.ref || null;
      if (S.ref && !reference()) await loadPictures().catch(fail);      // an older one, or gone
      if (made.take) S.opt.take = made.take;
    }
    const close = made.recipe === "new" && copying();
    if (close) S.ask.like = made.ask; else if (made.ask) S.ask[made.recipe] = made.ask;
    if (made.recipe === "new") {
      if (STYLES[made.style]) { S.style = made.style; if (made.words !== usualWords()) S.words[wordsKey()] = made.words; }
      Object.assign(S.opt, SHAPES[made.shape] ? { shape: made.shape } : {}, made.engine ? { engine: made.engine } : {}, { keepSeed: true, seed: meta.seed });
      S.opt.vary[newKind()] =made.vary ?? 0;     // the same seed only gives the same picture with the same variety
    }
    save();
    go({ tool: made.recipe, one: null, batch: null, on: made.source });
  }, { title: made.recipe === "new" ? "The words, style and seed go back into Make or add" : "The words go back into Edit" });
}

function sideOne(p) {
  const meta = about.get(p.name) || {}, made = meta.studio;
  return [
    V.tool === "change" && isImage(p) && p.name !== S.current ? button("Use this one", () => { keepUsed([p]); go({ one: null, batch: null, on: p.name }, true); }, { class: "main", title: "Keeps it, and you go on with this one" }) : null,
    keepRow(p),
    made?.recipe === "change" && byName(made.source) && strokesOn(made.source).length ? button("Keep changing the same area", () => again(p, made.source), { title: "Your painted area comes along, so you can go again on this one." }) : null,
    setOf(p),
    promptAgain(p),
    moveButton(p),
    button("Delete", () => remove([p.name])),
    batchNow()?.items.length === 1 && batchNow().items[0].name === p.name ? askAgain(batchNow()) : null,     // a single try opens by itself, so asking again is here
    sizeOf(p),
    itsRequest(p),
  ];
}

function drawSide() {
  $("tip").hidden = true;       // what it explained may be gone
  if (shaping()) { const now = solid().side(); $("side").hidden = false; if ($("side").firstChild !== now || $("side").childNodes.length > 1) fill($("side"), now); return; }
  const side = $("side"), b = batchNow(), p = shown(), field = side.contains(document.activeElement) && document.activeElement.matches("textarea[id]") ? document.activeElement : null, typing = field && [field.id, field.selectionStart, field.selectionEnd];
  const open = [...side.querySelectorAll("details[open]")].map((d) => d.dataset.id);
  const act = () => [V.tool === "change" ? null : keepRow(p), { change: sideChange, angle: sideAngle, move: sideMove }[V.tool](), more("about", ["About this picture"], sizeOf(p), setOf(p), itsRequest(p, true), moveButton(p), button("Delete", () => remove([p.name])))];
  const inside = V.one && p ? sideOne(p) : V.tool === "views" ? views.side() || (b && [sideTries(b), button("None of these", () => go({ batch: null }, true))]) : b ? sideTries(b) : V.tool === "new" ? sideNew() : p ? act() : null;
  side.hidden = !inside;
  fill(side, inside || [], inside ? historyOf(onScreen() || b?.source) : null);
  for (const d of side.querySelectorAll("details")) d.open = open.includes(d.dataset.id);
  if (typing && $(typing[0])) { $(typing[0]).focus(); $(typing[0]).setSelectionRange(typing[1], typing[2]); }
}

/** At the bottom of the side, closed: a short list of what was done, each edit under the picture it was made from. */
function historyOf(name) {
  const tree = name && history(name, pics, madeAs);
  if (!tree) return null;
  const line = (t) => {
    const kept = t.pics.filter((p) => p.used).length, many = t.pics.length > 1;
    return el("li", {}, el("button", { type: "button", class: "quiet", "aria-current": String(t.pics.some((p) => p.name === name)), title: madeAs(t.pics[0].name)?.ask || "",
      onclick: () => (many ? openSet(t.batch) : openOne(t.pics[0].name)) },
    el("span", {}, nameOf(t.pics[0]) || (t.pics[0].mine ? "Added picture" : "First picture")), many || kept ? el("small", {}, [many ? words(t.pics.length, "try", "tries") : "", kept ? (many ? `${kept} kept` : "Kept") : ""].filter(Boolean).join(", ")) : null),
    t.then?.length ? el("ul", { class: "tree" }, t.then.map(line)) : null);
  };
  const { first } = tree;
  return more("history", ["Edit history"], el("ul", { class: "tree" }, line({ pics: [first], then: tree.then })));
}

// --- the strip of pictures ----------------------------------------------------------------------------

/** What nobody kept, of the pictures that can be seen: all of them in the strip, or those to choose from. */
const unused = () => referring() ? [] : (choosing() ? toChoose() : pics.filter((p) => V.tool === "new" || p.name !== S.current)).filter((p) => !p.used && !p.mine).map((p) => p.name);
const older = () => { limit += PAGE; loadPictures().then(render).catch(fail); };

function drawBar() {
  const n = selected.length, spare = unused(), busy = waiting().filter((i) => ours(i.batch)), b = busy[0]?.batch;
  fill($("bar"), n ? [el("strong", {}, `${n} selected`), button("Download", () => download(selected.map(byName))), button("Move to…", () => moveOut(selected)), button("Delete", () => remove(selected)),
    button("Cancel", () => { selected = []; drawPictures(); }), el("span", { class: "dim sm" }, "Shift-click selects a run")]
    : [referring() ? helped(el("h3", {}, "Your references"), "The pictures you kept. Click the one this view should follow, such as your picture of the back for the back view. Keep more of them in Concept art, or add one here.")
      : [el("h3", {}, "Pictures"), el("span", { class: "dim" }, String(choosing() ? toChoose().length : total))],
      b && b.id !== V.batch ? button(`${busy.length} being drawn: see them`, () => openSet(b.id)) : null,
      spare.length ? button(`Select the ${spare.length} I didn't keep`, () => { selected = spare; drawPictures(); }) : null, el("span", { class: "sp" }),
      filePicker("Add a picture from this computer", addFiles, true),
      choosing() ? null : showAll || $("strip").querySelectorAll(".tile").length > 8 ? button(showAll ? "One row" : "See all", () => { showAll = !showAll; drawBar(); drawStrip(); }, { class: "quiet" }) : null,
      bin.length ? button(`Bin (${bin.length})`, openBin, { class: "quiet" }) : null]);
}

/** Select or unselect a tile. A stack counts as all of its pictures that aren't kept. `row` is the run it's in, for Shift. */
const inTile = (t) => (t.pics.length > 1 ? t.pics.filter((p) => !p.used) : t.pics).map((p) => p.name);
const keyOf = (t) => t.batch || t.pics[0].name;
function pick(tile, row, run) {
  const names = inTile(tile), from = row.findIndex((t) => keyOf(t) === lastPicked), to = row.indexOf(tile);
  if (run && from >= 0) selected = [...new Set([...selected, ...row.slice(Math.min(from, to), Math.max(from, to) + 1).flatMap(inTile)])];
  else selected = names.every((n) => selected.includes(n)) ? selected.filter((n) => !names.includes(n)) : [...new Set([...selected, ...names])];
  lastPicked = keyOf(tile);
  drawPictures();
}
/** The rows of pictures, and those to choose from: after another one is selected. */
function drawPictures() { drawBar(); drawStrip(); if (choosing()) drawStage(); }

/** What a set or a picture is called under its tile. */
function nameOf(p) {
  const made = madeAs(p.name);
  if (made?.recipe === "big") return "4K";
  if (made?.ask === ERASE_REQUEST) return "Erased";
  if (p.video) return "Clip";
  if (made?.recipe === "views") return [...VIEW_STEPS, ...PROP_STEPS].find((v) => v.id === made.step)?.name || "Turnaround";
  if (made?.recipe === "angle") return Object.values(ANGLES).find((a) => a.seen.test(made.ask || ""))?.label || "Another angle";
  return shortName(made?.ask);
}

// The stack that is spread out in each row, by its set. A click on a stack does that; the stage stays as it was.
const spread = { strip: null, family: null };

/** The tiles of a row, with the pictures of the spread-out stack as tiles of their own. */
const laidOut = (where, tiles) => tiles.map((t) => (t.pics.length > 1 && t.batch === spread[where] ? { ...t, singles: [...t.pics].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map((p) => ({ pics: [p], batch: null })) } : t));
const flat = (tiles) => tiles.flatMap((t) => t.singles || [t]);

function spreadOut(where, batch) {
  spread[where] = batch;
  drawStrip();
  const group = $(where).querySelector(".group");
  if (group) group.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** A stack in `where`: closed, or spread out in a frame with exactly the pictures it counts. */
function pile(where, tile, row, more = {}) {
  if (!tile.singles) return thumb(tile, row, { ...more, spread: () => spreadOut(where, tile.batch) });
  const all = pics.filter((p) => madeAs(p.name)?.batch === tile.batch).length;
  return el("div", { class: "group", role: "group", "aria-label": more.label || "Pictures made together" },
    el("div", { class: "tiles" }, tile.singles.map((t) => thumb(t, row, { edits: more.editsOf?.get(t.pics[0].name) }))),
    el("div", { class: "row" }, el("span", { class: "cap" }, more.label), button(`Compare all ${all}`, () => openSet(tile.batch), { class: "quiet" }),
      button("Close", () => spreadOut(where, null), { class: "quiet" })));
}

/** One picture, or a stack of a set. `more.label` goes under it, `more.edits` says how many were made from it. */
function thumb(tile, row, more = {}) {
  const [p] = tile.pics, many = tile.pics.length > 1, names = inTile(tile), on = names.length > 0 && names.every((n) => selected.includes(n));
  const kept = tile.pics.filter((x) => x.used).length;
  const tag = "uses" in more ? (more.uses ? "✓ In use" : "") : many ? `${tile.pics.length}${kept ? `, ${kept} kept` : ""}` : p.video ? (p.used ? "▶ Kept" : "▶ Clip") : p.used ? "Kept" : p.mine ? "Added" : "";
  const what = many ? `set of ${tile.pics.length}` : p.video ? "clip" : "picture", here = many ? more.here || (V.batch === tile.batch && !V.one) : p.name === onScreen();
  return el("div", { class: "tile" },
    el("div", { class: "th" + (on ? " on" : "") + (many ? " many" : "") },
      el("button", { type: "button", "aria-current": String(here), "aria-label": `${many ? "Spread out" : "Open"} ${what} from ${when(p.at)}`, ...(many ? { "aria-expanded": "false" } : {}), title: [madeAs(p.name)?.ask, when(p.at)].filter(Boolean).join("\n"),
        onclick: (e) => (e.shiftKey || e.ctrlKey || e.metaKey || selected.length ? pick(tile, row, e.shiftKey) : many ? more.spread() : "uses" in more ? views.useRef(p.name) : openOne(p.name)), ...("uses" in more ? { "aria-pressed": String(more.uses) } : {}) }, el("img", { src: p.thumb, loading: "lazy", alt: "" })),
      names.length ? el("label", {}, el("input", { type: "checkbox", checked: on, "aria-label": "Select", onclick: (e) => { e.preventDefault(); const run = e.shiftKey; setTimeout(() => pick(tile, row, run)); } })) : null,
      more.edits ? el("span", { class: "edits" }, words(more.edits, "edit")) : null,
      tag ? el("span", { class: !many && (p.used || more.uses) ? "kept" : "" }, tag) : null),
    more.label ? el("div", { class: "cap" }, more.label) : null);
}

/** In Turnaround and Body reference the row has only the pictures to go by: the kept ones. A click uses one for the open view. */
const referring = () => V.tool === "views" && !V.one && !V.batch && V.step !== "done";
const references = () => pics.filter((p) => counts(p) || (isImage(p) && views.uses(p.name))).sort((a, b) => (a.at < b.at ? -1 : 1));
function drawRefs() {
  const strip = $("strip"), left = strip.scrollLeft, row = references().map((p) => ({ pics: [p], batch: null }));
  strip.className = [showAll ? "all" : "", selected.length ? "picking" : ""].join(" ").trim();
  fill(strip, row.map((t) => thumb(t, row, { uses: views.uses(t.pics[0].name) })), total > pics.length ? button("Older ones", older) : null);
  strip.scrollLeft = left;
}

function drawStrip() {
  $("strip").hidden = choosing();       // the same pictures are on the stage then, larger
  if (choosing()) { fill($("strip")); drawFamily(); return; }
  if (referring()) { drawRefs(); drawFamily(); return; }
  const strip = $("strip"), left = strip.scrollLeft, top = strip.scrollTop, { own, sets: piles } = topRow(pics, madeAs), edits = madeFrom(pics, madeAs), sets = laidOut("strip", piles), row = [...own, ...flat(sets)];
  strip.className = [showAll ? "all" : "", selected.length ? "picking" : ""].join(" ").trim();
  fill(strip, own.map((t) => thumb(t, row, { edits: edits.get(t.pics[0].name) })), own.length && sets.length ? el("div", { class: "line" }) : null,
    sets.map((t) => pile("strip", t, row, { label: nameOf(t.pics[0]), editsOf: edits })),
    total > pics.length ? button("Older ones", older) : null);
  strip.scrollLeft = left;
  strip.scrollTop = top;
  drawFamily();
}

/** Under the stage: what the picture on screen was made from, and what was made from it. */
function drawFamily() {
  const name = onScreen() || (V.batch ? batchNow()?.source : null), kin = name && family(name, pics, madeAs), box = $("family");
  box.hidden = !kin || (V.tool === "views" && !V.one) || shaping();
  if (box.hidden) { fill(box); return; }
  const then = () => el("span", { class: "then", "aria-hidden": "true" }, "→"), one = (p, label) => { const t = { pics: [p], batch: null }; return thumb(t, [t], { label }); };
  // The ones made together with it are a click away: the picture on screen lies on top of their stack.
  const left = box.querySelector(".line-up")?.scrollLeft || 0, made = laidOut("family", kin.made), row = flat(made);
  const [own] = laidOut("family", [{ pics: kin.beside, batch: madeAs(name)?.batch }]);
  const self = kin.beside.length < 2 ? one(kin.self, "This one")
    : pile("family", own, flat([own]), { here: true, label: own.singles ? nameOf(kin.self) : `This one, of ${kin.beside.length}` });
  box.className = selected.length ? "picking" : "";
  fill(box, el("div", { class: "row" }, el("h3", {}, "This picture's family"), el("span", { class: "dim sm" }, "What it was made from, and everything made from it")),
    el("div", { class: "line-up" }, kin.parent ? [one(kin.parent, "Made from"), then()] : null, self,
      made.length ? [then(), made.map((t) => pile("family", t, row, { label: nameOf(t.pics[0]) }))] : null));
  box.lastChild.scrollLeft = left;
}

const when = (at) => new Date(at.replace(" ", "T") + (/Z|[+-]\d\d:\d\d$/.test(at) ? "" : "Z")).toLocaleString();
/** The picture you click is the one on screen. With an action open, that action carries on with it. */
function openOne(name) {
  if (name === onScreen()) return;
  const acting = !V.one && !V.batch && V.tool !== "new" && V.tool !== "views" && V.tool !== "body" && V.tool !== "prop";
  if (acting && !byName(name).video) return go({ on: name });
  const same = V.batch && batchNow()?.items.some((i) => i.name === name);
  return go({ one: name, ...(same ? {} : { batch: null }) });
}

/** Open a set of tries, with the action that made it beside them. */
function openSet(id, keepView = false) {
  const { recipe, step } = theSet(id);
  if (recipe === "views" && views.has(step, id)) { views.show(step, { open: false }); return; }      // not those from before Start over
  go({ batch: id, one: null, tool: ["new", "angle", "move"].includes(recipe) ? recipe : "change" }, keepView);
}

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
  const put = async (list) => { try { await moveTo(project, list); await loadPictures(); render(); if (bin.length) openBin(); else $("dialog").close(); } catch (e) { fail(e); } };
  const empty = async () => {
    try {
      const images = bin.filter(isImage).map((p) => p.name), videos = bin.filter((p) => p.video).map((p) => p.name);
      if (images.length) await api("POST", "v1/images/delete", { image_names: images });
      if (videos.length) await api("POST", "v1/videos/delete", { video_names: videos });
      // An undo can't bring back what's gone for good.
      forget(inTask);
      await loadPictures();
      $("dialog").close();
      render();
      toast("Bin emptied");
    } catch (e) { fail(e); }
  };
  const sure = () => fill(foot, el("p", {}, `Delete ${words(bin.length, "picture")} for good? This can't be undone.`), button("Delete for good", empty, { class: "main" }), button("Keep them", openBin));
  const foot = el("div", { class: "row" }, button("Put them all back", () => put(bin)), button("Empty the bin", sure));
  dialog("Bin", el("p", { class: "dim" }, "Click one to put it in this task. They take up space until you empty the bin."),
    el("div", { class: "thumbs" }, bin.map((p) => button(el("img", { src: p.thumb, alt: "", loading: "lazy" }), () => put([p]), { "aria-label": "Put this one back" }))), foot);
}

async function openSettings() {
  const draw = (old) => dialog("Settings",
    el("div", { class: "stack" }, el("h3", {}, "Colours"), el("div", { class: "cards" }, Object.entries(LOOKS).map(([id, [name, note, colours]]) => {
      const sample = el("span", { class: "swatch" }, colours.map((c) => { const i = el("i"); i.style.background = c; return i; }));
      return button([sample, el("strong", {}, name), el("span", { class: "dim sm" }, note)], () => { S.look = id; save(); render(); draw(old); }, { "aria-pressed": String(S.look === id) });
    }))),
    el("div", { class: "stack" }, el("h3", {}, "Home"),
      choices("home-picture", "The large picture", [["all", "All of them, in turn"], ["new", "The newest one"], ["mine", "One I choose"]], S.home.picture ? "mine" : S.home.newest ? "new" : "all", async (v) => {
        const got = v === "mine" ? await pickPicture("Which picture for Home?") : null;
        if (v !== "mine" || got) { S.home.picture = got?.name || null; S.home.newest = v === "new"; save(); await refreshHome().catch(fail); }
        draw(old);
      }),
      tick("Show tips", S.home.tips, (v) => { S.home.tips = v; save(); render(); })),
    old?.length ? el("div", { class: "stack" }, el("h3", {}, "Pictures from 0.7.0"),
      el("p", { class: "dim" }, `The three buttons made ${words(old.reduce((n, b) => n + b.count, 0), "result")}. They're still in the engine's gallery.`),
      el("div", {}, button("Bring them in here", async (e) => {
        e.target.disabled = true;
        try {
          for (const b of old) await moveTo(project || firstTask(), (await onBoard(b.id, 1000)).list);
          await loadPictures();
          render();
          draw([]);
          toast(project ? "They're in the strip now" : `They're in ${nameOfTask(firstTask())} now`); await refreshHome();
        } catch (x) { fail(x); }
      }))) : null,
    el("div", { class: "stack" }, el("h3", {}, "The engine"), el("p", { class: "dim" }, "Golem Studio draws with InvokeAI. Its own page has every control there is."),
      el("div", {}, el("a", { class: "button", href: "/", target: "_blank", rel: "noopener" }, "Open the engine"))));
  draw(null);
  try {
    await allBoards(true);
    const old = (await allBoards()).filter((b) => OLD_BOARDS.includes(b.board_name)).map((b) => ({ id: b.board_id, count: (b.image_count || 0) + (b.asset_count || 0) + (b.video_count || 0) })).filter((b) => b.count);
    if (old.length && $("dialog").open) draw(old);
  } catch (e) { fail(e); }
}

/** Ask for a picture, and for an area of it if `area`. `only`: from that project. Gives { name, width, height, thumb, url, box } or null. */
function pickPicture(title, area = false, only = null) {
  return new Promise((done) => {
    const d = $("dialog");
    let from = only || project || tasks[0].id;
    let answer = null;
    d.addEventListener("close", () => done(answer), { once: true });
    const give = (p, box) => { answer = { name: p.name, width: p.width, height: p.height, thumb: p.thumb, url: p.url, box: box || { x_min: 0, y_min: 0, x_max: p.width, y_max: p.height } }; d.close(); };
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
    const add = async ([f]) => { if (!f) return; try { const p = known(await upload(f, from)); if (from === project) { await loadPictures(); render(); } chosen(p); } catch (e) { fail(e); } };
    // The pictures of the open project first; another one's are a choice away.
    const thumbs = el("div", { class: "thumbs" });
    const show = async () => {
      const id = from;
      fill(thumbs);
      const list = id === project ? pics : (await onBoard(id, PAGE)).list;
      if (id !== from) return;
      fill(thumbs, list.some(isImage) ? list.filter(isImage).map((p) => button(el("img", { src: p.thumb, alt: "", loading: "lazy" }), () => chosen(p), { "aria-label": `Picture from ${when(p.at)}` })) : el("p", { class: "dim" }, "No pictures here"));
    };
    dialog(title, only || tasks.length < 2 ? null : el("select", { "aria-label": "From", onchange: (e) => { from = e.target.value; show().catch(fail); } }, taskList(from)),
      thumbs, el("div", {}, filePicker("Add one from this computer", add)));
    show().catch(fail);
  });
}

// --- pointer and keys ---------------------------------------------------------------------------------

const SHAKE = 12;      // a press that moves less than this many screen pixels is still a click, not a box
let drag = null, moved = false, space = false;
const stage = $("stage");
stage.addEventListener("pointerdown", (e) => {
  moved = false;
  const canvas = e.target.closest("canvas");
  if (!canvas?.at) return;
  if (canvas.id === "cv" && !space && views.down(e, canvas)) return;
  if (canvas.id === "cv" && painting() && mode !== "hand" && !space && e.button === 0) {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    if (mode === "pick") {
      if (!finding) drag = { pick: [e.clientX, e.clientY], to: [e.clientX, e.clientY], from: eye.place(canvas, e), k: canvas.at.k };
      return;
    }
    const s = { r: brush / canvas.at.k, p: [eye.place(canvas, e)], e: mode === "unpaint" };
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
    const r = cv.getBoundingClientRect(), on = e.target === cv && mode !== "hand" && mode !== "pick" && !space && !drag?.pan;
    Object.assign(ring.style, { left: e.clientX - r.left + "px", top: e.clientY - r.top + "px", width: 2 * brush + "px", height: 2 * brush + "px", display: on ? "block" : "none" });
  }
  if (!drag) return;
  if (drag.pick) {
    const [x, y] = drag.pick, r = cv.getBoundingClientRect(), lasso = $("lasso");
    drag.to = [e.clientX, e.clientY];
    lasso.hidden = Math.hypot(e.clientX - x, e.clientY - y) < SHAKE;
    Object.assign(lasso.style, { left: Math.min(x, e.clientX) - r.left + "px", top: Math.min(y, e.clientY) - r.top + "px", width: Math.abs(x - e.clientX) + "px", height: Math.abs(y - e.clientY) + "px" });
  } else if (drag.s) {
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
    if (drag?.pick) {
      // Counted from where the press began: the picture may be drawn anew while the button is down.
      const { pick: [x, y], to: [u, v], from, k } = drag, at = (a, b) => [from[0] + (a - x) / k, from[1] + (b - y) / k];
      drag = null;
      if ($("lasso")) $("lasso").hidden = true;
      if (n === "pointercancel" || !painting()) return;
      const p = current(), [ax, ay] = at(x, y);
      if (Math.hypot(u - x, v - y) >= SHAKE) pickPiece([...at(Math.min(x, u), Math.min(y, v)), ...at(Math.max(x, u), Math.max(y, v))]);
      else if (ax >= 0 && ax < 1 && ay >= 0 && ay < ratioOf(p)) pickPiece([ax, ay]);
      return;
    }
    if (drag?.s) {
      const { before, s } = drag, after = marks;
      // Fewer points: enough for a smooth line, and small enough to keep with a named part.
      s.p = s.p.filter((q, i, all) => i === 0 || i === all.length - 1 || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > s.r / 12).map((q) => q.map((v) => Math.round(v * 1e5) / 1e5));
      const on = S.current;
      perform(async () => { setMarks(on, after); }, async () => { setMarks(on, before); });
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
  if (!project) return undefined;
  if (ctrl && e.key === "Enter" && typing) { e.preventDefault(); return $("go")?.click(); }
  if (e.key === "Escape") return full ? fullScreen() : selected.length ? (selected = [], drawPictures()) : trail.length ? back() : undefined;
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
/** The height that's left for the panel on the right, from where it is now to the bottom of the window. */
function sideRoom() { $("side").style.setProperty("--room", `${Math.max(260, Math.round(innerHeight - $("side").getBoundingClientRect().top - 12))}px`); }
for (const e of ["resize", "scroll"]) window.addEventListener(e, sideRoom, { passive: true });
{ const o = new ResizeObserver(sideRoom); for (const id of ["stages", "tools", "behind"]) o.observe($(id)); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });

window.addEventListener("hashchange", () => enter(address()));
$("home-open").addEventListener("click", () => visit(null));
$("inside").addEventListener("click", up);
$("task-new").addEventListener("click", () => newTask(task(project).project));
$("which").addEventListener("change", (e) => visit(e.target.value));
$("back").addEventListener("click", back);
$("behind").addEventListener("click", () => goBehind());
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
$("settings").addEventListener("click", openSettings);
$("models-open").addEventListener("click", models.open);
$("guide-open").addEventListener("click", () => dialog(project && weapon() ? "How to make a 3D weapon or prop" : "How to make a 3D character", guide(project ? stageNow().id : null, project ? kind() : "character")));
for (const id of ["models", "dialog"]) $(id).addEventListener("click", (e) => { if (e.target === $(id)) $(id).close(); });
models.onChange(() => { if (loaded) drawSide(); });

const views = matching({
  V, button, stepButton, bringViews, tip, helped, more, choices, byName, theSet, current, go, perform, start, cancel, save, frames, render, drawStage, drawSide, starter, toast, fail, download, keepUsed, loadPictures, pickPicture, setMarks,
  get S() { return S; }, get project() { return project; },
  about: (name) => about.get(name), marks: () => marks, message: () => message, sending: () => sending, setMode: (m) => { mode = m; },
  triesChoice: () => triesChoice("change", () => "Change it"),
  lookAt: (at) => { view = at; frames(); }, openBody: () => shape.enter(), openAngle: () => pickTool("angle"),
  kind, bringModel, openModel: () => high.enter("block"),
});
const shape = body({
  V, button, stepButton, tip, helped, choices, byName, go, perform, save, render, fail, drawStage, drawSide, loadPictures, pickPicture,
  get S() { return S; }, get project() { return project; }, projectName: () => nameOfTask(project), ownViews: () => !!own().ownViews,
  sheet: views.sheet, whose: views.whose, approved: views.approved, openViews: () => pickStage(drawnIn()),
});
const high = prop({
  V, button, stepButton, tip, helped, byName, go, perform, save, render, fail, toast, drawStage, drawSide,
  get S() { return S; }, get project() { return project; }, projectName: () => nameOfTask(project),
  drawn: views.drawn, tasks: () => tasks.filter((t) => t.id !== project),
  openViews: () => { const s = stageOf("views"); if (isOpen(s)) pickStage(s); else pickTool(kept().length ? "change" : "new"); },
});

render();
look();
