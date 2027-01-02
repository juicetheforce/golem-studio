// Cloud sessions only (needs node and Playwright): a weapon or prop from "What do you want to create?" to the downloaded GLB, in a real browser
// against a real, running InvokeAI. Use a throwaway root: it empties the page's boards first. Nothing is drawn: the drawings are made here.
//   node tests/check-prop.mjs http://127.0.0.1:9190 <folder for screenshots> [a GLB file of your own to try as well]
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { blockout, measured } from "../web/prop/blockout.js";
import { read } from "../web/prop/read.js";
import { ready, normals } from "../web/prop/shape.js";
import { write } from "../web/prop/write.js";
import { MODELS } from "../web/recipes.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out, mine] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-prop.mjs <InvokeAI address> <folder> [model.glb]"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(method, path, body) {
  const r = await fetch(base + "/api/" + path, { method, body: body instanceof FormData ? body : body && JSON.stringify(body), headers: body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {} });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
const KEY = "v1/client_state/default/%s_by_key?key=golem-studio";
const state = async () => { await wait(700); return JSON.parse(await api("GET", KEY.replace("%s", "get"))); };

// --- a sword, drawn from the side, the front and the top, and as a model that lies askew in its file ------------
const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcs[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), a = Buffer.alloc(4), b = Buffer.alloc(4); a.writeUInt32BE(data.length); b.writeUInt32BE(crc(body)); return Buffer.concat([a, body, b]); };
function png({ data, width, height }) {
  const head = Buffer.alloc(13), rows = [];
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  for (let y = 0; y < height; y++) rows.push(Buffer.from([0]), Buffer.from(data.buffer, y * width * 4, width * 4));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
function drawn(width, height, colour) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...(colour(x, y) || [200, 200, 205]), 255], (y * width + x) * 4);
  return { data, width, height };
}
const blade = (x, y) => y > 60 && y <= 520 && Math.abs(x - 256) < 34 * Math.min(1, (y - 60) / 90), guard = (x, y) => y > 520 && y <= 556 && Math.abs(x - 256) < 120, grip = (x, y) => y > 556 && y < 710 && Math.abs(x - 256) < 17;
const side = drawn(512, 768, (x, y) => (blade(x, y) ? [150, 160, 175] : guard(x, y) ? [150, 110, 40] : grip(x, y) ? [70, 45, 30] : null));
const ends = drawn(768, 512, (x, y) => (x < 384 ? Math.abs(x - 192) < (y < 350 ? 5 : 12) && y > 30 && y < 480 : Math.abs(y - 256) < 12 && Math.abs(x - 576) < 80) ? [120, 120, 130] : null);
const sword = ready(blockout(measured(side, ends))), lying = Float32Array.from(sword.p);
// Its length along x and its point towards -x, two metres long, away from the middle.
for (let i = 0; i < sword.n; i++) { const [x, y, z] = [0, 1, 2].map((k) => sword.p[i * 3 + k]); lying.set([5 - y * 2, 3 + z * 2, x * 2], i * 3); }
const parts = [{ id: 1, name: "model" }], label = new Uint8Array(sword.tris).fill(1);
const glb = Buffer.from(write(sword, { p: lying, normal: normals(sword, lying), label, parts, name: "sword" }));
writeFileSync(`${out}/sword.glb`, glb); writeFileSync(`${out}/broken.glb`, glb.subarray(0, 900)); writeFileSync(`${out}/notes.txt`, "no model");

async function add(board, file) {
  const form = new FormData();
  form.append("file", new Blob([png(file)], { type: "image/png" }), "a.png");
  return (await api("POST", `v1/images/upload?image_category=user&is_intermediate=false&board_id=${board}`, form)).image_name;
}
for (const b of (await api("GET", "v1/boards/?all=true")).filter((x) => /^Golem Studio/.test(x.board_name))) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", KEY.replace("%s", "delete"));

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), page = await browser.newPage({ viewport: { width: 1500, height: 1050 } }), errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/styles\/|404/.test(m.text())) errors.push(m.text()); });
const shot = async (name) => { await wait(350); await page.screenshot({ path: `${out}/${name}.png` }); };
const button = (name) => page.getByRole("button", { name, exact: true }), side_ = page.locator("#side"), press = (name) => side_.getByRole("button", { name, exact: true }).click();
const until = async (test, what) => { for (const end = Date.now() + 15000; Date.now() < end;) { if (await test().catch(() => false)) return true; await wait(150); } console.log("   waited for:", what); return false; };
const sees = (text, where = page) => until(() => where.getByText(text).first().isVisible(), String(text));
const size = async () => (await page.locator(".room .size").innerText()).match(/([\d.]+ \w+) high, ([\d.]+ \w+) wide, ([\d.]+ \w+) thick/)?.slice(1) || [];
const inside = (s) => { const [n, unit] = (s || "0 m").split(" "); return +n * { m: 1, cm: .01, mm: .001 }[unit]; };
/** A slider to a value, as a drag of it. */
const slide = (id, value) => side_.locator(`[data-id="${id}"]`).evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); }, value);
const room = async () => { const b = await page.locator(".room .body3d").boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height, w: b.width }; };
const step = (name) => page.locator("#tools").getByRole("button", { name, exact: true });
const bring = async (file) => { await page.locator("#stage input[type=file][accept^='.glb'], #side input[type=file][accept^='.glb']").first().setInputFiles(file); };

