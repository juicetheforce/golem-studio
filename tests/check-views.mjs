// Cloud sessions only (needs node and Playwright): go through Turnaround in a real browser against a real, running
// InvokeAI, from the character to Finish, with every small fix on the way. The models are stood in for as in
// check-page.mjs: what a step would draw is a simple figure drawn here. Use a throwaway root: it empties the page's boards first.
//   node tests/check-views.mjs http://127.0.0.1:9190 <folder for screenshots>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { MODELS, VIEW_STEPS } from "../web/recipes.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-views.mjs <InvokeAI address> <folder>"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
async function api(method, path, body) {
  const r = await fetch(base + "/api/" + path, { method, body: body && JSON.stringify(body), headers: body ? { "Content-Type": "application/json" } : {} });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
for (const b of await api("GET", "v1/boards/?all=true")) if (/^Golem Studio/.test(b.board_name)) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", "v1/client_state/default/delete_by_key?key=golem-studio");

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
page.setDefaultTimeout(9000);
const errors = [], queued = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text()); });

/** `views` plain figures next to each other. The first has a red strap; the third is a little shorter when `uneven`. */
const figure = async (w, h, views, uneven) => {
  const data = await page.evaluate(([w, h, n, uneven]) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
    g.fillStyle = "#c8cacf"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const x = ((i + .5) * w) / n, k = h * (uneven && i === 2 ? .95 : 1), foot = h * .95, y = (v) => foot - k * v;
      g.fillStyle = "#7d6f78"; g.beginPath(); g.arc(x, y(.845), k * .05, 0, 7); g.fill();
      g.fillRect(x - k * .06, y(.79), k * .12, k * .39); g.fillRect(x - k * .055, y(.42), k * .045, k * .42); g.fillRect(x + k * .01, y(.42), k * .045, k * .42);
      if (!i) { g.fillStyle = "#a02030"; g.fillRect(x - k * .06, y(.3), k * .055, k * .03); }
    }
    return c.toDataURL("image/png").split(",")[1];
  }, [w, h, views, uneven]);
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(data, "base64")], { type: "image/png" }), "figure.png");
  return (await (await fetch(`${base}/api/v1/images/upload?image_category=other&is_intermediate=true`, { method: "POST", body: form })).json()).image_name;
};
const installed = Object.entries(MODELS).map(([k, m]) => ({ key: k, hash: "blake3:0", name: m.name, base: m.base, type: m.type, source: m.source }));
await page.route(/\/api\/v2\/models\/$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ models: installed }) }));
await page.route(/\/enqueue_batch$/, async (r) => {
  const body = JSON.parse(r.request().postData()), { nodes: n } = body.batch.graph;
  queued.push(structuredClone(body.batch));
  const made = n.settings.studio, step = VIEW_STEPS.find((s) => s.id === made.step), { width, height } = n.draw;
  for (const [id, node] of Object.entries(n)) {
    if (/^(img_|crop_|canvas_|paste_|core_metadata)/.test(node.type) || id === "grey") continue;
    const same = { id, is_intermediate: node.is_intermediate, use_cache: node.use_cache };
    if (id !== "new") delete n[id];
    else if (made.recipe === "views") n[id] = { ...same, type: "img_resize", image: { image_name: await figure(width, height, step.views.length, step.id === "bodies") }, width, height, board: node.board };
    else n[id] = { ...same, type: "blank_image", width, height, color: { r: 20, g: 160, b: 90, a: 255 }, mode: "RGB" };
  }
  body.batch.graph.edges = body.batch.graph.edges.filter(({ source: a, destination: b }) => n[a.node_id] && n[b.node_id] && (b.node_id !== "new" || b.field === "metadata"));
  body.batch.data[0] = body.batch.data[0].filter((d) => n[d.node_path]);
  return r.continue({ postData: JSON.stringify(body) });
});

