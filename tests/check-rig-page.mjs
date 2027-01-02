// Cloud sessions only (needs node and Playwright): go through the Rig step in a real browser against a real, running InvokeAI, from a
// plain body to the downloaded GLB. How well the skin bends is measured by check-rig.mjs.
// Use a throwaway root: it empties the page's boards first.
//   node tests/check-rig-page.mjs http://127.0.0.1:9190 <folder for screenshots>
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-rig-page.mjs <InvokeAI address> <folder>"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
async function api(method, path, body) {
  const r = await fetch(base + "/api/" + path, { method, body: body && JSON.stringify(body), headers: body ? { "Content-Type": "application/json" } : {} });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
const KEY = "v1/client_state/default/%s_by_key?key=golem-studio", get = async () => JSON.parse((await api("GET", KEY.replace("%s", "get"))) || "{}"), put = (all) => api("POST", KEY.replace("%s", "set"), JSON.stringify(all));
for (const b of await api("GET", "v1/boards/?all=true")) if (/^Golem Studio/.test(b.board_name)) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", KEY.replace("%s", "delete"));

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1050 }, acceptDownloads: true })).newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (c) => { if (c.type() === "error" && !/404/.test(c.text())) errors.push(c.text()); });
const button = (name) => page.getByRole("button", { name, exact: true }), click = (name) => button(name).click();
const held = (name) => button(name).getAttribute("aria-pressed"), stage = () => page.locator("#stages button").nth(3).innerText();
let shots = 0;
const shot = (name) => page.screenshot({ path: `${out}/r${String(++shots).padStart(2, "0")}-${name}.png` });
// The body as it's drawn, without the buttons over it.
const seen = async () => { await page.mouse.move(5, 5); await page.waitForTimeout(300); const { x, y, width, height } = await page.locator(".body3d").boundingBox(); return (await page.screenshot({ clip: { x, y: y + 60, width, height: height - 60 } })).toString("base64"); };
const open = async (id) => { await page.goto("about:blank"); await page.goto(`${base}/studio/#project-${id}`); await button("Base mesh & rig").click(); };

// Two tasks of the same kind: a picture of anything stands for the finished body reference.
const ids = [], GREY = "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsItuBCMY1Qi+hcEKLNXzWgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELgtc/AGWii/chAAAAABJRU5ErkJggg==";
for (const name of ["One", "Two"]) {
  const id = (await api("POST", `v1/boards/?board_name=${encodeURIComponent(`Golem Studio: ${name}`)}`)).board_id, form = new FormData();
  form.append("file", new Blob([Buffer.from(GREY, "base64")], { type: "image/png" }), "a.png");
  await fetch(`${base}/api/v1/images/upload?image_category=user&is_intermediate=false&board_id=${id}`, { method: "POST", body: form });
  ids.push(id);
}
const [project, other] = ids;
const state = async (id = project) => { await page.waitForTimeout(600); return (await get()).projects[id].body; }, rig = async () => (await state()).now.rig;
// A body as 0.15.1 kept it, approved: with a pose, without anything about its rig.
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => [[k + "_l", v], [k + "_r", v]]));
const { plain } = await import("../web/body/shape.js"), old = { ...plain("Man"), sliders: { muscle: 1, shoulders: .4 }, details: { definition: 1 }, pose: both({ arm: -3, elbowx: -38, leg: -2 }), tall: 1.9 };
const all = await get(), kept = (b) => ({ step: "done", who: "Man", tall: 1.9, from: null, kept: [], extra: [], places: {}, start: b, now: b, done: b });
all.projects = { ...all.projects, [project]: { ...all.projects?.[project], body: kept(old) }, [other]: { ...all.projects?.[other], body: { ...kept(old), step: "shape", done: null } } };
await put(all);

const download = async (name) => {
  const [file] = await Promise.all([page.waitForEvent("download"), click("Download it as GLB")]);
  await file.saveAs(`${out}/${name}`);
  const bytes = readFileSync(`${out}/${name}`);
  return { bytes, json: JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12))) };
};
await open(project);
await page.getByText("The body is approved").waitFor();
say(/^✓\s*Base mesh & rig\s*Done$/.test(await stage()), "a body approved before there was a rig step still is");
const first = await download("before.glb");
say(first.json.skins[0].joints.length > 120 && first.json.animations.length === 7 && "JOINTS_1" in first.json.meshes[0].primitives[0].attributes, `and its file has the helper bones and the moves (${first.json.skins[0].joints.length} bones, ${first.json.animations.map((a) => a.name).join(", ")})`);
await page.locator("#behind").click();
await button("Approve this body").waitFor();
say(await held("Stand") === "true" && await page.getByLabel("Muscle flex").inputValue() === "1" && await button("Reset").isDisabled(), "Back leads to the rig, with the body standing");
await shot("rig");

