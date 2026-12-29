// Cloud sessions only (needs node and Playwright): use the page in a real browser against a real,
// running InvokeAI. The models are too big for that machine, so their records and downloads are stood
// in for; uploads, boards, the queue and the results are InvokeAI's own. Use a throwaway root.
//   node tests/check-page.mjs http://127.0.0.1:9190 <folder for screenshots>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { MODELS } from "../web/recipes.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-page.mjs <InvokeAI address> <folder>"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text()); });

let installed = [], installs = [], token = "invalid";
const asked = [];
const json = (route, body) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
await page.route(/\/api\/v2\/models\/$/, (r) => json(r, { models: installed }));
await page.route(/\/api\/v2\/models\/hf_login$/, (r) => { if (r.request().method() === "POST") token = "valid"; return json(r, token); });
await page.route(/\/api\/v2\/models\/install(\?.*)?$/, (r) => {
  if (r.request().method() === "GET") return json(r, installs);
  asked.push(new URL(r.request().url()).searchParams.get("source"));
  return json(r, {});
});
const shot = async (name) => {
  const text = await page.evaluate(() => document.body.innerText);
  const stray = text.match(/\b(null|undefined|NaN|\[object)\b/);
  if (stray) say(false, `${name} shows a stray "${stray[0]}"`);
  await page.screenshot({ path: `${out}/${name}.png` });
};
const button = (name) => page.getByRole("button", { name, exact: true });

// A picture to work with: drawn by the browser, so it has a real size.
const png = await page.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 1480; c.height = 824;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 824);
  g.addColorStop(0, "#6b84a3"); g.addColorStop(1, "#b9a684"); x.fillStyle = g; x.fillRect(0, 0, 1480, 824);
  x.fillStyle = "#e8dfc8"; x.beginPath(); x.ellipse(700, 420, 70, 300, 0, 0, 7); x.fill();
  return c.toDataURL("image/png").split(",")[1];
});
const file = `${out}/picture.png`;
writeFileSync(file, Buffer.from(png, "base64"));

// 1. No models yet.
await page.goto(base + "/studio/");
await page.getByText("This needs models").waitFor();
say(await button("Make four pictures").isDisabled(), "without models the button is off and says what's needed");
await shot("1-no-models");
await button("Get the models").click();
await page.getByText("Before Show her back can download").waitFor();
say(await page.locator("#models").getByText("72 GB still to download").isVisible(), "the model window gives the size");
await page.getByLabel("Hugging Face access token").fill("hf_test");
await button("Sign in").click();
await page.getByText("This machine is signed in").waitFor();
say(true, "signing in to Hugging Face replaces the token box");
await page.getByRole("button", { name: /^Download everything missing/ }).click();
await page.waitForTimeout(500);
say(asked.length === Object.keys(MODELS).length && new Set(asked).size === asked.length, `it asks for each model once (${asked.length})`);

// 2. Downloads in every state.
const src = (m) => (m.source.startsWith("http") ? { type: "url", url: m.source }
  : { type: "hf", repo_id: m.source.split("::")[0], subfolder: m.source.split("::")[1] || null, variant: null });
const states = { krea: ["downloading", 5.2e9], qwenVae: ["running", 2.5e8], qwenText: ["waiting", 0], flux: ["error", 0], wanHigh: ["paused", 3e9] };
installs = Object.entries(states).map(([k, [status, bytes]], i) => ({
  id: i, status, bytes, total_bytes: MODELS[k].gb * 1e9, source: src(MODELS[k]), error_reason: status === "error" ? "HTTPError" : null,
  error: null, error_traceback: status === "error" ? "Traceback\nrequests.exceptions.HTTPError: 403 Client Error: Forbidden for url" : null,
}));
await page.getByText("5.2 GB of 14 GB").waitFor();
say(await page.getByText("Hugging Face refused the download").first().isVisible(), "a refused download says what to do");
await shot("2-downloads");
await button("Close").click();

// 3. Everything installed: each button, for real against InvokeAI's queue.
installs = [];
installed = Object.entries(MODELS).map(([k, m]) => ({ key: k, hash: "blake3:0", name: m.name, base: m.base, type: m.type, source: m.source }));
await page.reload();
await page.locator("#need button[type=submit]:enabled").waitFor();
await page.getByLabel("Style picture", { exact: true }).setInputFiles(file);
await page.locator("#controls .slot img").waitFor();
await page.getByLabel(/Style strength/).fill("1.4");
await shot("3-concept");
const queued = [];
page.on("request", (r) => { if (r.url().endsWith("/enqueue_batch")) queued.push(JSON.parse(r.postData()).batch); });
await button("Make four pictures").click();
await page.getByText("This one failed").first().waitFor({ timeout: 60000 });
say(queued.length === 1 && queued[0].graph.nodes.style.style_strength === 1.4, "New concept queues four pictures with the style strength set");
say(await page.locator("#results .tile.waiting").count() >= 4 && !await page.getByText("The engine gave no reason").count(),
  "a job InvokeAI can't do shows as failed, with its reason");
