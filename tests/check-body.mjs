// Cloud sessions only (needs node and Playwright): go through the Body step in a real browser against a real, running InvokeAI, from
// the drawn views to the downloaded GLB. The views are drawn here, from a body whose sliders are known, so the fit can be measured.
// Use a throwaway root: it empties the page's boards first.
//   node tests/check-body.mjs http://127.0.0.1:9190 <folder for screenshots> [a picture with four plain body views to use instead [woman]]
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { helped, matrices } from "../web/body/helpers.js";
import { load, shapeOf, skin } from "../web/body/mesh.js";
import { MUSCLES, muscles as layMuscles } from "../web/body/muscles.js";
import { cover, posed } from "../web/body/fit.js";
import { Builder, SIZE, plain } from "../web/body/shape.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out, sheet, who = "man"] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-body.mjs <InvokeAI address> <folder> [picture [woman]]"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
async function api(method, path, body) {
  const r = await fetch(base + "/api/" + path, { method, body: body && JSON.stringify(body), headers: body ? { "Content-Type": "application/json" } : {} });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}
const KEY = "v1/client_state/default/%s_by_key?key=golem-studio";
for (const b of await api("GET", "v1/boards/?all=true")) if (/^Golem Studio/.test(b.board_name)) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", KEY.replace("%s", "delete"));

// The drawn views: a strong man in an A pose, as four flat figures on a plain background.
const folder = new URL("../web/body/", import.meta.url), packed = gunzipSync(readFileSync(new URL("body.bin.gz", folder)));
const m = helped(load(JSON.parse(readFileSync(new URL("body.json", folder))), packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength))), builder = new Builder(m);
const truth = { ...plain("Man"), sliders: { muscle: .9, shoulders: .8, legs: .5, waist: -.3 } };
const WIDE = 2048, HIGH = 1024, MARGIN = 60;
function figures(bodies) {
  const on = new Uint8Array(WIDE * HIGH), k = (HIGH - 2 * MARGIN) / SIZE;
  [["front", 1, 0], ["left", 0, -1], ["back", -1, 0], ["right", 0, 1]].forEach(([view, ax, az], n) => {
    const S = builder.build(bodies[view] || bodies.all), flat = ax !== 0, q = skin(S.p, m.hi, m.hw, matrices(m, S, posed(m, S, flat ? { arm_l: -4, arm_r: -2, leg_l: 2 } : {})), m.n), at = new Float32Array(m.n * 2);
    const aside = n || !bodies.cut ? 0 : bodies.cut;        // the first figure, with a hand past the edge of the picture
    for (let i = 0; i < m.n; i++) { at[i * 2] = WIDE * (n + .5) / 4 - aside + (q[i * 3] * ax + q[i * 3 + 2] * az) * k; at[i * 2 + 1] = HIGH - MARGIN - q[i * 3 + 1] * k; }
    cover(at, m.idx, m.tris, WIDE, HIGH, on);
  });
  return on;
}
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1050 }, acceptDownloads: true })).newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (c) => { if (c.type() === "error" && !/404/.test(c.text())) errors.push(c.text()); });