for (const name of ["Elbows bent", "Knees bent", "Arms up", "Arms forward", "Deep squat", "High kick", "Twist"]) {
  const before = await seen();
  await click(name);
  say(await seen() !== before && await held(name) === "true" && await page.getByLabel("Moment").inputValue() === "0.5" && await button("Play").isVisible(), `${name} is held`);
  await shot(name.toLowerCase().replace(" ", "-"));
}
await click("Play");
await page.waitForTimeout(400);
say(+await page.getByLabel("Moment").inputValue() !== .5 && await button("Pause").isVisible(), "and Play goes into it and back");
await click("Deep squat");
const skinned = await seen();
await click("Bones");
say(await seen() !== skinned && await held("Bones") === "true", "Bones shows the skeleton through the skin");
await shot("bones");
await click("Bones");
say(await seen() === skinned, "and hides it again");

await click("Elbow");
say(await held("Elbows bent") === "true", "a joint that's picked is shown bent");
const unset = await seen();
await page.getByLabel("Fullness").fill("1");
const full = await seen();
await page.getByLabel("Muscle flex").fill("2.5");
say(full !== unset && await seen() !== full, "the joint and the muscles change on screen");
await shot("full-elbow");
say(JSON.stringify(await rig()) === JSON.stringify({ flex: 2.5, joints: { elbow: { full: 1 } } }), `and are kept (${JSON.stringify(await rig())})`);
await click("Knee");
say(await held("Knees bent") === "true" && await page.getByLabel("Fullness").inputValue() === "0", "another joint has settings of its own");
await click("Walk");
await click("Wrist");
say(await held("Walk") === "true", "a move keeps playing while another joint is picked");
await click("Reset");
say(await rig() === undefined && await page.getByLabel("Muscle flex").inputValue() === "1" && await button("Reset").isDisabled(), "Reset puts all of it back");
await click("Undo");
say((await rig())?.flex === 2.5 && await page.getByLabel("Muscle flex").inputValue() === "2.5", "and Undo brings it back");

// Leaving in the middle of a slider, and Undo from another step.
const hold = (label, v) => page.getByLabel(label).evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }, v);
await hold("Fold sharpness", .5);
await page.locator("#behind").click();
await button("Rig this body").waitFor();
say((await rig()).joints.wrist?.fold === .5 && await held("Stand") === "true", "a slider that was held while leaving keeps its value, and the body stands again");
say(await button("Bones").count() === 0, "Bones belongs to the rig step");
await click("Undo");
await button("Approve this body").waitFor();
say((await rig()).joints.wrist === undefined && (await rig()).flex === 2.5, "Undo leads back to the rig");

// Another project in the middle of a slider and a test pose: it stays as it was, and so does this one.
const theirs = JSON.stringify((await state(other)).now);
await click("Deep squat");
await hold("Fullness", .25);
await page.evaluate((id) => { location.hash = "project-" + id; }, other);
await button("Base mesh & rig").click();
await button("Rig this body").waitFor();
say(await held("Stand") === "true" && JSON.stringify((await state(other)).now) === theirs && (await rig()).joints.wrist.full === .25, "another project isn't changed, and its body stands");
await click("Rig this body");
say(await page.getByLabel("Muscle flex").inputValue() === "1" && /3 of 5 done/.test(await stage()), "and its rig has settings of its own");
await page.evaluate((id) => { location.hash = "project-" + id; }, project);
await button("Base mesh & rig").click();
await button("Approve this body").waitFor();
say(await page.getByLabel("Muscle flex").inputValue() === "2.5" && await page.getByLabel("Fullness").inputValue() === "0.25", "back here, this one still has its own");

// Men's nipples: there to begin with, changed in Chest, and none all the way to the left.
await page.locator("#behind").click();
await page.locator("#side summary", { hasText: "Chest" }).click();
const nipples = page.getByLabel("Nipples", { exact: true }), had = await nipples.inputValue(), chest = await seen();
await nipples.fill("0");
say(had === "1" && await seen() !== chest && (await state()).now.details.nipples === 0, "men have nipples, which can be turned off");
await click("Undo");
say(await nipples.inputValue() === "1" && await seen() === chest, "and Undo puts them back");
await click("Rig this body");

// What's approved has the settings of the rig, on screen and in the file, also once the rig is changed further.
await click("Approve this body");
await page.getByText("The body is approved").waitFor();
await shot("approved");
const settings = JSON.stringify((await state()).done.rig), second = await download("after.glb");
say(JSON.parse(settings).flex === 2.5 && !second.bytes.equals(first.bytes) && second.json.nodes.length === first.json.nodes.length, "the file follows the settings of the rig");
await click("Walk");
await page.waitForTimeout(300);
await page.locator("#behind").click();
await page.getByLabel("Muscle flex").fill("0");
say(JSON.stringify((await state()).done.rig) === settings && (await rig()).flex === 0, "changing the rig later leaves the approved body as it is");
await click("Undo"); await click("Undo");
await button("Approve this body").waitFor();
say((await state()).done.rig === undefined, "and Undo takes the approval back, to the rig");

say(!errors.length, `no errors on the page${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
