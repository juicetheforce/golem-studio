// The home page: a large picture, the projects, a few totals and a tip. It only draws; studio.js says what the buttons do.
import { $, el, fill, words } from "./base.js";
import { mark } from "./logo.js";

const TIPS = [
  "Scroll the wheel over a picture to zoom in on that spot.",
  "Drag a loose box around something with Pick a piece, then fix the edges with Paint and Unpaint.",
  "Seen something you like? Use as reference starts a new picture from it.",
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

function card(p, look, act) {
  const cover = el("span", { class: "cover", "aria-hidden": "true" }), golem = () => cover.replaceChildren(mark(look));
  // A cover that was chosen can be gone since; then it's the newest one, as without a choice.
  const show = (src, next) => cover.replaceChildren(el("img", { src, alt: "", onerror: next }));
  const newest = () => (p.face ? show(p.face.thumb, golem) : golem());
  if (p.cover) show(`/api/v1/images/i/${encodeURIComponent(p.cover)}/thumbnail`, newest); else newest();
  const inside = [p.pictures ? words(p.pictures, "picture") : "", p.clips ? words(p.clips, "clip") : ""].filter(Boolean).join(", ") || "Nothing in it yet";
  return el("div", { class: "project" },
    button([cover, el("span", { class: "about" }, el("strong", {}, p.name), el("span", { class: "dim sm" }, [inside, p.opened ? `opened ${day(p.opened)}` : ""].filter(Boolean).join(" · ")))], () => act.open(p), { class: "open" }),
    button("⋯", () => act.options(p), { class: "options", "aria-label": `Options for ${p.name}`, title: "Rename, change the cover, delete" }));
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
  if (box.hidden || document.hidden || slides.length < 2) return;
  const name = nextSlide(), img = el("img", { src: address(name), alt: "" });
  img.decode().then(() => {
    const hero = box.querySelector(".hero");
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

/** `home`: { cards, picture, slides, models, space }, or null while it's being read. `space` is null until it's measured: { pictures, models, program } in bytes. `act`: { open, options, create, tipsOff }. */
export function drawHome(home, { look, tips }, act) {
  const box = $("home");
  if (!home) { showing = null; fill(box, el("div", { class: "hero" })); return; }
  const { cards, picture, models, space } = home, large = firstSlide(home.slides) || picture?.url, sum = (k) => cards.reduce((n, p) => n + p[k], 0);
  const total = (n, what) => el("div", {}, el("strong", {}, n), el("span", { class: "dim sm" }, what));
  const say = el("p", {}, TIPS[tip]);
  fill(box,
    el("div", { class: "hero" }, large ? el("img", { src: large, alt: "", onerror: (e) => e.target.remove() }) : mark(look),
      el("div", {}, el("h1", {}, "Golem Studio"), el("p", { class: "dim" }, "From JuiceTheForce"))),
    el("div", { class: "below" },
      el("section", {}, el("h2", {}, "Projects"), el("div", { class: "projects" }, cards.map((p) => card(p, look, act)), button("New project", act.create, { class: "create" }))),
      el("section", { class: "low" + (tips ? "" : " alone") },
        el("div", { class: "totals" }, total(sum("pictures"), sum("pictures") === 1 ? "picture" : "pictures"), total(sum("clips"), sum("clips") === 1 ? "clip" : "clips"),
          total(cards.length, cards.length === 1 ? "project" : "projects"), total(models, models === 1 ? "model" : "models"),
          el("h3", {}, "Space used"), PLACES.filter(([k]) => !space || k in space).map(([k, what]) => total(space ? size(space[k]) : "…", what)),
          total(space ? size(Object.values(space).reduce((a, b) => a + b, 0)) : "…", "in total")),
        tips ? el("div", { class: "tipbox" }, el("h3", {}, "Tip"), say,
          el("div", { class: "row" }, button("Another tip", () => { tip = (tip + 1) % TIPS.length; say.textContent = TIPS[tip]; }), button("Turn tips off", act.tipsOff, { class: "quiet" }))) : null)));
}