// --- the question ------------------------------------------------------------------------------------------------
await page.goto(base + "/studio/");
await button("New project").click();
await page.locator("#name").fill("Armory");
await button("Go on").click();
say(await sees("What do you want to create?"), "a new project asks what to create");
say((await page.locator(".kind strong").allInnerTexts()).join() === "Character,Weapon or prop", "it offers what works, and nothing else");
await shot("01-question");
await button("Weapon or prop").click();
say((await page.locator(".plan li strong").allInnerTexts()).join() === "Concept art,Turnaround,High poly", "it shows the stages before anything is made");
say(await page.locator("#task-name").inputValue() === "Armory", "the name starts as the project's");
await page.locator("#task-name").fill("Short sword");
await shot("02-weapon");
await wait(7000);          // a look at the engine comes by meanwhile
say(await page.locator("#task-name").inputValue() === "Short sword", "what's typed stays there");
await button("Create it").click();
say(await sees("Start with a picture"), "the task opens at Concept art");
say((await page.locator("#stages strong").allInnerTexts()).join() === "Concept art,Turnaround,High poly", "with the stages of a weapon");
const id = new URL(page.url()).hash.replace("#project-", "");
say((await state()).projects[id].kind === "weapon", "what it is, is kept with the task");
say(!/character|wizard/i.test(await side_.innerText()) && !/wizard/.test(await page.locator("#want").getAttribute("placeholder")), "nothing in the panel is about a character");
await shot("03-concept");