await shot("4-failed");
while (await button("Dismiss").count()) await button("Dismiss").first().click();

await page.getByRole("tab", { name: /Show her back/ }).click();
await button("Make four back views").click();
say(await page.getByText("Add a picture of the front first.").isVisible(), "Show her back asks for the front picture");
await page.getByLabel("Picture 1, the front").setInputFiles(file);
await page.getByLabel("Picture 2 (optional)").setInputFiles(file);
await page.getByLabel("Picture 3 (optional)").waitFor({ state: "attached" });
await page.getByText("Keep this one").click();
await page.getByLabel("Seed number").fill("1234");
await shot("5-back");
await button("Make four back views").click();
await page.waitForTimeout(1500);
say(queued.length === 2 && queued[1].data[0][0].items.join() === "1234,1235,1236,1237" && queued[1].graph.nodes.prompt.prompt.includes("<ref_image_0>"),
  "Show her back uses the kept seed and names the pictures for the model");

await page.getByRole("tab", { name: /Make her walk/ }).click();
await page.getByLabel("Starting picture", { exact: true }).setInputFiles(file);
await page.locator("#controls .slot img").waitFor();
await page.getByText("720p, sharper and slower").click();
await shot("6-walk");
await button("Make the clip").click();
await page.waitForTimeout(1500);
say(queued.length === 3 && queued[2].graph.nodes.draw.height === 720 && queued[2].graph.nodes.draw.num_frames === 81, "Make her walk queues one 720p clip");

// 4. A finished result: a picture put on the board as InvokeAI would.
const boards = await (await fetch(base + "/api/v1/boards/?all=true")).json();
const board = boards.find((b) => b.board_name === "New concept");
say(boards.filter((b) => b.board_name === "New concept").length === 1, "one board per button in the engine's gallery");
const form = new FormData();
form.append("file", new Blob([Buffer.from(png, "base64")], { type: "image/png" }), "r.png");
form.append("metadata", JSON.stringify({ seed: 77, studio: { recipe: "concept", prompt: "a made-up result", shape: "square", strength: 0.5, style: null } }));
await fetch(`${base}/api/v1/images/upload?image_category=general&is_intermediate=false&board_id=${board.board_id}`, { method: "POST", body: form });
await page.getByRole("tab", { name: /New concept/ }).click();
await page.getByRole("button", { name: /^Open a result/ }).first().click();
await page.getByText("a made-up result").waitFor();
await shot("7-viewer");
await button("Use its settings and seed").click();
say(await page.getByLabel("Prompt").inputValue() === "a made-up result" && await page.getByLabel("Seed number").inputValue() === "77",
  "a result's settings and seed can be used again");
await page.getByRole("button", { name: /^Open a result/ }).first().click();
await button("Make her walk from this").click();
say(await page.getByRole("tab", { name: /Make her walk/ }).getAttribute("aria-selected") === "true", "a result can go on to another button");
await page.reload();
await page.locator("#controls .slot img").waitFor();
say(true, "the controls are remembered after a reload");
await page.setViewportSize({ width: 420, height: 900 });
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits a narrow window");
await shot("8-narrow");

// 5. Switching buttons while something slow is under way, in a browser that hasn't been here before.
const other = await (await browser.newContext()).newPage();
other.on("pageerror", (e) => errors.push(String(e)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let made = 0;
await other.route(/\/api\/v1\/boards\/\?/, async (r) => {
  await wait(700);
  if (r.request().method() === "GET") return json(r, []);
  made += 1;
  return json(r, { board_id: `made-up-${made}`, board_name: "x" });
});
await other.route(/\/api\/v1\/images\/upload/, async (r) => { await wait(1500); await r.continue(); });
await other.goto(base + "/studio/");
const go = (name) => other.getByRole("tab", { name }).click();
await go(/Show her back/); await go(/New concept/); await go(/Show her back/); await go(/New concept/);
await wait(2500);
say(made === 2, `switching quickly makes one board per button, not more (${made} for 2 buttons)`);
await other.getByLabel("Style picture", { exact: true }).setInputFiles(file);
await go(/Make her walk/);
await wait(2500);
say(await other.locator("#controls .slot img").count() === 0, "a picture that finishes uploading later doesn't land on another button");
await go(/New concept/);
say(await other.locator("#controls .slot img").count() === 1, "it lands on the button it was chosen for");

say(!errors.length, `no errors in the browser${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
process.exit(failed ? 1 : 0);
