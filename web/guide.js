// The short guide: what to press, in order. The long one, with pictures, is a page on GitHub.
import { el } from "./base.js";

const PAGE = "https://github.com/juicetheforce/golem-studio/blob/main/docs/GUIDE.md";

/** A part for every stage: its id, its name, and its steps. The stage you are in starts out open. */
const PARTS = [
  ["pictures", "1. Concept art", [
    "Make or add: describe a picture and press Make, or add one from your computer. Press Keep on the ones you like, then Done.",
    "It works best with one character, standing, seen from the front, from head to feet.",
    "Edit: paint over anything you want different, say what should be there, and press Make tries. Open the best one and press Use this one.",
    "When it looks right, press Done editing. If it was right from the start, press No changes needed.",
  ]],
  ["views", "2. Turnaround", [
    "Front view: in the row below, click the picture to draw it from, and drag a box around the character. Everything outside it is left out.",
    "Say what the character looks like, and what is only on one side, such as one metal hand. Press Make the front view.",
    "Not right yet? Press Try again, or write what should be different and press Redraw. Fix what's small, then press the button that says Use this.",
    "Back view and Side views follow the front view. Do you have a picture of the back or a side? Click it in the row below, and that view follows it too.",
    "Look at every view for parts that changed sides.",
    "The left side should face left, and the right side should face right. If one doesn't, press Turn one around.",
  ]],
  ["plain", "3. Body reference", [
    "Plain body: the same character without the outfit. Say whose body it is, a woman's or a man's. Blank mannequin is the easiest to shape and to dress later.",
    "Body turnaround: that body from all four sides in one picture. When it's right, press Make the base mesh.",
    "Do you have pictures of the plain body already? Press I already have a body reference, and choose them in the next stage.",
  ]],
  ["body", "4. Base mesh & rig", [
    "Reference: choose a woman's or a man's body, and the height. Golem says which view doesn't match the others, if there is one. Press Generate 3D bodies.",
    "Choose a body: click the one closest to your character.",
    "Shape it: change anything you like. Pick a part, drag points, grab the skin, or use the sliders. Under Muscles, Definition goes from smooth to cut.",
    "Does the body stand another way than your drawing? Press Joints and drag an elbow or a knee, or press Match the reference in Pose.",
    "Rig: press the test poses and see how the body bends. Muscle flex sets how much muscles bulge, and Joint changes one that looks too thin or too sharp.",
    "Press Approve this body, then Download it as GLB. The rig and the seven test moves are in it.",
  ]],
  ["move", "5. Animation", [
    "Make it move: say what should happen, and press Make the clip. It's a five-second video that starts from your picture.",
    "It only needs the concept art to be done, so you can make one before the 3D body.",
  ]],
];

/** The same for a weapon or prop. */
const PROP_PARTS = [
  ["pictures", "1. Concept art", [
    "Make or add: describe the weapon or prop and press Make, or add a picture from your computer. Press Keep on the ones you like, then Done.",
    "It works best when all of it is in the picture and you can see its widest side.",
    "Edit: paint over anything you want different, say what should be there, and press Make tries. Open the best one and press Use this one.",
    "When it looks right, press Done editing. If it was right from the start, press No changes needed.",
    "Do you have a 3D model already? Press I already have a 3D model, and bring it in.",
  ]],
  ["views", "2. Turnaround", [
    "Isolate: in the row below, click the picture to work from, and drag a box around the object. What's hidden, such as a grip under a hand, you describe. Press Make the clean picture.",
    "Side view: say what it's made of, and whether it stands upright or lies level. The 3D model stands the same way. Press Make the side view.",
    "Front and top: shows how thick it is. Press Make the front and top view.",
    "Not right yet? Press Try again, or write what should be different and press Redraw. Fix what's small, then press the button that says Use this.",
  ]],
  ["high", "3. High poly", [
    "Blockout: a rough model made from your drawings. Set its length next to a person or one of your characters, and press Size is right.",
    "First model: bring in a GLB that a service or another program made from your pictures, or press Use the blockout. Stand it up, and press Go on with this one.",
    "Parts: click a part to name it, or cut it in two. Paint gives it what you paint over. Press Parts are right.",
    "Shape it: pick a part and use the sliders, or press Grab and pull the model. Press Approve the shape.",
    "Approve: Download it as GLB. It has its real size, and every part has its name.",
  ]],
];

/** `stage` is the one that is open, or nothing on Home. `kind`: what the task makes. */
export const guide = (stage, kind) => [
  (kind === "weapon" ? PROP_PARTS : PARTS).map(([id, name, steps]) => el("details", { class: "part", open: id === (stage || "pictures") },
    el("summary", {}, name), el("ol", {}, steps.map((s) => el("li", {}, s))))),
  el("p", { class: "dim" }, "The stages have the names game studios use. A stage opens once the one it builds on is done. You can always go back: nothing that comes later is lost."),
  el("div", {}, el("a", { class: "button", href: kind === "weapon" ? `${PAGE}#a-weapon-or-prop` : PAGE, target: "_blank", rel: "noopener" }, "The full guide, with pictures")),
];