let shots = 0;
const shot = async (name) => {
  const stray = (await page.evaluate(() => document.body.innerText)).match(/\b(null|undefined|NaN|\[object)\b/);
  if (stray) say(false, `${name} shows a stray "${stray[0]}"`);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/v${String(++shots).padStart(2, "0")}-${name}.png` });
};
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
/** Drag along points given in parts of the picture's width. */
const drag = async (points) => {
  await page.waitForTimeout(120);
  const at = await page.evaluate((all) => { const c = document.getElementById("cv"), r = c.getBoundingClientRect(), v = c.at; return all.map(([x, y]) => [r.left + (x - v.x) * v.k, r.top + (y - v.y) * v.k]); }, points);
  await page.mouse.move(...at[0]); await page.mouse.down();
  for (const q of at.slice(1)) await page.mouse.move(...q, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(80);
};
const pixel = (x, y) => page.evaluate(([x, y]) => { const c = document.getElementById("cv"), v = c.at, k = c.width / c.clientWidth; return [...c.getContext("2d").getImageData((x - v.x) * v.k * k, (y - v.y) * v.k * k, 1, 1).data].slice(0, 3); }, [x, y]);
const like = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 26);
const SKY = [200, 202, 207], GREEN = [20, 160, 90], BODY = [125, 111, 120], RED = [160, 32, 48];
const state = async () => Object.values(JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")).projects)[0].views;
const settled = () => page.waitForTimeout(700);
/** Press the button that draws a view. It opens by itself once it's there. */
const made = async (press, step) => { await click(press); await page.getByText(/^Drawing 1 /).waitFor(); await button(`Use this ${step}`).waitFor({ timeout: 30000 }); await page.waitForTimeout(500); };
const row = () => page.locator("#strip .th > button");
const uses = () => row().evaluateAll((all) => all.map((b) => b.getAttribute("aria-pressed")).join());
const firstTry = async (step) => { await button("Open try 1").waitFor({ timeout: 30000 }); await click("Open try 1"); await button(`Use this ${step}`).waitFor(); await page.waitForTimeout(500); };

// The character.
await page.goto(base + "/studio/");
await page.getByRole("button", { name: /^My first project/ }).click();
await page.getByText("Start with a picture").waitFor();
const start = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 1600, height: 900 }), g = c.getContext("2d"); g.fillStyle = "#557"; g.fillRect(0, 0, 1600, 900); g.fillStyle = "#dca"; g.fillRect(650, 60, 260, 800); return c.toDataURL("image/png").split(",")[1]; });
await page.locator("#stage input[type=file]").setInputFiles({ name: "character.png", mimeType: "image/png", buffer: Buffer.from(start, "base64") });
await page.locator("#cv").waitFor();
say(await button("Turnaround").getAttribute("aria-disabled") === "true", "an added picture counts as kept, and goes to Edit first");
await click("No changes needed");
await page.getByText("Draw a box around the character").waitFor();
say(await page.locator("#tools button").count() === 3 && await page.locator("#tools button:enabled").count() === 1, "it has three steps, and only the first is open");
say(await row().count() === 1 && await uses() === "true" && await page.getByText("Your references").isVisible() && !await page.locator("#tries").count(), "the row below has the kept picture, in use for the front view, and one view is drawn at a time");
await page.getByLabel("What does the character look like?").fill("A tall woman with gold armour on her left arm.");
for (const [label, says] of [["Draw a box around the character", /Everything outside the box is left out/], ["Is anything only on one side?", /wrong side once it draws the back and the sides/]]) {
  await page.locator("#side .row", { has: page.locator("h3", { hasText: label }) }).locator(".tip").hover();
  say(says.test(await page.locator("#tip").innerText()), `the question mark explains “${label}”`);
}
await page.mouse.move(5, 5);
await page.getByLabel("On the left").fill("a machine arm.");
await page.getByLabel("On the right").fill("a red boot");
await drag([[.4, .03], [.6, .54]]);
await shot("character");
await made("Make the front view", "front view");
say(queued.length === 1 && queued[0].data[0].every((d) => d.items.length === 1), "one picture is drawn, and it opens by itself");
say(!/✓/.test(await button("Front view").innerText()) && !await button("Back view").isEnabled(), "it only counts as done once it's used");
const g1 = queued[0].graph, p1 = g1.nodes.words.prompt;
say(g1.nodes.cut_1.bounding_box.x_min === 640 && g1.nodes.cut_1.bounding_box.x_max === 960 && g1.nodes.draw.width === 1024 && g1.nodes.draw.height === 1536, "the front view is drawn from what's in the box");
say(/<ref_image_0>/.test(p1) && /gold armour on her left arm/.test(p1) && /is an adult/.test(p1) && /A-pose/.test(p1), "with the words of the step, the person's own, and the ones that always go along");
say(/a machine arm on the right side of the picture, and a red boot on the left side of the picture\./.test(p1), "and where the parts of one side belong, seen from the front");
await shot("front-open");
await click("Lines");
// Again: as it was asked for, or with something that should be different.
await click("Try again");
await page.getByText(/^Drawing 1 /).waitFor(); await button("Use this front view").waitFor({ timeout: 30000 });
say(queued.length === 2 && queued[1].graph.nodes.words.prompt === p1 && queued[1].data[0][0].items[0] !== queued[0].data[0][0].items[0], "Try again draws one more from the same words");
await page.getByLabel("What should be different?").fill("The shoulder plates are larger.");
await click("Redraw");
await page.getByText(/^Drawing 1 /).waitFor(); await click("Front view");
say(await page.getByText(/^Drawing 1 /).isVisible() || await button("Use this front view").isVisible(), "pressing the step while it's drawn leads back to it");
await button("Use this front view").waitFor({ timeout: 30000 }); await page.waitForTimeout(500);
say(/Most important: The shoulder plates are larger\. The character is an adult/.test(queued[2].graph.nodes.words.prompt), "Redraw says what should be different");
await page.getByLabel("What should be different?").fill("");
await click("← Back to the tries");
say(await page.getByRole("button", { name: /^Open try/ }).count() === 3, "the ones before it are still there");
await click("Open try 3"); await button("Use this front view").waitFor(); await page.waitForTimeout(500);

// Change or remove.
await click("Change or remove");
say(await button("Change it").isDisabled() && await button("Remove it").isDisabled(), "nothing painted, nothing to change");
await drag([[.4, .98], [.48, .98]]);
await shot("painted");
await page.locator("#tries").fill("2");
await click("Remove it");
await button("Open try 2").waitFor({ timeout: 30000 });
const gone = queued.at(-1).graph.nodes;
say(gone.shown && /only what is around it/.test(gone.words.prompt) && !/Remove what/.test(gone.words.prompt), "what's removed is hidden from the model, which would copy it");
await shot("removed-tries");
await click("Open try 2");
await button("Use this front view").waitFor(); await page.waitForTimeout(600);
say(like(await pixel(.44, .98), GREEN) && like(await pixel(.5, .7), BODY), "the redrawn part is in the picture, and the rest is as it was");
await page.locator("#undo").click(); await page.waitForTimeout(600);
say(like(await pixel(.44, .98), RED), "Undo brings the picture from before back");
await page.locator("#redo").click(); await page.waitForTimeout(600);
say(like(await pixel(.44, .98), GREEN), "and Redo the changed one");

const flat = await page.evaluate(async () => {
  const { lift } = await import(new URL("fixes.js", document.querySelector("script[type=module]").src).href), c = Object.assign(document.createElement("canvas"), { width: 300, height: 300 }), g = c.getContext("2d");
  g.fillStyle = "#c8c8cd"; g.fillRect(0, 0, 300, 300); g.fillStyle = "#803030"; g.fillRect(105, 105, 90, 90);
  const loop = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]].map(([x, y]) => [x / 300, y / 300]);
  return [lift(c, loop(100, 200)).flat, lift(c, loop(120, 200)).flat];
});
say(flat[0] && !flat[1], "a loop close around a part needs no filling in, and one through the figure does");

// Move: the head goes up and to the side, over plain background, so nothing has to be drawn.
await click("Move");
await drag([[.38, .05], [.62, .05], [.62, .2363], [.38, .2363], [.38, .05]]);
await page.getByText("Drag it where you want it").waitFor();
await drag([[.5, .16], [.8, .2]]);
await shot("move");
const before = queued.length;
await click("Put it here");
await page.getByText("Draw a loop around the part").waitFor(); await settled();
say(like(await pixel(.8, .18), BODY) && like(await pixel(.5, .13), SKY), "a moved part is in its new place, with the background where it was");
await click("Move"); await click("Move");
await drag([[.42, .45], [.58, .45], [.58, .6], [.42, .6], [.42, .45]]);
await page.getByText("Drag it where you want it").waitFor();
await drag([[.5, .52], [.15, .6]]);
await click("Put it here");
await button("Open try 1").waitFor({ timeout: 30000 });
say(queued.length === before + 1 && queued.at(-1).graph.nodes.settings.studio.step === "front", "a gap in the figure is filled in by the model");
await click("Open try 1"); await page.waitForTimeout(700);
say(like(await pixel(.5, .52), GREEN) && like(await pixel(.15, .6), BODY), "and the part that was moved is left alone");
await shot("gap-filled");

// Take from another try.
await click("Take from another try");
await button("Try 1").click();
await drag([[.4, .52], [.6, .52]]); await drag([[.42, .55], [.58, .55]]);
await shot("from-another");
say(like(await pixel(.5, .53), BODY), "the other try shows where it's painted");
await click("Keep it"); await page.waitForTimeout(1200);
say(like(await pixel(.5, .53), BODY) && like(await pixel(.15, .6), BODY), "and is part of the picture after that");
await click("← Back to the tries"); await page.waitForTimeout(400);
say(await page.getByRole("button", { name: /^Open try/ }).count() === 4, "the changed one is among the tries");
await firstTry("front view");

// Back and sides.
const fixed = (await state()).pick.front;
await click("← Back to the tries");
await click("Open try 2"); await button("Use this front view").waitFor();
await click("← Back to the tries");
say(await page.locator(`canvas[data-name="${fixed}"]`).count() === 1, "a fixed picture stays among the tries when another is picked");
await page.locator(`canvas[data-name="${fixed}"]`).click();
const drawnSoFar = queued.length;
await click("Use this front view");
// The back: nothing starts by itself, and a picture of the person's own can be used for it.
await page.getByText("Drawn from your front view", { exact: true }).waitFor(); await settled(); await settled();
say(queued.length === drawnSoFar && await uses() === "false", "using a view goes to the next step and draws nothing by itself");
const own = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 1000, height: 1200 }), g = c.getContext("2d"); g.fillStyle = "#353"; g.fillRect(0, 0, 1000, 1200); g.fillStyle = "#dca"; g.fillRect(400, 100, 200, 1000); return c.toDataURL("image/png").split(",")[1]; });
await page.locator("#bar input[type=file]").setInputFiles({ name: "back.png", mimeType: "image/png", buffer: Buffer.from(own, "base64") });
await page.waitForFunction(() => document.querySelectorAll("#strip .th > button").length === 2);
say(await uses() === "false,false" && await page.getByText("Drawn from your front view", { exact: true }).isVisible(), "an added picture comes into the row, and isn't used until it's clicked");
await row().last().click();
await page.getByText("Drawn from your front view and your picture").waitFor();
say(await uses() === "false,true" && await page.getByText("✓ In use").count() === 1, "a click uses it, and shows it");
await drag([[.35, .05], [.65, 1.15]]);
await shot("back-reference");
await row().last().click(); await page.waitForTimeout(200);
say(await uses() === "false,false" && await page.getByText("Drawn from your front view", { exact: true }).isVisible(), "another click goes without it");
await row().last().click(); await page.waitForTimeout(200);
await made("Make the back view", "back view");
await shot("back");
const withOwn = queued.at(-1).graph.nodes, st = await state();
say(withOwn.like_1.image.image_name === st.refs.back[0] && withOwn.cut_1.bounding_box.x_min === 350 && withOwn.like_2.image.image_name === st.pick.front && !withOwn.cut_2, "the back is drawn from what's in its box, and from the front view");
say(/^The character from <ref_image_1>, seen from directly behind/.test(withOwn.words.prompt) && /copy the outfit.*from <ref_image_0>/.test(withOwn.words.prompt), "and each of them is given its part");
say(/a machine arm on the left side of the picture, and a red boot on the right side/.test(queued.at(-1).graph.nodes.words.prompt), "seen from behind they are the other way round");
// Someone who moves on while a small fix is being saved is left where they are, and nothing else changes.
const backWas = (await state()).pick.back, moveHead = async () => {
  await click("Move");
  await drag([[.38, .05], [.62, .05], [.62, .2363], [.38, .2363], [.38, .05]]);
  await drag([[.5, .16], [.8, .2]]);
};
const slow = async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.fallback(); };
await moveHead();
await page.route("**/images/upload*", slow);
await click("Put it here");
await click("Front view"); await page.waitForTimeout(2600);
let now = await state();
say(await button("Use this front view").isVisible() && now.pick.back === backWas && now.pick.front === fixed && now.mine.back.length === 1, "a fix that is saved after going to another step waits there among the tries");
await page.unroute("**/images/upload*", slow);
await click("Back view");
await moveHead();
const address = page.url(), sent = page.waitForResponse((r) => r.url().includes("images/upload"));
await page.route("**/api/v1/images/**", slow);
await click("Put it here");
await sent;
await page.locator("#home-open").click(); await page.waitForTimeout(2600);
await page.unroute("**/api/v1/images/**", slow);
const known = JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")).projects;
say(Object.values(known).filter((p) => p.views).length === 1 && !("null" in known) && (await state()).pick.back === backWas, "and one that is saved after leaving the project changes nothing");
await page.goto(address);
await page.getByRole("button", { name: /^Turnaround/ }).click();
await button("Use this back view").waitFor();
// The same while tries are being sent off: to another step, and out of the project.
const sending = "**/enqueue_batch", steady = async () => { const s = await state(); return s.pick.back === backWas && s.pick.front === fixed; };
await click("Change or remove");
await page.getByLabel("What should be there?").fill("A belt.");
await drag([[.45, .5], [.55, .5]]);
await page.route(sending, slow);
const setsWas = (await state()).sets;
await click("Change it");
await click("Front view"); await page.waitForTimeout(3000);
now = await state();
say(await button("Use this front view").isVisible() && await steady() && now.sets.back.length === setsWas.back.length + 1 && now.sets.front.length === setsWas.front.length, "a change sent off just before going to another step ends up in its own step");
await click("Back view"); await click("← Back to the tries");
await click("Make another back view");
await page.locator("#home-open").click(); await page.waitForTimeout(3000);
await page.unroute(sending, slow);
say((await state()).sets.back.length === setsWas.back.length + 2 && await steady(), "and new tries sent off just before leaving the project are there on the way back");
await page.goto(address);
await page.getByRole("button", { name: /^Turnaround/ }).click();
await button("Use this back view").waitFor(); await settled();
const backNow = (await state()).pick.back;
say(backNow !== backWas && !(await state()).due.back, "where the one drawn meanwhile is open");
// Back shows the picture from before a fix again; using it then approves that one, not the fixed one.
await moveHead();
await click("Put it here"); await page.getByText("Draw a loop around the part").waitFor(); await settled(); await settled();
const moved = (await state()).pick.back;
await click("← Back"); await settled();
await click("Use this back view"); await settled(); await settled();
now = await state();
say(moved !== backNow && now.pick.back === backNow && now.mine.back.includes(moved), "what's on screen is what gets approved, also after going Back");
await made("Make the pair of side views", "pair of side views");
const sides = queued.at(-1).graph.nodes;
say(sides.like_1.image.image_name === (await state()).pick.front && sides.like_2.image.image_name === (await state()).pick.back && /<ref_image_1>/.test(sides.words.prompt), "the sides are drawn from the approved front and back");
await click("Swap the two sides"); await settled();
say((await page.locator(".names button").allInnerTexts()).join() === "Right side,Left side", "the sides can be swapped");
say(/LEFT edge of the picture.*RIGHT edge of the picture.*back to back/.test(sides.words.prompt), "and the words say which way each of them faces");
// Turning one around mirrors it in its place. The first figure has a red strap on one leg.
const legs = async () => [like(await pixel(.22, .665), RED), like(await pixel(.28, .665), RED)].join(), other = await pixel(.75, .5), sidesWas = (await state()).pick.sides;
const strapWas = await legs();
await click("Turn one around");
await page.locator(".panel").getByRole("button", { name: "Right side", exact: true }).click();
await page.getByText("Turning it around").waitFor({ state: "detached" }); await settled(); await settled();
say(strapWas === "true,false" && await legs() === "false,true" && like(await pixel(.75, .5), other), "one figure can be turned around, and the other stays as it is");
say((await state()).pick.sides !== sidesWas && (await page.locator(".names button").allInnerTexts()).join() === "Right side,Left side", "it keeps the names of the sides");
await shot("turned");
await click("Undo"); await settled(); await settled();
say((await state()).pick.sides === sidesWas && await legs() === strapWas, "and Undo turns it back");
await click("Turn one around");
await click("Redraw one view");
await page.locator(".panel").getByRole("button", { name: "Left side" }).click();
await shot("redraw");
await click("Redraw: left side");
await button("Open try 1").waitFor({ timeout: 30000 });
const one = queued.at(-1).graph.nodes;
say(/left side in full profile/.test(one.words.prompt) && one.like.image.image_name === (await state()).pick.front, "one view is redrawn with the front to go by");
say(one.clear && !one.shown, "with an empty place, not a grey one");
say(one.also.image.image_name === (await state()).pick.back && /nearest the camera: a machine arm\./.test(one.words.prompt) && !/nearest the camera: a red boot/.test(one.words.prompt), "and the back, and the parts of that side");
const empty = await page.evaluate(async (name) => { const i = await createImageBitmap(await (await fetch(`/api/v1/images/i/${name}/full`)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d"); g.drawImage(i, 0, 0); return [.25, .75].map((x) => [...g.getImageData(i.width * x, i.height / 2, 1, 1).data].slice(0, 3)); }, one.clear.image.image_name);
say(empty.some((c) => like(c, SKY)) && empty.some((c) => like(c, BODY)), "the model sees the sheet with that figure taken out");
await click("Open try 1"); await page.waitForTimeout(700);
say(like(await pixel(.75, .5), GREEN) && like(await pixel(.25, .5), BODY), "and the other view stays as it was");
await click("Use this pair of side views");
say(await page.locator("#stages [aria-current=step]").getAttribute("aria-label") === "Body reference" && await page.locator("#tools button").count() === 2, "the last one leads on to the next stage, which has two steps");

// The body.
say(await button("Make the body").isDisabled() && await button("Make the body").getAttribute("title") === "First say whose body it is", "it asks whose body it is before it draws one");
await page.getByText("A man's", { exact: true }).click();
await made("Make the body", "body");
say(/mannequin/.test(queued.at(-1).graph.nodes.words.prompt) && !/gold armour/.test(queued.at(-1).graph.nodes.words.prompt), "the plain body is a blank mannequin, without the outfit's words");
say(/not a suit/.test(queued.at(-1).graph.nodes.words.prompt) && !/body suit|small bun/.test(queued.at(-1).graph.nodes.words.prompt) && /The character is a man\./.test(queued.at(-1).graph.nodes.words.prompt), "not in a suit, and it says whose body it is");
await click("The words and pictures it uses");
say(await page.locator("#behind").innerText() === "← Back to the body", "Back goes from there to the picture again");
await page.locator("#behind").click(); await button("Use this body").waitFor(); await click("The words and pictures it uses");
await page.getByText("A man's", { exact: true }).click();
await shot("whose-body");
await page.getByText("Your own words").click();
await page.getByLabel("What should the body look like?").fill("Covered in scales.");
await made("Make another body", "body");
say(/The character is a man\. Covered in scales\. The character is an adult/.test(queued.at(-1).graph.nodes.words.prompt), "or what the person says, still an adult, and a man once that was said");
await click("← Back to the tries");
say(await page.getByRole("button", { name: /^Open try/ }).count() === 2, "and the first body is still there");
await shot("body-tries");
await firstTry("body");
await click("Use this body");
await made("Make the body turnaround", "body turnaround");
await page.getByText(/The heights differ by [45](\.\d)?%/).waitFor();
say(await page.locator(".names button").count() === 4, "the four views have their names, and it says how much the heights differ");
await page.locator(".names button").nth(2).click();
await shot("body-views");
await click("Move");
await drag([[.05, .02], [.2, .02], [.2, .98], [.05, .98], [.05, .02]]);
await button("Put it here").waitFor();
await button("← Back").click();
say(!(await button("Use this body turnaround").isDisabled()) && !(await button("Put it here").count()), "Back lets go of a lifted part");
await click("Turnaround"); await click("Side views");
await click("Redraw one view");
say(await button("Redraw: left side").isVisible(), "a view chosen in one step doesn't carry over to a step with fewer views");
await click("Body reference");
await button("Use this body turnaround").waitFor();
await page.reload();
await click("Body reference");
await button("Use this body turnaround").waitFor();
say(true, "after a reload it goes on where it was");
await click("Use this body turnaround");
await page.getByText("Your reference is ready").waitFor();
say(await page.locator(".finals img").count() === 5, "at the end all five pictures are there");
await shot("ready");
let saved = 0;
page.on("download", () => { saved += 1; });
await click("Download"); await page.waitForTimeout(1500);
say(saved === 5, `Download saves them (${saved})`);
const stageLine = async () => (await page.locator("#stages button").evaluateAll((all) => all.map((b) => `${b.innerText.replace(/\s+/g, " ")}${b.getAttribute("aria-disabled") ? " (grey)" : ""}`))).join("|");
const allDone = "✓ Concept art Done|✓ Turnaround Done|✓ Body reference Done|4 Base mesh & rig 0 of 4 done|5 Animation Video clips";
say(await stageLine() === allDone, "both stages are done, and the base mesh is open");
await click("← Back to Body turnaround");
await button("Use this body turnaround").waitFor();
// Another try of a view that was approved: everything goes by the approved one until the new one is used.
const frontWas = (await state()).used.front, drawnFrom = () => Object.values(queued.at(-1).graph.nodes).map((n) => n.image?.image_name);
await click("Turnaround"); await click("Front view");
await button("Use this front view").waitFor();
await button(/^(Try again|Redraw)$/).click(); await page.getByText(/^Drawing 1 /).waitFor();
await click("Back view");                                  // it comes in while another step is open
await button("Use this back view").waitFor(); await page.waitForTimeout(4000);
await click("Front view"); await button("Use this front view").waitFor(); await settled();
const frontNew = (await state()).pick.front;
say(frontNew !== frontWas && (await state()).used.front === frontWas && await stageLine() === allDone, "another try of an approved view opens, and doesn't count as approved");
await click("Back view"); await button("Use this back view").waitFor();
await button(/^(Try again|Redraw)$/).click(); await page.getByText(/^Drawing 1 /).waitFor(); await button("Use this back view").waitFor({ timeout: 30000 }); await settled();
say(drawnFrom().includes(frontWas) && !drawnFrom().includes(frontNew), "the back is still drawn from the approved front");
await click("Front view"); await button("Use this front view").waitFor(); await click("Use this front view"); await settled();
say((await state()).used.front === frontNew, "until the new one is used");
await click("Body reference"); await click("Body turnaround");
await button("Use this body turnaround").waitFor();
// Back through every step of the stage, up to the first stage.
const names = [];
let lit = true;
for (let i = 0; i < 20 && !await page.getByText("What should change?").isVisible(); i++) {
  const to = (await page.locator("#behind").innerText()).replace("← Back to ", "");
  names.push(to); await page.locator("#behind").click(); await page.waitForTimeout(300);
  if (!/^the /.test(to)) lit &&= await page.locator("#tools [aria-pressed=true]").getAttribute("aria-label") === to;
}
say(names.filter((n) => !/^the /.test(n)).join() === "Plain body,Side views,Back view,Front view,Edit" && names.every((n) => !/^the /.test(n) || n === "the tries"), `Back goes through the steps one by one (${names.join(", ")})`);
say(lit, "and the step on screen is the one that's lit");
say(await stageLine() === allDone, "and nothing closes on the way");
say(await page.locator("#family").isVisible() && await button("Edit").getAttribute("aria-pressed") === "true" && await button("Go on to Turnaround").isVisible(), "Edit has the picture it all began with");
await click("Base mesh & rig");
say(await page.getByRole("radio", { name: "A man's" }).isChecked(), "the base mesh starts with whose body it is");
await click("Concept art"); await settled();
await page.getByText("About this picture").click();
await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
const name = await page.locator(".file-name").innerText();
await click("Copy");
await page.getByText("The file name is copied").waitFor();
say(/^golem-studio-\d{4}-\d\d-\d\d-[0-9a-f]{8}\.png$/.test(name) && await page.evaluate(() => navigator.clipboard.readText()) === name, "a picture shows its file name, and Copy copies it");
await shot("file-name");
// Begun again with another character: the tries from before still open, and picking one changes nothing in the new run.
await page.getByRole("button", { name: /^Turnaround/ }).click();
await click("Front view");
await click("The words and pictures it uses");
await click("Start over"); await page.waitForTimeout(400);
say(/^✓ Concept art Done\|2 Turnaround 0 of 3 done\|3 Body reference 0 of 2 done \(grey\)/.test(await stageLine()), "Start over empties both stages, and the concept art stays done");
await click("Concept art");
await page.getByText("Edit history").click();
await page.locator("#side .tree button", { hasText: "Back" }).first().click(); await page.waitForTimeout(500);
say(await page.locator("#cv").isVisible() && !await button("Use this back view").count(), "after Start over the old views still open, as loose pictures");
say(!Object.keys((await state())?.pick || {}).length, "and don't end up in the new run");
await page.setViewportSize({ width: 420, height: 900 });
await page.getByRole("button", { name: /^Turnaround/ }).click(); await page.waitForTimeout(400);
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits a narrow window");
await shot("narrow");

say(!errors.length, `no errors in the browser${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
await browser.close();
process.exit(failed ? 1 : 0);