const upload = async (file, board) => {
  const form = new FormData();
  form.append("file", new Blob([file], { type: "image/png" }), "sheet.png");
  return (await (await fetch(`${base}/api/v1/images/upload?image_category=user&is_intermediate=false&board_id=${board}`, { method: "POST", body: form })).json()).image_name;
};
// drawn: as a model draws it, on a background that gets darker toward the edges, with light on the body that comes close to its colour.
const pngOf = async (on, drawn) => Buffer.from(await page.evaluate(([w, h, text, drawn]) => {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d"), d = g.createImageData(w, h), on = atob(text);
  for (let i = 0; i < w * h; i++) {
    const u = (2 * (i % w)) / w - 1, v = (2 * Math.floor(i / w)) / h - 1, dark = drawn ? 14 * u * u + 8 * v * v - 7 * v : 0, lit = drawn ? Math.exp(-(((((i % w) % (w / 4)) - w / 8) / 60) ** 2)) * (1 - .3 * (v + 1)) : 0;
    d.data.set(on.charCodeAt(i) ? [125 + 85 * lit, 111 + 62 * lit, 120 + 30 * lit, 255] : [200 - dark, 202 - dark, 207 - dark, 255], i * 4);
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL("image/png").split(",")[1];
}, [WIDE, HIGH, Buffer.from(on).toString("base64"), !!drawn]), "base64");

await page.goto(base + "/studio/");
await page.getByRole("button", { name: /^My first project/ }).click();
await page.getByText("Start with a picture").waitFor();
const project = new URL(page.url()).hash.replace("#project-", "");
const good = await upload(sheet ? readFileSync(sheet) : await pngOf(figures({ all: truth, cut: 30 }), true), project);
const odd = sheet ? null : await upload(await pngOf(figures({ all: truth, back: { ...truth, sliders: { ...truth.sliders, hipw: 1.2, weight: .8 } } })), project);
const state = async () => { await page.waitForTimeout(600); return JSON.parse(await api("GET", KEY.replace("%s", "get"))).projects[project].body; };
const views = (name) => ({ step: "done", from: name, box: null, who: "", words: {}, kind: "blank", sets: {}, pick: { front: name, back: name, sides: name, body: name, bodies: name }, swapped: [] });
const all = JSON.parse((await api("GET", KEY.replace("%s", "get"))) || "{}");
const put = (name) => { all.projects = { ...all.projects, [project]: { ...all.projects?.[project], views: views(name) } }; return api("POST", KEY.replace("%s", "set"), JSON.stringify(all)); };

let shots = 0;
const shot = async (name) => {
  const stray = (await page.evaluate(() => document.body.innerText)).match(/\b(null|undefined|NaN|\[object)\b/);
  if (stray) say(false, `${name} shows a stray "${stray[0]}"`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/b${String(++shots).padStart(2, "0")}-${name}.png` });
};
const button = (name) => page.getByRole("button", { name, exact: true }), click = (name) => button(name).click();
const near = (a, b, d) => Math.abs((a || 0) - (b || 0)) <= d;

// Muscles of the arms and legs begin and end as far along the bone as their table says. (The biceps ends in the crook of the elbow, where the skin is out of line.)
for (const kind of ["Man", "Woman"]) {
  layMuscles(m, kind, { definition: 1 });
  const S = shapeOf(m, kind, {}), at = (b) => S.head[m.at[b]], off = [];
  for (const k of ["triceps", "foreinner", "foreouter", "forethumb", "calfinner", "calfouter", "shinside"]) MUSCLES[k][3].forEach((strand, i) => {
    const line = m.muscles[kind][k].lines[i];
    for (const [[limb, along], P] of [[strand[0], line[0]], [strand.at(-1), line.at(-1)]]) {
      const t = Math.abs(along), low = t > 1, [a, b] = (limb === "a" ? [["upperarm_l", "lowerarm_l"], ["lowerarm_l", "hand_l"]] : [["thigh_l", "calf_l"], ["calf_l", "foot_l"]])[+low].map(at), bone = b.clone().sub(a);
      off.push(Math.abs(P.clone().sub(a).dot(bone) / bone.lengthSq() + low - t) * bone.length() * 1000);
    }
  });
  say(Math.max(...off) < 6, `the muscles of a ${kind.toLowerCase()} sit where they should along the limbs (${Math.max(...off).toFixed(1)} mm off at most)`);
}

// The 3D body can't be loaded: it says so, once, and tries again only when asked.
let asked = 0;
await page.route("**/body.json", (r) => { asked += 1; return r.abort(); });
await put(good);
await page.goto("about:blank"); await page.goto(`${base}/studio/#project-${project}`);
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click();
await page.getByText("A man's").click();
await page.getByRole("alert").first().waitFor();
await page.waitForTimeout(1500);
say(asked <= 2, `a 3D body that can't be loaded is reported and not asked for again and again (${asked})`);
await page.unroute("**/body.json");
await page.getByRole("button", { name: "Try again" }).first().click();
await button("Start from a plain body").waitFor();
await page.waitForFunction(() => ![...document.querySelectorAll("button")].find((b) => b.textContent === "Start from a plain body")?.disabled, null, { timeout: 30000 });
say(true, "and Try again loads it");
errors.length = 0;

// A view that doesn't belong to the others.
const open = async () => { await page.goto("about:blank"); await page.goto(`${base}/studio/#project-${project}`); await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click(); await page.getByText("Whose body is it?").waitFor(); };
if (!sheet) {
  await put(odd);
  await open();
  await page.getByText("A man's").click();
  await page.getByText("The back doesn't match the other views.").first().waitFor({ timeout: 90000 });
  say(await page.locator(".views figure.off").count() === 1, "a back view of another body is named, and the rest isn't");
  await shot("views-odd");
}
// Views that do. Leaving the step while it works doesn't stop it.
await put(good);
await open();
say(await page.getByText("The views match each other.").count() === 0, "another picture is checked again");
await page.getByText(`A ${who}'s`).click();
await page.getByText("Checking that the views match").waitFor();
say(await button("Generate 3D bodies").isDisabled() && await button("Choose a body").isDisabled() && await page.locator("#behind").innerText() === "← Back to Body reference", "until then there's nothing to generate from, and Back leads to Body reference");
await page.locator("#behind").click();
await page.getByText("Your reference is ready").waitFor();
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click();
if (!sheet) { await page.getByText("The views match each other.").waitFor({ timeout: 90000 }); say(true, "views match on a background that gets darker toward the edges, with light on the body and a hand past the edge"); }
await button("Generate 3D bodies").waitFor({ timeout: 90000 });
await page.waitForFunction(() => ![...document.querySelectorAll("button")].find((b) => b.textContent === "Generate 3D bodies")?.disabled, null, { timeout: 90000 });
await shot("views");
await click("Generate 3D bodies");
await page.locator(".bodies button.one").first().waitFor();
say(await page.locator(".bodies button.one").count() === 5, "four bodies to choose from, and a plain one");
await shot("tries");
await page.locator("#behind").click();
await button("Generate 3D bodies").waitFor();
await click("Choose a body");
await page.locator(".bodies button.one").first().waitFor();
say(/^4\s*Base mesh & rig\s*1 of 5 done$/.test(await page.locator("#stages button").nth(3).innerText()), "Back leads to the views, and the step row back to the bodies");
await page.locator(".bodies button.one").first().click();
await button("Rig this body").waitFor();
await page.waitForTimeout(800);
await shot("shape");
await click("Choose a body");
await page.locator(".bodies button.one").first().waitFor();
say(await page.evaluate(() => document.querySelector(".bodies").offsetWidth > document.querySelector("#stage").clientWidth - 2), "back from Shape it, the bodies still have the whole width");
await click("Shape it");
await button("Rig this body").waitFor();
const first = await state();
if (!sheet) {
  const b = first.now, right = builder.build(truth).p, got = builder.build(b).p;
  // Every patch of skin counts by its size: there are more points where the mesh is finer.
  const off = (i) => Math.hypot(right[i * 3] - got[i * 3], right[i * 3 + 1] - got[i * 3 + 1], right[i * 3 + 2] - got[i * 3 + 2]), side = (a, b) => [0, 1, 2].map((z) => right[b * 3 + z] - right[a * 3 + z]);
  let sum = 0, all = 0;
  for (let t = 0; t < m.idx.length; t += 3) {
    const [x, y, z] = m.idx.subarray(t, t + 3), u = side(x, y), v = side(x, z), size = z < m.body ? Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) : 0;
    sum += (size * (off(x) + off(y) + off(z))) / 3; all += size;
  }
  say((sum / all) * 1000 < 3.5, `the first try is ${((sum / all) * 1000).toFixed(1)} mm from the body that was drawn`);
  let front = 0;
  for (let i = 0; i < m.body; i++) if (/^(pelvis|spine)/.test(m.bones[m.si[i * 4]]) && right[i * 3 + 2] > 0) front = Math.max(front, got[i * 3 + 2] - right[i * 3 + 2]);
  say(front < .02, `the belly doesn't grow into the drawn arm: the front of the trunk is ${(front * 1000).toFixed(0)} mm too far out at most`);
}

// The same place over the picture and over the body.
await click("Grid");
const overlay = page.getByLabel("Character overlay");
await overlay.fill("0.5");
await page.waitForTimeout(500);
await shot("overlay");
await overlay.fill("0");
await click("Left");
await page.waitForTimeout(300);
await shot("left");
await click("Grid");
await click("Front");

// A part: click it on the body, pick a version, change how much, go back.
const room = await page.locator(".room").boundingBox();
await page.mouse.click(room.x + room.width / 2, room.y + room.height * .47);
await page.locator(".takes button").first().waitFor();
await shot("part");
const names = await page.locator(".takes button").allInnerTexts();
await page.locator(".takes button").nth(1).click();
await page.getByLabel("How much").waitFor();
const picked = await state();
say(JSON.stringify(picked.now) !== JSON.stringify(first.now), `a version of a part changes the body (${names.join(", ")})`);
await page.getByLabel("How much").fill("2");
say(JSON.stringify((await state()).now) !== JSON.stringify(picked.now), "how much of it can be changed");
await click("Undo"); await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(first.now), "Undo brings the body back");
await click("Redo");
say(JSON.stringify((await state()).now) === JSON.stringify(picked.now), "Redo changes it again");
await click("Undo");
await page.mouse.click(room.x + room.width / 2, room.y + room.height * .47);
await page.locator(".takes button").nth(1).click();
await page.getByLabel("Height in cm").fill("190"); await page.getByLabel("Height in cm").press("Tab");
await page.locator(".takes button").nth(2).click();
say((await state()).now.tall === 1.9, "another version keeps a height set in between");
for (let i = 0; i < 3; i++) await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(first.now), "and Undo leads back to the start");

// The parts are one dropdown, and it says which part was clicked. The panel scrolls by itself: the body stays where it is.
const partList = page.locator("#part");
await page.mouse.click(room.x + room.width / 2, room.y + room.height * .47);
await page.locator(".takes button").first().waitFor();
say(await partList.inputValue() !== "" && await page.locator("[data-id^=part-]").count() === 0, "the parts are one dropdown, which follows a click on the body");
await partList.selectOption("thighs");
await page.locator(".takes button").first().waitFor();
say(await partList.inputValue() === "thighs", "a part can be chosen in the dropdown");
await partList.selectOption("");
say(await page.locator("#side .takes:not(.kept)").count() === 0, "and let go there again");
const muscles = page.locator("#side summary", { hasText: "Muscles" });
await muscles.click();
await page.evaluate(() => scrollTo(0, 0));
const top0 = (await page.locator("#stage").boundingBox()).y;
await page.locator("#side").hover();
await page.mouse.wheel(0, 4000);
await page.waitForTimeout(300);
const fits = async () => page.evaluate(() => { const s = document.getElementById("side"), b = s.getBoundingClientRect(); return { scrolled: s.scrollTop, left: s.scrollHeight - s.clientHeight - s.scrollTop, bottom: Math.round(innerHeight - b.bottom), page: scrollY }; });
const end = await fits();
say(end.scrolled > 0 && end.left < 2 && end.bottom >= 0 && end.page === 0 && (await page.locator("#stage").boundingBox()).y === top0, `the panel scrolls by itself to its end, the body stays in view (${JSON.stringify(end)})`);
await shot("panel-end");
await page.locator("#side").evaluate((s) => { s.scrollTop = 200; });
const onward = await button("Rig this body").boundingBox(), sideBox = await page.locator("#side").boundingBox();
say(onward.y > sideBox.y && onward.y + onward.height <= sideBox.y + sideBox.height, "and the button that goes on is in view from anywhere in it");
await page.locator("#side").evaluate((s) => { s.scrollTop = s.scrollHeight; });
say(!/\[object|undefined|NaN/.test(await page.locator("body").innerText()), "everything in it is shown as what it is");
const low = page.locator("[data-id=d-shinside]");
await low.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
end.scrolled = (await fits()).scrolled;
await low.fill("1");
say((await fits()).scrolled === end.scrolled, "changing a slider down there leaves the panel where it is");
await click("Undo");
say((await fits()).scrolled === end.scrolled, "and so does Undo");
await page.evaluate(() => scrollTo(0, 400));
await page.waitForTimeout(200);
const down = await fits();
say(down.bottom >= 0 && await page.locator("#side").evaluate((s) => s.getBoundingClientRect().top >= 0), `with the page scrolled down, the whole panel is still in the window (${JSON.stringify(down)})`);
await page.evaluate(() => scrollTo(0, 0));
await page.setViewportSize({ width: 1000, height: 1050 });
await page.waitForTimeout(200);
say(await page.locator("#side").evaluate((s) => s.scrollHeight <= s.clientHeight + 1), "in a narrow window the panel is below the body, in full");
await page.setViewportSize({ width: 1600, height: 1050 });
// Muscles: each has a slider, one brings them all out, and the forearm is a part of its own.
await page.locator("[data-id=d-definition]").fill("1.2");
await shot("definition");
say((await state()).now.details.definition === 1.2, "one slider brings out all the muscles");
await page.locator("[data-id=d-pecs]").fill("1");
say((await state()).now.details.pecs === 1, "and the chest has its own");
await click("Undo"); await click("Undo");
await partList.selectOption("forearms");
await page.locator(".takes button", { hasText: "More muscle" }).click();
say((await state()).now.details.foreouter > 0 && (await state()).now.details.biceps === undefined, "the forearm is a part of its own, with more muscle to pick");
const ridge = (await state()).now.details.forethumb;
await page.locator("[data-id=q-foreinner]").fill("1.5");
const own1 = (await state()).now.details;
say(own1.foreinner === 1.5 && own1.forethumb === ridge && await partList.inputValue() === "forearms", "its muscles are right under its versions, and it stays open while they change");
await page.locator(".takes button", { hasText: "As it was" }).click();
say((await state()).now.details.foreinner === 1.5, "and its versions start from there");
// A new pose lets go of the open part, whose versions would bring the old one back.
await page.locator("#side summary", { hasText: "Pose" }).click();
await click("A-pose");
const straight = JSON.stringify((await state()).now.pose), closed = await partList.inputValue();
await partList.selectOption("forearms");
await page.locator('[data-id="v-Fuller"]').click();
say(closed === "" && JSON.stringify((await state()).now.pose) === straight, "a version of a part keeps the new pose");
await click("Undo"); await click("Undo");
await partList.selectOption("forearms");
await shot("forearms");
await click("Undo"); await click("Undo");
// The pose: sliders, joints to drag, both sides or one, and the reference's own.
await page.getByRole("button", { name: "Joints", exact: true }).click();
const stood = (await state()).now, wrist = page.locator(".joints [data-id=hand_l]"), at = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
await shot("joints");
const [x1, y1] = await at(wrist);
await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x1, y1 - 30, { steps: 4 });      // straight up, which bends the elbow; outward the forearm turns 30 degrees at most
const [x2, y2] = await at(wrist);
await page.mouse.up();
const bent = (await state()).now;
say(Math.hypot(x2 - x1, y2 - y1 + 30) < 6, `a joint follows the mouse (${Math.round(x2 - x1)}, ${Math.round(y2 - y1)})`);
say(bent.pose.elbow_l === bent.pose.elbow_r && bent.pose.elbowx_l === bent.pose.elbowx_r && bent.pose.elbowx_l !== stood.pose.elbowx_l, "both arms bend alike");
say(JSON.stringify({ ...bent, pose: 0 }) === JSON.stringify({ ...stood, pose: 0 }), "and the body keeps its shape");
await page.getByRole("button", { name: "Left", exact: true }).last().click();
await page.locator("[data-id=p-arm]").fill("20");
say((await state()).now.pose.arm_l === 20 && (await state()).now.pose.arm_r === bent.pose.arm_r, "or only the left one moves");
await click("Match the reference");
await page.waitForFunction(() => ![...document.querySelectorAll("#side button")].some((b) => b.textContent === "Matching…"));
const matched = (await state()).now.pose;
say(matched.arm_l === matched.arm_r && Math.abs(matched.arm_l - stood.pose.arm_l) < 4 && Math.abs(matched.elbowx_l - stood.pose.elbowx_l) < 8, `Match the reference brings back how the figures stand (${matched.arm_l}, ${matched.elbowx_l}; was ${stood.pose.arm_l}, ${stood.pose.elbowx_l})`);
for (let i = 0; i < 3; i++) await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(stood), "and Undo leads back from all of it");
// With the drawing laid over it, the body stands as that one figure does, unless its joints are being dragged.
await page.getByLabel("Character overlay").fill("0.5");
for (const view of ["Left", "Front"]) {
  await page.locator(".looks").getByRole("button", { name: view, exact: true }).click(); await page.waitForTimeout(700);
  const [u, v] = await at(wrist);
  if (view === "Left") say(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).dataset.id, [u, v]) === "hand_l", "from the side, the nearer hand is the one to grab");
  await page.mouse.move(u, v); await page.mouse.down(); await page.mouse.move(u + 3, v);
  const [p, q] = await at(wrist);
  await page.mouse.up();
  say(Math.hypot(p - u - 3, q - v) < 3, `a joint doesn't jump with the drawing over the body, ${view.toLowerCase()} (${(p - u).toFixed(1)}, ${(q - v).toFixed(1)})`);
  await click("Undo");
}
await page.getByLabel("Character overlay").fill("0");
await page.getByRole("button", { name: "Both sides", exact: true }).click();
await click("Pick a part");
await page.locator("#side summary", { hasText: "Build" }).click();
await page.locator("#side").evaluate((s) => { s.scrollTop = 0; });