// --- straight to a model of one's own ------------------------------------------------------------------------------
await button("I already have a 3D model").click();
say(await sees("Bring in a 3D model") && await step("First model").getAttribute("aria-pressed") === "true", "someone who has a 3D model goes straight to bringing it in");
await bring(`${out}/notes.txt`);
say(await sees("That isn't a GLB file", side_), "another file is refused, and says why");
await bring(`${out}/broken.glb`);
say(await until(async () => /damaged|cut off|complete|isn't a GLB/i.test(await side_.locator(".note").innerText()), "the message"), "so is a damaged one");
console.log("   it says:", await side_.locator(".note").innerText());
await bring(`${out}/sword.glb`);
say(await until(() => page.locator(".room .body3d").isVisible(), "the model"), "a GLB opens in 3D");
await wait(900);
let [high, wide, thick] = (await size()).map(inside);
say(Math.abs(high - 2) < .05 && wide < .8 && thick < wide, `it stands up, as large as its file says: ${(await size()).join(", ")}`);
await shot("04-first-model");

// --- the drawings, as if they had been approved ---------------------------------------------------------------------
const names = { side: await add(id, side), ends: await add(id, ends) };
await page.goto("about:blank");
const s = await state();
Object.assign(s.projects[id], { edited: true, views: { id: "v", step: "ends", from: names.side, box: null, who: "", words: {}, kind: "blank", sets: {}, pick: { alone: names.side, side: names.side, ends: names.ends }, used: { alone: names.side, side: names.side, ends: names.ends }, swapped: [] } });
await api("POST", KEY.replace("%s", "set"), JSON.stringify(s));
await page.goto(`${base}/studio/#project-${id}`);
await step("Blockout").click();
say(await until(() => page.locator(".room .body3d").isVisible(), "the blockout"), "the blockout is made from the drawings");
await wait(2500);
await shot("05-blockout");
const long = side_.locator('[data-id="long"]');
await long.fill("90"); await long.press("Tab");
say(await until(async () => Math.abs(inside((await size())[0]) - .9) < .01, "90 cm"), "its length is what's typed");
const before = (await size()).map(inside);
await slide("thick", 1);
await wait(300);
say(Math.abs(inside((await size())[2]) / before[2] - 2) < .15, "the thickness slider changes only that");
await button("Undo").click();
await wait(300);
say(Math.abs(inside((await size())[2]) - before[2]) < .002, "and Undo puts it back");
await side_.locator('[data-id="beside"]').selectOption("none");
await wait(400);
await shot("06-blockout-alone");
await long.fill("100");
await press("Size is right");          // the field is left by this very click
say(await until(async () => await step("First model").getAttribute("aria-pressed") === "true", "First model"), "a click on the button right after typing counts");
say(await until(async () => Math.abs(inside((await size())[0]) - 1) < .01, "1 m"), "and the model that was brought in gets that size");

// --- several models --------------------------------------------------------------------------------------------------
await press("Use the blockout");
say(await until(async () => await side_.locator(".takes > div").count() === 2, "two models"), "the blockout can be a start too");
await wait(800);
await shot("07-two-models");
await side_.getByRole("button", { name: "Pick sword", exact: true }).click();
await wait(600);
await press("Upside down"); await wait(300); await button("Undo").click(); await wait(300);
await slide("lean", 20); await wait(300); await button("Undo").click(); await wait(300);
say((await state()).projects[id].high.models.every((m) => m.b.lean === 0), "turning it can be undone");
await press("Go on with this one");

// --- parts --------------------------------------------------------------------------------------------------------------
say(await sees("Whole model", side_), "a model that is one piece starts as one part");
const at = await room();
await page.mouse.click(at.x, at.y);
say(await until(() => side_.getByRole("button", { name: "Cut in two" }).isVisible(), "the part's buttons"), "a click on the model picks the part");
await press("Cut in two");
await slide("cut-where", .29);
await shot("08-cutting");
await press("Cut here");
say(await until(async () => await side_.locator(".parts button").count() === 2, "two parts"), "a cut makes two parts");
await side_.locator(".parts button").first().click();
const field = side_.locator("#part-name");
await field.fill("Blade");
await side_.locator(".parts button").nth(1).click();
say(await until(async () => (await side_.locator(".parts").innerText()).includes("Blade"), "the name"), "a name is kept when the next part is clicked right after");
await button("Undo").click();
say(await until(async () => !(await side_.locator(".parts").innerText()).includes("Blade"), "no name"), "Undo takes the name back");
await button("Redo").click();
await side_.locator(".parts button").nth(1).click();
await press("Paint");
await slide("brush", .03);
const label_ = async () => (await state()).projects[id].high.models.find((m) => m.b.name === "sword").b;
const ops = (await label_()).ops.length;
await page.mouse.move(at.x, at.y - at.h * .1);
await page.mouse.down(); await page.mouse.move(at.x, at.y - at.h * .05, { steps: 5 }); await shot("09-painting"); await page.mouse.up();
say((await label_()).ops.length === ops + 1, "painting gives a part what's painted over");
// Leaving in the middle of a stroke.
await page.mouse.move(at.x, at.y + at.h * .1); await page.mouse.down(); await page.mouse.move(at.x, at.y + at.h * .15, { steps: 3 });
await page.evaluate(() => document.querySelector("#tools button").click());
await wait(300); await page.mouse.up();
say(await step("Blockout").getAttribute("aria-pressed") === "true", "leaving the step in the middle of a stroke goes where it was asked to");
await step("Parts").click();
await button("Undo").click(); await wait(200); await button("Undo").click(); await wait(300);
say((await label_()).ops.length === ops, "and both strokes can be undone");
await step("Parts").click().catch(() => {});
await press("Parts are right");

// --- its shape -----------------------------------------------------------------------------------------------------------
say(await until(async () => await step("Shape it").getAttribute("aria-pressed") === "true", "Shape it"), "then it can be shaped");
const pickPart = async (name) => { await side_.locator('[data-id="which"]').selectOption({ label: name }); await wait(250); };
await pickPart("Blade");
const tall = inside((await size())[0]);
await slide("long", 1); await wait(300);
say(inside((await size())[0]) > tall * 1.2, "a part gets longer, and what's attached to it goes along");
await button("Undo").click(); await wait(300);
await slide("bend", .5); await wait(200); await slide("thick", 1.5); await wait(200); await slide("angle", 12); await wait(300);
await shot("10-shaped");
say(Object.keys((await label_()).shape).length === 1, "only that part changed");
await press("Reset"); await wait(300);
say(await side_.getByRole("button", { name: "Reset", exact: true }).isDisabled(), "Reset puts the part back");
await press("Grab");
await page.mouse.move(at.x, at.y - at.h * .2); await page.mouse.down(); await page.mouse.move(at.x + 60, at.y - at.h * .2, { steps: 6 }); await page.mouse.up();
say((await label_()).grabs.length === 1, "the model can be pulled by hand");
await shot("11-pulled");
await page.mouse.move(at.x, at.y + at.h * .2); await page.mouse.down(); await page.mouse.move(at.x + 30, at.y + at.h * .2, { steps: 3 });
await page.evaluate(() => { location.hash = ""; });
await wait(900); await page.mouse.up();
say((await label_()).grabs.length === 2, "a pull that's still going on when the task is left is kept");
await page.evaluate((h) => { location.hash = h; }, `#project-${id}`);
say(await until(async () => await step("Shape it").getAttribute("aria-pressed") === "true", "Shape it"), "the task opens where it was left");
await until(() => page.locator(".room .body3d").isVisible(), "the model");
await button("Drawing").click();
await shot("12-drawing");
await button("Drawing").click();

// --- the file -----------------------------------------------------------------------------------------------------------------
await press("Approve the shape");
say(await sees("The shape is approved", side_), "it can be approved");
await wait(400);
await shot("13-approved");
const [saved] = await Promise.all([page.waitForEvent("download"), press("Download it as GLB")]), bytes = readFileSync(await saved.path());
writeFileSync(`${out}/saved.glb`, bytes);
const got = read(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < got.n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], got.p[i]); hi[i % 3] = Math.max(hi[i % 3], got.p[i]); }
say(saved.suggestedFilename() === "short-sword.glb" && got.pieces.length === 2 && got.pieces.some((p) => p.name === "Blade"), "the file is named after the task, and its parts after the parts");
say(Math.abs(lo[1]) < 1e-4 && Math.abs(hi[1] - 1) < .05 && Math.abs(lo[0] + hi[0]) < 1e-3, `it stands on the ground at 0, in metres: ${hi.map((v, k) => (v - lo[k]).toFixed(3)).join(" × ")}`);
say(got.idx.length === sword.idx.length, "no triangle got lost");
say((await page.locator("#stages button").last().getAttribute("class")) === "ok", "the stage is done");

