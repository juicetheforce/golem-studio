// The short guide: what to press, in order. The long one, with pictures, is a page on GitHub.
import { el } from "./base.js";

const PAGE = "https://github.com/juicetheforce/golem-studio/blob/main/docs/GUIDE.md";

/** A part for every stage: its id, its name, and its steps. The stage you are in starts out open. */
const PARTS = [
  ["pictures", "1. Pictures", [
    "Make or add: describe a picture and press Make, or add one from your computer. Press Keep on the ones you like, then Go on with what you kept.",
    "It works best with one character, standing, seen from the front, from head to feet.",
    "Edit: paint over anything you want different, say what should be there, and press Make tries. Open the best one and press Use this one.",
    "When it looks right, press Done editing. If it was right from the start, press No changes needed.",
  ]],
  ["views", "2. Matching views", [
    "Your character: drag a box around the character. Everything outside it is left out.",
    "Say what the character looks like, and what is only on one side, such as one metal hand.",
    "Then go through the steps along the top. In each one: make a few tries, click the best, fix what's small, and press the button that says Use this.",
    "Look at every view for parts that changed sides.",
    "At the end, press Shape the 3D body.",
    "Do you have pictures of the plain body already? Press I already have body views in the first step, and choose them in the next stage.",
  ]],
  ["body", "3. Body", [
    "Views: choose a woman's or a man's body, and the height. Golem says which view doesn't match the others, if there is one. Press Generate 3D bodies.",
    "Choose a body: click the one closest to your character.",
    "Shape it: change anything you like. Pick a part, drag points, grab the skin, or use the sliders.",
    "Press Approve this body, then Download it as GLB. The skeleton is in it.",
  ]],
  ["move", "4. Animations", [
    "Make it move: say what should happen, and press Make the clip. It's a five-second video that starts from your picture.",
    "It only needs the pictures to be done, so you can make one before the 3D body.",
  ]],
];

/** `stage` is the one that is open, or nothing on Home. */
export const guide = (stage) => [
  PARTS.map(([id, name, steps]) => el("details", { class: "part", open: id === (stage || "pictures") },
    el("summary", {}, name), el("ol", {}, steps.map((s) => el("li", {}, s))))),
  el("p", { class: "dim" }, "A stage opens once the one it builds on is done. You can always go back: nothing that comes later is lost."),
  el("div", {}, el("a", { class: "button", href: PAGE, target: "_blank", rel: "noopener" }, "The full guide, with pictures")),
];