// Points: pull one, lock one, and leave in the middle of a pull.
await click("Points");
await page.waitForTimeout(400);
const dot = page.getByRole("button", { name: "Waist", exact: true });
const pull = async (d, dx, dy = 0, up = true) => { const [x, y] = await at(d); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 }); await page.mouse.move(x + dx, y + dy, { steps: 3 }); if (up) await page.mouse.up(); };
await pull(dot, 14);
const wide = (await state()).now.points.side;
say(wide[3] - first.now.points.side[3] > .5 && wide[2] > first.now.points.side[2] && near(wide[14], first.now.points.side[14], .01), "a pulled point takes its neighbours along, and not the calf");
await shot("points");
await click("Lock points");
await dot.click();
await click("Lock points");
await pull(page.getByRole("button", { name: "Hip bone", exact: true }), 14);
const locked = (await state()).now;
say(locked.lock.side?.[0] === 3 && locked.points.side[3] === wide[3] && locked.points.side[5] > wide[5], "a locked point stays where it is");
const before = JSON.stringify(locked);
await pull(page.getByRole("button", { name: "Widest hip", exact: true }), 10, 0, false);
await page.keyboard.press("Escape");
await page.mouse.up();
await page.waitForTimeout(400);
say(errors.length === 0, "leaving in the middle of a pull breaks nothing");
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).first().click().catch(() => {});
await page.getByRole("button", { name: /^Shape it/ }).click();
await button("Rig this body").waitFor();
const kept = await state();
say(JSON.stringify(kept.now) !== before && kept.now.points.side.every(Number.isFinite), "what was pulled until then is kept");
await click("Undo");
say(JSON.stringify((await state()).now) === before, "and can be undone");

