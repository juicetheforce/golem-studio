// The short guide: what to press, in order. The long one, with pictures, is a page on GitHub.
import { el } from "./base.js";

const PAGE = "https://github.com/juicetheforce/golem-studio/blob/main/docs/GUIDE.md";

/** What it is about, its name, and its steps. The part you are in starts out open. */
const PARTS = [
  ["new", "1. New picture", [
    "Add a picture from your computer, or have one drawn.",
    "It works best with one character, standing, seen from the front, from head to feet.",
  ]],
  ["views", "2. Matching views", [
    "Open the picture of your character and press Matching views.",
    "Drag a box around the character. Leave out most of a weapon, a cape and any lettering.",
    "Say who it is, and what is only on the left or only on the right side.",
    "Then go through the steps along the top. In each one: make a few tries, click the best, fix what's small, and press the button that says Use this.",
    "Look at every view for parts that changed sides.",
    "At the end, press Shape the 3D body.",
  ]],
  ["body", "3. Body", [
    "Choose a woman's or a man's body, and the height. Golem says which view doesn't match the others, if there is one.",
    "Press See the first tries, and click the one closest to your character.",
    "Change anything you like: pick a part, drag points, grab the skin, or use the sliders.",
    "Press Approve this body, then Download it as GLB. The skeleton is in it.",
  ]],
  ["tools", "Along the way", [
    "Change a part: paint over something and say what should be there.",
    "Another angle: one loose picture from another side. Matching views doesn't need it.",
    "Make it move: a five-second video clip, made from a picture.",
  ]],
];

/** `tool` is the button at the top that is in use, or nothing on Home. */
export const guide = (tool) => [
  PARTS.map(([id, name, steps]) => el("details", { class: "part", open: id === tool || (!tool && id === "new") || (id === "tools" && ["change", "angle", "move"].includes(tool)) },
    el("summary", {}, name), el(id === "views" || id === "body" ? "ol" : "ul", {},steps.map((s) => el("li", {}, s))))),
  el("div", {}, el("a", { class: "button", href: PAGE, target: "_blank", rel: "noopener" }, "The full guide, with pictures")),
];
