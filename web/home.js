// The home page (a large picture, the projects, a few totals and a tip) and the page of a project with its tasks. It only draws; studio.js says what the buttons do.
import { $, el, fill, words } from "./base.js";
import { mark } from "./logo.js";
import { kindOf } from "./create.js";

const TIPS = [
  "Scroll the wheel over a picture to zoom in on that spot.",
  "Drag a loose box around something with Pick a piece, then fix the edges with Paint and Unpaint.",
  "Seen something you like? Make more like this starts new pictures from it.",
  "F shows the picture full screen.",
  "All four tries look alike? Move the Variety slider to the right.",
  "Keep puts a picture at the front, and leaves it alone when you clean up.",
  "Drop a picture from your computer anywhere on an open project to add it.",
  "Hold Space and drag to move around while you paint.",
  "Edit history, at the bottom of the right side, shows every step back to the first picture.",
];
let tip = Math.floor(Math.random() * TIPS.length);

const button = (label, onclick, props = {}) => el("button", { type: "button", onclick, ...props }, label);

/** "today", "yesterday" or the date, by the clock of this computer. */
function day(at) {
  const then = new Date(at), midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  if (then >= midnight) return "today";
  midnight.setDate(midnight.getDate() - 1);
  return then >= midnight ? "yesterday" : then.toLocaleDateString(undefined, { month: "long", day: "numeric", ...(then.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

export function size(bytes) {
  const gb = bytes / 1e9;
  return gb >= 10 ? `${Math.round(gb)} GB` : gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

const PLACES = [["pictures", "pictures and clips"], ["models", "models"], ["program", "the program"]];

const inside = (pictures, clips) => [pictures ? words(pictures, "picture") : "", clips ? words(clips, "clip") : ""].filter(Boolean).join(", ") || "Nothing in it yet";
const sum = (tasks, k) => tasks.reduce((n, t) => n + t[k], 0);

/** One task's cover: the chosen picture, or the newest, or the golem. */
function coverOf(t, look) {
  const cover = el("span", {}), golem = () => cover.replaceChildren(mark(look));
  // A cover that was chosen can be gone since; then it's the newest one, as without a choice.
  const show = (src, next) => cover.replaceChildren(el("img", { src, alt: "", onerror: next }));
  const newest = () => (t.face ? show(t.face.thumb, golem) : golem());
  if (t.cover) show(`/api/v1/images/i/${encodeURIComponent(t.cover)}/thumbnail`, newest); else newest();
  return cover;
}

/** `ticked`: whether it's picked, while projects are being put together. */
function card({ name, tasks, look, open, options, hint, ticked }) {
  // Up to three covers, of the tasks that have a picture.
  const seen = tasks.filter((t) => t.pictures), shown = (seen.length ? seen : tasks).slice(0, seen.length > 2 ? 3 : 1), opened = Math.max(...tasks.map((t) => t.opened));
  const line = [tasks.length > 1 ? words(tasks.length, "task") : kindOf(tasks[0].kind).name, inside(sum(tasks, "pictures"), sum(tasks, "clips")), opened ? `opened ${day(opened)}` : ""].filter(Boolean).join(" · ");
  const picking = ticked !== undefined;
  return el("div", { class: "project" },
    button([el("span", { class: shown.length > 2 ? "cover three" : "cover", "aria-hidden": "true" }, shown.map((t) => coverOf(t, look))), el("span", { class: "about" }, el("strong", {}, name), el("span", { class: "dim sm" }, line))],
      open, { class: "open", ...(picking ? { "aria-pressed": String(ticked) } : {}) }),
    picking ? el("span", { class: "chosen", "aria-hidden": "true" }) : button("⋯", options, { class: "options", "aria-label": `Options for ${name}`, title: hint }));
}

/** The projects, and while some are being put together what to do with the picked ones. */
function projectsPart(projects, look, picked, act) {
  if (!picked) {
    return el("section", {}, el("div", { class: "row" }, el("h2", {}, "Projects"), el("span", { class: "sp" }), projects.length > 1 ? button("Group projects", () => act.group.start()) : null),
      el("div", { class: "projects" }, projects.map((p) => card({ ...p, look, open: () => act.open(p), options: () => act.options(p), hint: "Rename, add a task, delete" })), button("New project", act.create, { class: "create" })));
  }
  const bar = el("div", { class: "pickbar row" }), cards = el("div", { class: "projects" });
  const say = () => fill(bar, el("span", {}, `${picked.size} picked`), el("span", { class: "sp" }),
    projects.filter((p) => p.tasks.length > 1 && !picked.has(p.name)).map((p) => button(`Put into ${p.name}`, () => act.group.into(p.name), { disabled: !picked.size })),
    button("Put into a new project", act.group.intoNew, { class: "main", disabled: !picked.size }));
  const draw = () => {
    fill(cards, projects.map((p) => card({ ...p, look, ticked: picked.has(p.name), open: (e) => { act.group.pick(p.name); e.currentTarget.setAttribute("aria-pressed", String(picked.has(p.name))); say(); } })));
    say();
  };
  draw();
  return el("section", {}, el("div", { class: "row" }, el("h2", {}, "Which belong together?"), el("span", { class: "sp" }),
    button("Pick all", () => { for (const p of projects) if (p.tasks.length === 1) picked.add(p.name); draw(); }), button("Cancel", act.group.stop)), cards, bar);
}

/** A project's own page: its tasks. */
function drawProject(box, { name, tasks }, look, act) {
  const face = tasks.map((t) => t.newest).filter(Boolean).reduce((a, b) => (a && a.at >= b.at ? a : b), null);
  fill(box,
    el("div", { class: "hero short" }, face ? el("img", { src: face.url, alt: "", onerror: (e) => e.target.remove() }) : mark(look),
      el("div", {}, el("h1", {}, name), el("p", { class: "dim" }, `${words(tasks.length, "task")} · ${inside(sum(tasks, "pictures"), sum(tasks, "clips"))}`))),
    el("div", { class: "below" }, el("section", {}, el("h2", {}, "Tasks"), el("div", { class: "projects" },
      tasks.map((t) => card({ name: t.name, tasks: [t], look, open: () => act.openTask(t), options: () => act.taskOptions(t), hint: "Rename, change the cover, move, delete" })),
      button("New task", act.createTask, { class: "create" })))));
}

// The slideshow: a picture from any project, a new one every so often, each once before one comes back.
const EVERY = 10000;
let slides = [], upcoming = [], showing = null, timer = 0;
const address = (name) => `/api/v1/images/i/${encodeURIComponent(name)}/full`;
function nextSlide() {
  upcoming = upcoming.filter((n) => slides.includes(n));
  if (!upcoming.length) {
    upcoming = slides.filter((n) => n !== showing);
    for (let i = upcoming.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [upcoming[i], upcoming[j]] = [upcoming[j], upcoming[i]]; }
  }
  return upcoming.pop();
}
/** Fade to the next one, once it's here. */
function advance() {
  const box = $("home");
  if (box.hidden || document.hidden || slides.length < 2 || !box.querySelector(".hero:not(.short)")) return;
  const name = nextSlide(), img = el("img", { src: address(name), alt: "" });
  img.decode().then(() => {
    const hero = box.querySelector(".hero:not(.short)");
    if (!hero || box.hidden || !slides.includes(name)) return;
    showing = name;
    hero.querySelectorAll("img").forEach((old) => setTimeout(() => old.remove(), 2000));
    img.className = "fade";
    hero.insertBefore(img, hero.querySelector(":scope > div"));
  }).catch(() => {});           // gone meanwhile: the next turn brings another
}
function firstSlide(names) {
  slides = names;
  timer ||= setInterval(advance, EVERY);
  if (!slides.includes(showing)) showing = slides.length ? nextSlide() : null;
  return showing && address(showing);
}

/**
 * `home`: { projects, picture, slides, models, space }, or null while it's being read. `space` is null until it's measured: { pictures, models, program } in bytes.
 * `folder`: the project whose page is open, by its name. `grouping`: the names of those picked to put together, or null.
 * `act`: { open, options, create, openTask, taskOptions, createTask, group, tipsOff }.
 */
export function drawHome(home, { look, tips, folder, grouping }, act) {
  const box = $("home"), one = home && folder && home.projects.find((p) => p.name === folder);
  if (!home || folder) showing = null;
  if (one) { drawProject(box, one, look, act); return; }
  if (!home || folder) { fill(box, el("div", { class: folder ? "hero short" : "hero" })); return; }
  const { projects, picture, models, space } = home, large = firstSlide(home.slides) || picture?.url, cards = projects.flatMap((p) => p.tasks);
  const total = (n, what) => el("div", {}, el("strong", {}, n), el("span", { class: "dim sm" }, what));
  const say = el("p", {}, TIPS[tip]), pictures = sum(cards, "pictures"), clips = sum(cards, "clips");
  fill(box,
    el("div", { class: "hero" }, large ? el("img", { src: large, alt: "", onerror: (e) => e.target.remove() }) : mark(look),
      el("div", {}, el("h1", {}, "Golem Studio"), el("p", { class: "dim" }, "From JuiceTheForce"))),
    el("div", { class: "below" },
      projectsPart(projects, look, grouping, act),
      el("section", { class: "low" + (tips ? "" : " alone") },
        el("div", { class: "totals" }, total(pictures, pictures === 1 ? "picture" : "pictures"), total(clips, clips === 1 ? "clip" : "clips"),
          total(projects.length, projects.length === 1 ? "project" : "projects"), total(models, models === 1 ? "model" : "models"),
          el("h3", {}, "Space used"), PLACES.filter(([k]) => !space || k in space).map(([k, what]) => total(space ? size(space[k]) : "…", what)),
          total(space ? size(Object.values(space).reduce((a, b) => a + b, 0)) : "…", "in total")),
        tips ? el("div", { class: "tipbox" }, el("h3", {}, "Tip"), say,
          el("div", { class: "row" }, button("Another tip", () => { tip = (tip + 1) % TIPS.length; say.textContent = TIPS[tip]; }), button("Turn tips off", act.tipsOff, { class: "quiet" }))) : null)));
}