// Grabbing the skin, and a slider.
await click("Grab skin");
await page.mouse.move(room.x + room.width / 2 + 20, room.y + room.height * .5); await page.mouse.down(); await page.mouse.move(room.x + room.width / 2 + 45, room.y + room.height * .5, { steps: 4 }); await page.mouse.up();
say((await state()).now.grabs.length === 1, "the skin can be grabbed and pulled");
await page.getByLabel("Muscle", { exact: true }).fill("1.2");
say((await state()).now.sliders.muscle === 1.2, "a slider changes the body");
await page.locator("summary", { hasText: "Arms" }).click();
await page.waitForTimeout(200);
say(await page.locator("#side details[open]").count() === 1, "one group of sliders is open at a time");
await shot("grab-and-slider");
await click("Keep this one");
await page.locator(".takes.kept").waitFor();
await click("Show the first try");
await page.waitForTimeout(300);
await shot("first-try");
await click("Show the first try");
await page.getByRole("button", { name: "Version 1", exact: true }).waitFor();
await page.getByLabel("Remove Version 1").click();
say((await state()).kept.length === 0, "a kept version can be removed");
await click("Undo");
say((await state()).kept.length === 1, "and brought back");

// Leaving while a slider is held: the change counts, and the sliders work afterwards.
const muscle = await page.getByLabel("Weight", { exact: true }), still = (await state()).now;
if (!(await muscle.isVisible())) await page.locator("summary", { hasText: "Build" }).click();
await muscle.evaluate((i) => { i.value = .33; i.dispatchEvent(new Event("input", { bubbles: true })); });
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).first().click().catch(() => {});
await page.getByRole("button", { name: /^Shape it/ }).click();
await button("Rig this body").waitFor();
say(near((await state()).now.sliders.weight, .33, .001), "a slider that was held while leaving keeps its value");
await page.getByLabel("Weight", { exact: true }).fill("0.5");
say((await state()).now.sliders.weight === .5, "and works afterwards");
await click("Undo"); await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(still) && (await state()).kept.length === 1, "Undo takes both back, and nothing else");

