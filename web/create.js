// "What do you want to create?": the page a new task starts on. What's picked decides which stages the task has. It only draws; studio.js makes the task.
import { el, fill } from "./base.js";

/** What can be created. Only what works is in here. `example`: a name to show in the empty field. */
export const KINDS = {
  character: { name: "Character", example: "Such as: Harbor guard", about: "People, and anything else that walks on two legs.",
    stages: [
      ["Concept art", "The design. Draw or add a picture, and edit it until it looks the way you want."],
      ["Turnaround", "The character from the front, the back and both sides, standing straight with the arms out. 3D artists model from it. Also called a model sheet."],
      ["Body reference", "The body under the outfit, from all sides. The 3D body is shaped from this."],
      ["Base mesh & rig", "The plain 3D body with a skeleton inside. Clothes, hair and the face come on top of it in a later version."],
      ["Animation", "A short video clip that starts from your picture."]] },
  weapon: { name: "Weapon or prop", example: "Such as: Bronze lantern", about: "Anything held or put down: swords, shields, tools, lamps, chests, crates.",
    stages: [
      ["Concept art", "The design. Draw or add a picture, and edit it until it looks the way you want."],
      ["Turnaround", "The weapon or prop by itself, drawn straight on from the side, the front and the top. 3D artists model from it. Also called an orthographic sheet."],
      ["High poly", "The detailed 3D model. You set its size, bring in a first model, split it into parts and change the shape of each. Then you download it."]],
    later: "A light version for the game, textures, and where it's held come in a later version." },
};
export const kindOf = (id) => KINDS[id] || KINDS.character;

// Plain drawings for the cards: shapes only, in the colours every look goes with.
const A = "#45c4c6", C = "#b6a5f5", B = "#8fb7ff", W = "#e4edf5", D = "#0c1926", G = "#8aa0b4";
const scene = (inner) => `<svg viewBox="0 0 240 150" aria-hidden="true"><path fill="#1b4250" d="M0 0h240v150H0z"/><circle cx="176" cy="52" r="34" fill="#fff" opacity=".07"/><path fill="#122c3b" d="M0 122q60-14 120-5t120-5v38H0z"/>${inner}</svg>`;
const ART = {
  character: scene(`<path fill="${C}" d="M106 46q-22 40-26 86h80q-4-46-26-86z"/><path fill="${D}" d="M104 86h32l4 48h-16l-4-32-4 32h-16z"/><path fill="${A}" d="M102 46q18-8 36 0l-2 44h-32z"/><path fill="${W}" d="M102 47l-16 38 8 4 14-28zM138 47l16 38-8 4-14-28z"/><path fill="${G}" d="M103 82h34v7h-34z"/><circle cx="120" cy="29" r="13" fill="${W}"/><path fill="${D}" d="M106 29q0-17 14-17t14 17q-6-9-14-9t-14 9z"/>`),
  weapon: scene(`<path fill="${G}" d="M138 78h58v48h-58z"/><path fill="${D}" d="M138 92h58v5h-58z"/><path fill="${B}" d="M138 78q0-20 29-20t29 20z"/><path fill="${C}" d="M161 86h12v15h-12z"/><path fill="${W}" d="M62 104l52-82 12-10-2 16-52 82z"/><path fill="${G}" d="M62 104l58-86-48 92z" opacity=".55"/><path fill="${A}" d="M50 92l36 24-4 7-36-24z"/><path fill="${C}" d="M58 109l8 6-12 18-8-5z"/><circle cx="48" cy="134" r="6" fill="${A}"/>`),
};
/** The drawing of a kind, for its card. */
export function art(id) { const s = el("span", { class: "art" }); s.innerHTML = ART[id]; return s; }

/**
 * The page, as one element that keeps what was picked and typed. inside: the project it goes into; name: what to start the name with;
 * clean(name): the name as it can be used, or ""; make(kind, name): makes the task, as a promise.
 */
export function createPage({ inside, name = "", clean, make, fail }) {
  let kind = null, busy = false;
  const cards = el("div", { class: "kinds" }), side = el("section", { class: "plan", "aria-label": "The new task" }), box = el("div", { class: "ask" }, el("div", {}, el("h1", {}, "What do you want to create?"), el("p", { class: "dim" }, `A new task in ${inside}`)), el("div", { class: "both" }, cards, side));
  const send = async (e) => {
    e.preventDefault();
    const say = clean(name);
    if (!say) { side.querySelector("input").focus(); return; }
    if (busy) return;
    busy = true;
    try { await make(kind, say); } catch (x) { fail(x); }
    busy = false;
  };
  function draw() {
    fill(cards, Object.entries(KINDS).map(([id, k]) => el("button", { type: "button", class: "kind", "aria-pressed": String(kind === id), "aria-label": k.name, onclick: () => { kind = id; draw(); side.querySelector("input").focus({ preventScroll: innerWidth > 1180 }); } }, art(id), el("strong", {}, k.name), el("span", { class: "dim sm" }, k.about))));
    const k = KINDS[kind];
    fill(side, !k ? el("p", { class: "dim" }, "Pick one to see the stages it goes through.") : el("form", { class: "stack loose", onsubmit: send },
      el("h2", {}, k.name),
      el("div", { class: "stack" }, el("label", { htmlFor: "task-name" }, "Name"), el("input", { type: "text", id: "task-name", value: name, maxLength: 60, autocomplete: "off", placeholder: k.example, oninput: (e) => { name = e.target.value; } })),
      el("div", { class: "stack" }, el("h3", {}, "Its stages"), el("ol", {}, k.stages.map(([title, about], i) => el("li", {}, el("i", { "aria-hidden": "true" }, i + 1), el("div", {}, el("strong", {}, title), el("p", {}, about)))))),
      k.later ? el("p", { class: "dim sm" }, k.later) : null,
      el("button", { class: "main" }, "Create it")));
  }
  draw();
  return box;
}