// --- the turnaround, and the other kind -----------------------------------------------------------------------------------------
await page.locator("#stages").getByRole("button", { name: "Turnaround", exact: true }).click();
say((await page.locator("#tools button").allInnerTexts()).map((t) => t.split("\n")[0]).join().includes("Isolate"), "Turnaround has the steps of a weapon");
await step("Side view").click();
await shot("14-side-view");
await button("The words and pictures it uses").click();
await wait(300);
await shot("15-side-words");
say(await side_.getByText("How should it lie in the picture?").isVisible() && !/character/i.test(await side_.innerText()), "and asks about the object, not about a character");
await page.locator("#task-new").click();
await button("Character").click();
await page.locator("#task-name").fill("Guard");
await button("Create it").click();
await sees("Start with a picture");
say((await page.locator("#stages strong").count()) === 5 && await page.getByText("Take one from another task").count() === 0, "a character has its own five stages");
await page.locator("#inside").click();
await until(async () => await page.locator("#home .project").count() === 2, "two tasks");
say(/^Weapon or prop/.test(await page.locator("#home .project", { hasText: "Short sword" }).locator(".about .dim").innerText()), "a project's page says what each task makes");
await shot("16-project");

// --- from a picture to the blockout, with the drawing itself left out -----------------------------------------------------------
const loose = async (file) => { const form = new FormData(); form.append("file", new Blob([png(file)], { type: "image/png" }), "a.png"); return (await api("POST", "v1/images/upload?image_category=other&is_intermediate=true", form)).image_name; };
const installed = Object.entries(MODELS).map(([k, m]) => ({ key: k, hash: "blake3:0", name: m.name, base: m.base, type: m.type, source: m.source })), queued = [];
await page.route(/\/api\/v2\/models\/$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ models: installed }) }));
await page.route(/\/enqueue_batch$/, async (r) => {
  const body = JSON.parse(r.request().postData()), { nodes: n } = body.batch.graph, { width, height } = n.draw, { step: at } = n.settings.studio;
  queued.push(structuredClone(body.batch.graph));
  for (const [id, node] of Object.entries(n)) {
    if (/^(img_|crop_|canvas_|paste_|core_metadata)/.test(node.type) || id === "grey") continue;
    if (id !== "new") delete n[id];
    else n[id] = { id, is_intermediate: node.is_intermediate, use_cache: node.use_cache, type: "img_resize", image: { image_name: await loose(at === "ends" ? ends : side) }, width, height, board: node.board };
  }
  body.batch.graph.edges = body.batch.graph.edges.filter(({ source: a, destination: b }) => n[a.node_id] && n[b.node_id] && (b.node_id !== "new" || b.field === "metadata"));
  body.batch.data[0] = body.batch.data[0].filter((d) => n[d.node_path]);
  return r.continue({ postData: JSON.stringify(body) });
});
await page.reload();
await button("New task").click(); await button("Weapon or prop").click(); await page.locator("#task-name").fill("Drawn"); await button("Create it").click();
await sees("Start with a picture");
await page.locator("#stage input[type=file]").setInputFiles({ name: "sword.png", mimeType: "image/png", buffer: png(side) });
await button("No changes needed").click();
say(await sees("Draw a box around it", side_) && await page.locator("#tools button:enabled").count() === 1, "the picture goes on to Isolate, and only that step is open");
await page.getByLabel("What's hidden?").fill("The grip, which is under a hand.");
await shot("17-isolate");
const made = async (what) => { await press(`Make the ${what}`); await button(`Use this ${what}`).waitFor({ timeout: 30000 }); await wait(500); await shot(`18-${what.replaceAll(" ", "-")}`); await press(`Use this ${what}`); await wait(500); };
await made("clean picture");
await page.getByLabel("What is it made of?").fill("A steel blade");
await side_.getByText("Level", { exact: true }).click();
say(await until(() => side_.locator("input[value=wide]").isChecked(), "Level"), "how it lies can be chosen");
await side_.getByText("Upright", { exact: true }).click();
await made("side view");
await made("front and top view");
const asked = queued.map((g) => g.nodes.words.prompt);
say(/doesn't show: The grip, which is under a hand\./.test(asked[0]) && /made of: A steel blade\./.test(asked[1]) && /stands upright/.test(asked[1]) && asked.every((t) => /no person and no hands/.test(t) && !/character|A-pose|adult/i.test(t)), "every request is about the object, with what was said about it");
say(queued[1].nodes.draw.width === 1024 && queued[1].nodes.draw.height === 1536 && /<ref_image_1>/.test(asked[2]), "the last one is drawn from both pictures before it");
say(await until(async () => await step("Blockout").getAttribute("aria-pressed") === "true" && await page.locator(".room .body3d").isVisible(), "the blockout"), "the last view leads on to the blockout");
await button("Guide").click();
say(await page.locator("#dialog details").count() === 3 && await page.locator("#dialog details[open] summary").innerText() === "3. High poly" && !/character's|Body reference/.test(await page.locator("#dialog").innerText()), "the guide is a weapon's, and opens at the stage you're in");
await shot("19-guide"); await page.keyboard.press("Escape");
await wait(1200); await shot("19-from-drawings");
await page.reload();
say(await until(async () => await step("Blockout").getAttribute("aria-pressed") === "true" && await page.locator(".room .body3d").isVisible(), "the blockout"), "and that's where the task opens again");
await page.locator("#inside").click(); await until(async () => await page.locator("#home .project").count() === 3, "three tasks");

// --- a model of your own -----------------------------------------------------------------------------------------------------------
if (mine) {
  await button("New task").click(); await button("Weapon or prop").click(); await page.locator("#task-name").fill("Own model"); await button("Create it").click();
  await button("I already have a 3D model").click();
  const t = Date.now();
  await bring(mine);
  say(await until(async () => /triangles/.test(await page.locator(".room .size").innerText()), "the model"), `a file of your own opens, in ${((Date.now() - t) / 1000).toFixed(1)} s: ${await page.locator(".room .size").innerText()}`);
  await wait(3000); await shot("20-own");
  if (await button("Colors of the file").isVisible()) { await button("Colors of the file").click(); await wait(4000); await shot("21-own-colors"); }
  await press("Go on with this one"); await wait(1500);
  await page.locator(".parts button").first().click(); await press("Cut in two"); await slide("cut-where", .75); await shot("22-own-cut"); await press("Cut here"); await wait(1500); await shot("23-own-parts");
  await press("Parts are right"); await wait(1000);
  await page.locator('[data-id="which"]').selectOption({ index: 2 }); await wait(500); await slide("thick", 2); await wait(1500); await shot("24-own-shape");
  await press("Approve the shape"); await wait(1500);
  const [f] = await Promise.all([page.waitForEvent("download"), press("Download it as GLB")]);
  writeFileSync(`${out}/own-saved.glb`, readFileSync(await f.path()));
  say(true, "and comes back out");
}

say(!errors.length, `the page had no errors${errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