// The moves.
for (const move of ["Walk", "Squat and jump", "Sword swings"]) {
  await click(move);
  await page.waitForTimeout(700);
  await click("Pause");
  await page.getByLabel("Moment").fill(move === "Walk" ? "0.25" : "0.45");
  await shot(`move-${move.split(" ")[0].toLowerCase()}`);
}
await click("Stand");

// The other kind of body chosen for the views, while this one is still being shaped: its own versions keep working.
const mine = (await state()).now;
await page.getByRole("button", { name: "Reference", exact: true }).click();
await page.getByText(who === "man" ? "A woman's" : "A man's").click();
await page.getByRole("button", { name: /^Shape it/ }).click();
await click("Pick a part");
await page.locator("#part").selectOption("chest");
await page.locator(".takes button").nth(3).click();        // one that only this kind of body has
await page.getByLabel("How much").waitFor();
say(JSON.stringify((await state()).now) !== JSON.stringify(mine), "the versions belong to the body that's being shaped, whatever the views say");
await click("Undo"); await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(mine), "and Undo leads back");
// The other kind of body started, and a kept one of this kind put back: the sliders are those of the body on screen.
const own = who === "man" ? "pecs" : "bsize", other = who === "man" ? "bsize" : "pecs", shownSlider = (id) => page.locator(`#side [data-id=${id}]`).count();
await page.getByRole("button", { name: "Reference", exact: true }).click();
await page.getByText(who === "man" ? "A woman's" : "A man's").click();
await click("Start from a plain body");
await button("Rig this body").waitFor();
say(await shownSlider(other) === 1 && await shownSlider(own) === 0, "the other kind of body has its own sliders");
const plainly = (await state()).now.pose;
await click("Joints");
await click("Match the reference");
await page.waitForFunction(() => ![...document.querySelectorAll("#side button")].some((b) => b.textContent === "Matching…"));
const met = (await state()).now;
say(JSON.stringify(met.pose) !== JSON.stringify(plainly) && !Object.keys(met.sliders).length, "a plain body can be matched to the reference too, and only its pose changes");
await click("Undo");
const spot = await at(page.locator(".joints [data-id=hand_l]"));      // a press that hardly moves, on a pose that has no number yet for the forearm
await page.mouse.move(...spot); await page.mouse.down(); await page.mouse.move(spot[0] + .2, spot[1]); await page.mouse.up();
const hardly = (await state()).now.pose;
say(Object.values(hardly).every(Number.isFinite), `a joint that hardly moves leaves the body whole (${JSON.stringify(hardly)})`);
if (JSON.stringify(hardly) !== JSON.stringify(plainly)) await click("Undo");
await click("Pick a part");
await page.getByRole("button", { name: "Version 1", exact: true }).click();
await page.waitForTimeout(400);
say((await state()).now.who === mine.who && await shownSlider(own) === 1 && await shownSlider(other) === 0, "and a kept body brings back the sliders of its kind");
for (let i = 0; i < 3; i++) await click("Undo");
say(JSON.stringify((await state()).now) === JSON.stringify(mine), "and Undo leads back from there");
await page.getByRole("button", { name: /^Shape it/ }).click();
await button("Rig this body").waitFor();

// Another project and back: nothing of this one shows there.
await page.locator("#home-open").click();
await click("New project");
await page.getByLabel("Name").fill("Second");
await click("Create it");
await page.getByText("Start with a picture").waitFor();
await page.evaluate((id) => { location.hash = "project-" + id; }, project);
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click();
await button("Rig this body").waitFor();

// The rig has a test of its own, check-rig-page.mjs.
await click("Rig this body");
await button("Approve this body").waitFor();

// Approving and downloading.
await click("Approve this body");
await page.getByText("The body is approved").waitFor();
await shot("approved");
const [file] = await Promise.all([page.waitForEvent("download"), click("Download it as GLB")]), glb = `${out}/body.glb`;
await file.saveAs(glb);
const bytes = readFileSync(glb), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
say(bytes.readUInt32LE(8) === bytes.length && json.skins[0].joints.length === m.bones.length + m.extra.length && json.animations.length === 7 && near(json.accessors[0].max[1], first.now.tall, .01) && near(json.accessors[0].min[1], 0, .01), `the GLB is ${Math.round(bytes.length / 1e5) / 10} MB, ${first.now.tall} m tall, with ${json.skins[0].joints.length} bones and ${json.animations.length} moves`);
writeFileSync(`${out}/state.json`, JSON.stringify(await state()));
say(JSON.stringify((await state()).done) === JSON.stringify((await state()).now), "what's approved is what was on screen");
await page.reload();
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click();
await page.getByText("The body is approved").waitFor();
say(/^✓\s*Base mesh & rig\s*Done$/.test(await page.locator("#stages button").nth(3).innerText()), "the stage is done");
await page.locator("#behind").click();
await button("Approve this body").waitFor();

// A body from before poses and rigs were kept stands like its reference, on screen and in the file, gets the new bones and keeps its shape.
await page.goto("about:blank");
const saved = JSON.parse(await api("GET", KEY.replace("%s", "get"))), old = saved.projects[project].body, shape = JSON.stringify(old.done.sliders);
for (const b of [old.now, old.start, old.done]) { delete b.pose; delete b.rig; }
delete old.rigged;
await api("POST", KEY.replace("%s", "set"), JSON.stringify(saved));
await page.goto(`${base}/studio/#project-${project}`);
await page.getByRole("button", { name: "Base mesh & rig", exact: true }).click();
await page.getByRole("button", { name: /^Approve/ }).first().click();
await page.getByText("The body is approved").waitFor();
await button("Front").waitFor();
const [again] = await Promise.all([page.waitForEvent("download"), click("Download it as GLB")]);
await again.saveAs(`${out}/body-old.glb`);
const older = readFileSync(`${out}/body-old.glb`), oldJson = JSON.parse(older.subarray(20, 20 + older.readUInt32LE(12)));
const arms = (j) => j.accessors[0].max[0] - j.accessors[0].min[0];
say(near(oldJson.accessors[0].min[1], 0, .01) && near(arms(oldJson), arms(json), .12), `a body from before poses stands like its reference (arms ${arms(oldJson).toFixed(2)} m apart, ${arms(json).toFixed(2)} before)`);
say(oldJson.skins[0].joints.length === json.skins[0].joints.length && oldJson.animations.length === 7 && /^✓\s*Base mesh & rig\s*Done$/.test(await page.locator("#stages button").nth(3).innerText()), "gets the helper bones and the moves, and is still approved");
await page.locator("#behind").click();
await button("Approve this body").waitFor();
await page.locator("#behind").click();
await button("Rig this body").waitFor();
await page.locator("#side summary", { hasText: "Pose" }).click();
await page.locator("[data-id=p-arm]").fill("5");
say((await state()).now.pose.arm_l === 5 && JSON.stringify((await state()).now.sliders) === shape, "and can be posed without losing its shape");

// Someone who has pictures of the plain body already, and nothing in Turnaround.
const theirs = (await api("POST", "v1/boards/?board_name=" + encodeURIComponent("Golem Studio: Own views"))).board_id;
await upload(sheet ? readFileSync(sheet) : await pngOf(figures({ all: truth })), theirs);
await page.goto("about:blank"); await page.goto(`${base}/studio/#project-${theirs}`);
await button("No changes needed").click();
await button("I already have a body reference").waitFor();
say(await button("Base mesh & rig").getAttribute("aria-disabled") === "true", "without any views the body is closed");
await click("I already have a body reference");
await button("Generate 3D bodies").waitFor();
say(await page.getByText("Choose your body reference").isVisible() && await button("Generate 3D bodies").isDisabled() && !await button("Base mesh & rig").getAttribute("aria-disabled"), "someone with body views of their own goes straight to the body, which asks for them first");
await shot("own-views");
await page.getByText("A man's").click();
await page.locator(".views figure").first().getByRole("button", { name: "Choose a picture" }).click();
await page.locator("#dialog .thumbs button").first().click();
await page.locator(".views .figure canvas").waitFor();
say(await page.getByText("Choose your body reference").count() === 0, "a picture that was chosen is used");
await page.locator("#undo").click(); await page.locator("#undo").click(); await page.locator("#undo").click();
await button("I already have a body reference").waitFor();
say(await button("Base mesh & rig").getAttribute("aria-disabled") === "true", "and Undo leads all the way back");

say(!errors.length, `no errors on the page${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
