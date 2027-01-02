// Cloud sessions only (needs node and Playwright): use the page in a real browser against a real,
// running InvokeAI. The models are too big for that machine, so their records and downloads are stood
// in for, and the nodes that need one are swapped for plain ones as the page queues them. Everything
// else is InvokeAI's own: uploads, boards, the queue, cutting out, masking, pasting back, results.
// Use a throwaway root: it empties the page's two boards first.
//   node tests/check-page.mjs http://127.0.0.1:9190 <folder for screenshots>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { MODELS, SETS } from "../web/recipes.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-page.mjs <InvokeAI address> <folder>"); process.exit(64); }
mkdirSync(out, { recursive: true });
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isTotal = (n) => page.waitForFunction((n) => document.querySelector("#bar h3 + .dim")?.textContent === String(n), n);
async function api(method, path, body) {
  const r = await fetch(base + "/api/" + path, { method, body: body && JSON.stringify(body), headers: body ? { "Content-Type": "application/json" } : {} });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

// Start clean.
for (const b of await api("GET", "v1/boards/?all=true")) if (/^Golem Studio|^New concept$/.test(b.board_name)) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", "v1/client_state/default/delete_by_key?key=golem-studio");
const onBoard = async (name) => {
  const b = (await api("GET", "v1/boards/?all=true")).find((x) => x.board_name === name);
  return b ? (await api("GET", `v1/images/?board_id=${b.board_id}&is_intermediate=false&limit=200`)).items : [];
};

/** Swap every node that needs a model for one that doesn't, keeping the rest of the graph. */
let colour = 0;
function standIn(body) {
  const { nodes: n } = body.batch.graph, { width, height } = n.draw || {};
  for (const [id, node] of Object.entries(n)) {
    const same = { id, is_intermediate: node.is_intermediate, use_cache: node.use_cache };
    if (/^(img_|crop_|canvas_|paste_|blank_|core_metadata)/.test(node.type)) continue;
    if (id === "write") n[id] = { ...same, type: "string", value: "A full description from the helper. " + node.prompt };
    else if (id === "new") n[id] = { ...same, type: "blank_image", width, height, color: { r: 190, g: 60 + ((colour += 50) % 190), b: 120, a: 255 }, mode: "RGB", board: node.board };
    else if (node.type === "spandrel_image_to_image") n[id] = { ...same, type: "img_scale", scale_factor: 4 };
    else delete n[id];
  }
  body.batch.graph.edges = body.batch.graph.edges.filter(({ source: a, destination: b }) => n[a.node_id] && n[b.node_id] && b.node_id !== "write" && (b.node_id !== "new" || b.field === "metadata"));
  body.batch.data[0] = body.batch.data[0].filter((d) => n[d.node_path])
    .map((d) => (d.node_path === "write" ? { ...d, field_name: "value", items: d.items.map((t) => "A full description from the helper. " + t) } : d));
  return body;
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1500, height: 1050 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
let hold = null, line = null;           // hold: keeps a pick waiting. line: the engine's events
const said = [];
let installed = [], installs = [], token = "invalid", queued = [], clip = null;
const asked = [], deleted = [];
const json = (route, body) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });

async function prepare(p) {
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text()); });
  await p.route(/\/api\/v2\/models\/$/, (r) => json(r, { models: installed }));
  await p.route(/\/api\/v2\/models\/i\//, (r) => { const k = decodeURIComponent(r.request().url().split("/").pop()); deleted.push(k); installed = installed.filter((m) => m.key !== k); return json(r, null); });
  await p.route(/\/api\/v2\/models\/hf_login$/, (r) => { if (r.request().method() === "POST") token = "valid"; return json(r, token); });
  await p.route(/\/api\/v2\/models\/install(\?.*)?$/, (r) => {
    if (r.request().method() === "GET") return json(r, installs);
    asked.push(new URL(r.request().url()).searchParams.get("source"));
    return json(r, {});
  });
  await p.routeWebSocket(/\/ws\/socket\.io/, (ws) => { line = ws; ws.onMessage((m) => said.push(m)); ws.send("0{}"); });
  await p.route(/\/enqueue_batch$/, async (r) => {
    const body = JSON.parse(r.request().postData());
    queued.push(structuredClone(body.batch));
    const { nodes } = body.batch.graph;
    if (body.batch.origin === "studio:pick") {
      // The guesses stand in for the model's: half the box, the box, and more than it. Leaving a spot out halves them.
      // A click finds nothing.
      await hold;
      const { cut: { bounding_box: c }, find } = nodes;
      const sheet = await p.evaluate(([w, h, b, less]) => {
        const v = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = v.getContext("2d");
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = "lighter";
        if (b) for (const [colour, k] of [["#f00", .5], ["#0f0", 1], ["#00f", 1.3]]) {
          const bw = (b.x_max - b.x_min) * k, bh = (b.y_max - b.y_min) * k;
          g.fillStyle = colour;
          g.fillRect((b.x_min + b.x_max - bw) / 2, (b.y_min + b.y_max - bh) / 2, less ? bw / 2 : bw, bh);
        }
        return v.toDataURL("image/png").split(",")[1];
      }, [c.x_max - c.x_min, c.y_max - c.y_min, find.box, find.points.some((q) => !q[2])]);
      const form = new FormData();
      form.append("file", new Blob([Buffer.from(sheet, "base64")], { type: "image/png" }), "pick.png");
      const { image_name } = await (await fetch(`${base}/api/v1/images/upload?image_category=other&is_intermediate=true`, { method: "POST", body: form })).json();
      nodes.find = { id: "find", type: "image", is_intermediate: true, use_cache: false, image: { image_name } };
      body.batch.graph.edges = [];
      return r.continue({ postData: JSON.stringify(body) });
    }
    if (nodes.draw?.type === "wan_video_denoise") { clip = body.batch; return r.continue(); }
    return r.continue({ postData: JSON.stringify(standIn(body)) });
  });
  await p.route(/\/queue\/default\/i\/\d+$/, async (r) => {      // our step also says which guess is best: the middle one
    const answer = await r.fetch(), item = await answer.json();
    for (const [node, out] of Object.entries(item.session?.results || {})) if (item.session.prepared_source_mapping[node] === "find") out.best = 1;
    return r.fulfill({ response: answer, json: item });
  });
}
await prepare(page);
const shot = async (name, p = page) => {
  const text = await p.evaluate(() => document.body.innerText);
  const stray = text.match(/\b(null|undefined|NaN|\[object)\b/);
  if (stray) say(false, `${name} shows a stray "${stray[0]}"`);
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${out}/${name}.png` });
};
const button = (name) => page.getByRole("button", { name, exact: true });
const text = (t) => page.getByText(t).first();
const stepBack = () => page.locator("#behind").click();
const makeOrAdd = async (p = page) => { for (const name of ["Concept art", "Make or add"]) await p.getByRole("button", { name, exact: true }).click(); };
const pixel = (x, y, id = "cv") => page.evaluate(([x, y, id]) => { const c = document.getElementById(id), v = c.at, k = c.width / c.clientWidth; return [...c.getContext("2d").getImageData((x - v.x) * v.k * k, (y - v.y) * v.k * k, 1, 1).data]; }, [x, y, id]);

const draw = (w, h) => page.evaluate(([w, h]) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#6b84a3"); g.addColorStop(1, "#b9a684"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = "#e8dfc8"; x.beginPath(); x.ellipse(w * .47, h * .5, h * .08, h * .36, 0, 0, 7); x.fill();
  return c.toDataURL("image/png").split(",")[1];
}, [w, h]);

// 1. Nothing here yet, and no models.
await page.goto(base + "/studio/");
await text("Nothing in it yet").waitFor();
say(await page.locator("#home .project").count() === 1 && await page.locator("#back").isHidden() && await page.locator("#col").isHidden(), "it opens on Home, with one project to start with");
await shot("00-home-empty");
await page.getByRole("button", { name: /^My first project/ }).click();
await text("Start with a picture").waitFor();
await text("This needs models").waitFor();
const stages = async () => (await page.locator("#stages button").evaluateAll((all) => all.map((b) => `${b.innerText.replace(/\s+/g, " ")}${b.getAttribute("aria-disabled") ? " (grey)" : ""}`))).join("|");
const fullNames = "1 Concept art 0 of 2 done|2 Turnaround 0 of 3 done (grey)|3 Body reference 0 of 2 done (grey)|4 Base mesh & rig 0 of 5 done (grey)|5 Animation Video clips (grey)";
say(await stages() === fullNames && await button("Edit").isDisabled() && await page.locator("#behind").isHidden(), "with no pictures only the first stage is open, and its controls are there already");
await button("Turnaround").hover();
say(await page.locator("#tip").innerText() === "Keep a picture first.", "a grey stage says what it waits for");
await button("Turnaround").click({ force: true });
say(await page.locator("#stages [aria-current]").innerText().then((t) => /Concept art/.test(t)), "and doesn't open");
await page.mouse.move(5, 5);
await shot("01-empty");
say(await button("Make 4 pictures").isDisabled(), "without models the button is off and says what's needed");
await button("Get the models").click();
await text("Before FLUX.3 can download").waitFor();
const inSets = new Set(Object.values(SETS).filter((s) => !s.optional).flatMap((s) => s.models));
const size = Math.round([...inSets].reduce((n, id) => n + MODELS[id].gb, 0));
say(await page.locator("#models").getByText(`${size} GB still to download`).isVisible(), `the model window gives the size (${size} GB)`);
await page.getByLabel("Hugging Face access token").fill("hf_test");
await button("Sign in").click();
await text("This machine is signed in").waitFor();
await page.getByRole("button", { name: /^Download everything missing/ }).click();
await page.waitForTimeout(500);
say(asked.length === inSets.size && new Set(asked).size === asked.length && !asked.includes(MODELS.krea.source), `it asks for each model once, and not the optional one (${asked.length})`);

// 2. Downloads in every state.
const src = (m) => (m.source.startsWith("http") ? { type: "url", url: m.source } : { type: "hf", repo_id: m.source.split("::")[0], subfolder: m.source.split("::")[1] || null, variant: null });
const states = { moss: ["downloading", 2.2e9], qwenVae: ["running", 2.5e8], qwenText: ["waiting", 0], flux: ["error", 0], wanHigh: ["paused", 3e9] };
installs = Object.entries(states).map(([k, [status, bytes]], i) => ({
  id: i, status, bytes, total_bytes: MODELS[k].gb * 1e9, source: src(MODELS[k]), error_reason: status === "error" ? "HTTPError" : null,
  error: null, error_traceback: status === "error" ? "Traceback\nrequests.exceptions.HTTPError: 403 Client Error: Forbidden for url" : null,
}));
await page.getByText("2.2 GB of 5.4 GB").waitFor();
say(await text("Hugging Face refused the download").isVisible(), "a refused download says what to do");
await shot("02-downloads");

// 3. Removing a set keeps what the others need.
installs = [];
installed = Object.entries(MODELS).map(([k, m]) => ({ key: k, hash: "blake3:0", name: m.name, base: m.base, type: m.type, source: m.source }));
await page.waitForTimeout(1500);
const kreaSet = page.locator("#models .set", { hasText: "Krea look" });
await kreaSet.getByRole("button", { name: "Remove" }).click();
say(/Remove Krea-2 Turbo \(int8\)\?/.test(await kreaSet.innerText()), "removing Krea names only Krea: the rest is shared");
await shot("03-remove");
await kreaSet.getByRole("button", { name: "Remove" }).last().click();
await page.waitForTimeout(600);
say(deleted.join() === "krea", `only it was deleted (${deleted.join()})`);
await page.locator("#models").getByRole("button", { name: "Close" }).click();
installed.push({ key: "krea", hash: "blake3:0", name: MODELS.krea.name, base: "krea-2", type: "main", source: MODELS.krea.source });

// 4. A new picture.
await page.waitForTimeout(300);
await shot("04-new");
await button("Change").click();
await shot("05-styles");
await page.getByRole("button", { name: /^Comic book/ }).click();
await page.getByLabel("What do you want to see?").fill("A tall adult knight.");
await button("Make 4 pictures").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 60000 });
const g1 = queued[0].graph.nodes;
say(g1.draw.type === "moss_image_denoise" && g1.words.prompt.startsWith("Comic book panel") && g1.words.prompt.endsWith("A tall adult knight."), "New picture draws with MOSS: the style's words, then the request");
const told = (b, node, field = "prompt") => b.data[0].find((d) => d.node_path === node && d.field_name === field)?.items ?? [];
const each = told(queued[0], "words");
say(new Set(each).size === 4 && each.every((t) => /A tall adult knight\. For this one: [^;]+; [^;]+\.$/.test(t)), "each of the four gets a pose and a camera of its own");
await shot("06-tries");
say(await button("Keep try 1").count() === 1 && await button("Done").isDisabled(), "every one has Keep on it, and going on waits for the first");
await page.locator("#behind").click();
await page.locator(".gallery").waitFor();
say(await page.locator(".gallery .choice").count() === 4 && await page.locator("#strip").isHidden() && await page.locator("#bar h3 + .dim").textContent() === "4", "Back leads to all of them, in the middle of the page");
await shot("06b-gallery");
await page.locator("#back").click();
await page.getByRole("button", { name: "Open try 2" }).click();
await button("Prompt used").or(page.getByText("Prompt used", { exact: true })).first().waitFor();
await page.getByText("Prompt used", { exact: true }).click();
say(await page.locator("#side").getByText(each[1].split("For this one: ")[1], { exact: true }).isVisible(), "an opened one says what was different for it");
await shot("07-one");
await button("Keep").click();
await page.locator(".th span", { hasText: "Kept" }).waitFor();
say((await onBoard("Golem Studio")).length === 4, "all four are on the engine's board");
say(await page.locator("#strip .th button[aria-current=true]").count() === 1 && !await button("Keep").count(), "the strip marks the one on screen");
say(await page.locator(".th").first().locator("span", { hasText: "Kept" }).count() === 1, "and the kept one goes to the front");
say(/^1 Concept art 1 of 2 done\|2 Turnaround 0 of 3 done \(grey\)/.test(await stages()) && await button("Edit").isEnabled() && await button("Make or add").locator("b").count() === 1, "a kept picture finishes the first step and opens the next");
await button("Guide").click();
say(await page.locator("#dialog details").count() === 5 && await page.locator("#dialog details[open] summary").innerText() === "1. Concept art", "the guide opens at the stage you're in");
await page.locator("#dialog summary", { hasText: "2. Turnaround" }).click();
say(await page.getByText("Look at every view for parts that changed sides.").isVisible() && await page.locator("#dialog a").getAttribute("href") === "https://github.com/juicetheforce/golem-studio/blob/main/docs/GUIDE.md", "and has every step, and a link to the full one");
await shot("07a-guide");
await page.keyboard.press("Escape");
const keptName = (await onBoard("Golem Studio")).find((i) => i.starred).image_name;
const openName = async () => (await page.locator("#strip [aria-current=true] img").getAttribute("src")).includes(keptName);
await button("Done").click();
say(await openName() && await button("No changes needed").isVisible() && await page.locator("#stage.paint").count() === 1, "going on opens Edit with the kept one, ready to paint");
await shot("07b-change");
await button("No changes needed").click();
await page.getByText("Draw a box around the character").waitFor();
say(/^✓ Concept art Done\|2 Turnaround 0 of 3 done\|3 Body reference 0 of 2 done \(grey\)\|4 Base mesh & rig 0 of 5 done \(grey\)\|5 Animation Video clips$/.test(await stages()), "No changes needed finishes the stage, and opens Turnaround and the animations");
await shot("07b2-views");
await button("Body reference").hover();
say(/^Finish the turnaround first\. Still to do: Front view, Back view, Side views\.$/.test(await page.locator("#tip").innerText()), "the body reference says which views are still to do");
await button("Base mesh & rig").hover();
say(/^Finish the body reference first\. Still to do: Plain body, Body turnaround\.$/.test(await page.locator("#tip").innerText()), "and the base mesh what it waits for");
await page.mouse.move(5, 5);
await page.locator("#undo").click();
say(await button("No changes needed").isVisible() && /1 of 2 done\|2 Turnaround 0 of 3 done \(grey\)/.test(await stages()), "Undo takes that back and returns to Edit");
say(await page.locator("#strip .many").count() === 1 && await page.locator("#strip .many span").textContent() === "3", "the other three are one stack");
await page.locator("#strip .many button").click();
say(await page.locator("#strip .group .tile").count() === 3 && await page.locator(".tries").count() === 0 && await page.locator("#strip .many").count() === 0, "a click spreads out those three in the row, and leaves the editor alone");
await shot("07d-spread");
await page.locator("#strip .group .tile").first().locator("button").first().click();
say(await page.locator("#strip .group [aria-current=true]").count() === 1, "one of them opens in the editor, and the three stay spread out");
await page.locator("#strip .group").getByRole("button", { name: "Compare all 4" }).click();
say(await page.locator(".tries > *").count() === 4, "Compare all puts the whole set side by side");
await button("Open try 1").click();
say(await page.locator("#side").getByRole("button", { name: "Download", exact: true }).isVisible() && await page.locator("#side").getByRole("button", { name: "Make it 4K" }).isVisible() && await button("Download").count() === 1, "an open picture has them in the side panel, once");
await shot("07c-open");
await button("Make it 4K").click();
await page.locator("#cut, .cut").waitFor({ timeout: 60000 });
const big = (await onBoard("Golem Studio")).find((i) => Math.max(i.width, i.height) === 3840);
say(big && big.width === Math.round(896 * 3840 / 1152), `Make it 4K gives ${big?.width} × ${big?.height}, opened beside the one before`);
await shot("08-4k");
await page.waitForTimeout(500);
say(await button("Make it 4K").count() === 0, "a 4K picture isn't offered 4K again");

// 5. Add a picture and change a part of it.
const file = `${out}/picture.png`;
writeFileSync(file, Buffer.from(await draw(2960, 1648), "base64"));
await page.locator("#bar input[type=file]").setInputFiles(file);
await isTotal(6);
await page.waitForTimeout(800);
await button("Make 4 tries").click();
say(await text("Paint over what you want to change first.").isVisible(), "it asks for a painted area first");
const working = async () => (await api("GET", "v1/images/?is_intermediate=true&limit=1")).total;
const box = await page.locator("#cv").boundingBox();
const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
const stroke = async (...points) => { await page.mouse.move(...points[0]); await page.mouse.down(); for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 6 }); await page.mouse.up(); };
// Picking a piece: it asks before the download, then a loose box paints what's in it, and Undo takes it off.
const tint = (fx, fy) => page.evaluate(([fx, fy]) => { const c = document.querySelector("#cv"); return [...c.getContext("2d").getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data]; }, [fx, fy]);
const plain = await tint(.5, .3);
queued = [];
await button("Pick a piece").click();
say(!queued.length && await button("Download it (0.90 GB)").isVisible(), "Pick a piece asks before it downloads anything");
await shot("08b-pick-ask");
let letGo; hold = new Promise((r) => { letGo = r; });
await button("Download it (0.90 GB)").click();
await text("Starting. If a picture is being drawn").waitFor();
const tell = (now, all, repo = "facebook/sam2.1-hiera-large") => line.send(`42${JSON.stringify(["download_progress", { source: `https://huggingface.co/${repo}/resolve/x/model.safetensors`, current_bytes: now, total_bytes: all }])}`);
while (!said.includes("40")) await page.waitForTimeout(50);
line.send("2");
tell(5e8, 5e9, "someone/else");
tell(3e8, 8.98e8);
await text("0.30 GB of 0.90 GB").waitFor();
const bar = page.locator("#fetching progress");
say(Math.abs(await bar.evaluate((e) => e.position) - 1 / 3) < .01 && said.includes("3"), "the download shows how far it is, and only counts its own files");
await shot("08b-pick-progress");
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();
await button("Pick a piece").click();
say(await text("0.30 GB of 0.90 GB").isVisible() && !await button("Download it (0.90 GB)").count(), "closing the window and opening it again shows the same download");
tell(8.98e8, 8.98e8);
await text("Downloaded. Getting it ready").waitFor();
letGo();
await page.locator("#stage.pick").waitFor({ timeout: 20000 });
say(queued.length === 1 && queued[0].graph.nodes.find.type === "golem_studio_pick", "and gets it after a yes");
queued = [];
await stroke(at(.46, .25), at(.49, .2), at(.54, .4));
await button("Clear").and(page.locator(":enabled")).waitFor({ timeout: 20000 });
await page.waitForTimeout(300);
const sent = queued[0].graph.nodes, inBox = sent.find.box, tinted = await tint(.5, .3);
say(sent.cut.bounding_box.x_max <= 2960 && inBox.x_min > 0 && inBox.x_max < sent.cut.bounding_box.x_max - sent.cut.bounding_box.x_min, "a loose box goes to the engine with some room around it");
say(tinted.some((v, i) => Math.abs(v - plain[i]) > 20), `and the piece in it is painted (${plain} became ${tinted})`);
await shot("08c-picked");
const alike = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 6), edge = () => tint(.47, .27);       // in the box, but not in its middle
const edgeOn = await edge();
await button("Smaller").click();
await page.waitForTimeout(200);
const edgeOff = await edge();
say(!alike(edgeOn, edgeOff) && alike(await tint(.5, .3), tinted) && await button("Smaller").isDisabled(), "Smaller keeps less of it, and stops at the smallest");
await button("Bigger").click();
await button("Bigger").click();
await page.waitForTimeout(200);
say(alike(await edge(), edgeOn) && await button("Bigger").isDisabled(), "Bigger takes more, and stops at the biggest");
await button("Smaller").click();
queued = [];
await page.waitForTimeout(200);
await page.mouse.click(...at(.525, .3));
while (!queued.length) await wait(50);
await text("Finding its edges").waitFor({ state: "detached", timeout: 20000 });
await page.waitForTimeout(300);
const again = queued[0].graph.nodes.find;
say(again.points.length === 1 && again.points[0][2] === false && JSON.stringify(again.box) === JSON.stringify(inBox), "a click on the painted piece looks again without that spot");
say(!alike(await tint(.525, .3), await tint(.49, .3)), "and paints what is left in its place");
await page.locator("#under .tip").hover();
say(/click a painted spot/.test(await page.locator("#tip").innerText()) && await page.locator("#tip").isVisible(), "the question mark says how");
await shot("08d-tip");
await page.mouse.move(5, 5);
say(await page.locator("#tip").isHidden(), "and goes away again");
for (let i = 0; i < 6; i++) { await page.locator("#undo").click(); await page.waitForTimeout(120); }
await page.waitForTimeout(300);
say(await button("Clear").isDisabled(), "Undo takes a picked piece off again");
await stroke(at(.46, .25), at(.49, .2), at(.54, .4));
await page.waitForFunction(() => !document.querySelector("#stage .say"), null, { timeout: 20000 });
const slow = async (r) => { await new Promise((f) => setTimeout(f, 6000)); await r.continue().catch(() => {}); };   // a slow connection: cleaning up mustn't take the mask away first
await page.route(/\/images\/i\/[^/]+\/full$/, slow);
await stroke(at(.62, .25), at(.65, .2), at(.7, .4));
await page.waitForFunction(() => !document.querySelector("#stage .say"), null, { timeout: 20000 });
await page.unroute(/\/images\/i\/[^/]+\/full$/, slow);
await page.waitForTimeout(300);
const both = [await tint(.5, .3), await tint(.66, .3), await tint(.58, .3)];
say(Math.abs(both[0][0] - tinted[0]) < 3 && Math.abs(both[1][0] - both[2][0]) > 20, "a second piece adds to the first, with the gap between them left alone");
await page.locator("#undo").click();
await page.waitForTimeout(300);
say(Math.abs((await tint(.66, .3))[0] - both[2][0]) < 6 && Math.abs((await tint(.5, .3))[0] - tinted[0]) < 3, "and Undo takes off only the last one");
await page.locator("#undo").click();
await page.waitForTimeout(300);
queued = [];
await page.mouse.click(...at(.5, .5));
await text("Couldn't find a piece there. Try a box around it.").waitFor({ timeout: 20000 });
say(queued[0].graph.nodes.find.points.length === 1 && queued[0].graph.nodes.find.points[0][2] === true && !queued[0].graph.nodes.find.box, "a click asks for the piece under it, and says so when there's none");
await button("Paint", { exact: true }).click();
await stroke(at(.45, .45), at(.5, .47), at(.46, .5));
await page.waitForTimeout(200);
await page.locator("#undo").click();
await page.waitForTimeout(200);
say(await button("Clear").isDisabled(), "a stroke can be undone");
await button("Redo").click();
await button("Unpaint").click();
await stroke(at(.5, .47), at(.505, .475));
await button("Paint", { exact: true }).click();
await page.getByLabel("What should change?").fill("Give her solid armoured briefs");
// Draw it new: neither the model nor the helper may see what was there, or every try copies it. This runs the real nodes up to
// what they look at, and compares it with the mask.
await page.locator("#tries").fill("1");
queued = [];
await api("PUT", "v1/queue/default/processor/pause");
await button("Make 1 try").click();
await text("Drawing 1 picture").waitFor();
const seen = structuredClone(queued[0].graph);
say(seen.edges.some((e) => e.source.node_id === "shown" && e.destination.node_id === "picture_1") && seen.edges.some((e) => e.source.node_id === "pictures" && e.destination.node_id === "write")
  && seen.edges.some((e) => e.source.node_id === "close_up" && e.destination.node_id === "latents") && /^<ref_image_0> has an empty flat grey area\. .* In it: Give her/.test(seen.nodes.write.prompt),
"Draw it new hides the painted part from the model and the helper, and says so");
const holes = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); window.hole = i; return i.naturalWidth; }, `/api/v1/images/i/${seen.nodes.mask.image.image_name}/full`);
await button("Cancel").click();
const part = standIn({ batch: { graph: seen, data: [[]] } }).batch.graph, upTo = ["original", "bigger", "cut", "close_up", "mask", "grey", "shown"];
part.nodes = Object.fromEntries(Object.entries(part.nodes).filter(([id]) => upTo.includes(id) || id.startsWith("bigger")));
part.edges = part.edges.filter((e) => part.nodes[e.source.node_id] && part.nodes[e.destination.node_id]);
part.nodes.mask.image = { image_name: (await (await fetch(`${base}/api/v1/images/upload?image_category=mask&is_intermediate=true`, { method: "POST", body: await (async () => {
  const f = new FormData(), png = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: window.hole.naturalWidth, height: window.hole.naturalHeight }); c.getContext("2d").drawImage(window.hole, 0, 0); return c.toDataURL("image/png").split(",")[1]; });
  f.append("file", new Blob([Buffer.from(png, "base64")], { type: "image/png" }), "mask.png");
  return f;
})() })).json()).image_name };
const [job] = (await api("POST", "v1/queue/default/enqueue_batch", { batch: { graph: part, runs: 1 } })).item_ids;
await api("PUT", "v1/queue/default/processor/resume");
let ran;
for (let i = 0; i < 100 && !["completed", "failed"].includes(ran?.status); i++) { await wait(200); ran = await api("GET", `v1/queue/default/i/${job}`); }
const view = ran.session.results[ran.session.source_prepared_mapping.shown?.[0]]?.image?.image_name;
const grey = view && await page.evaluate(async (src) => {
  const i = new Image(); i.src = src; await i.decode();
  const read = (img) => { const c = Object.assign(document.createElement("canvas"), { width: i.naturalWidth, height: i.naturalHeight }), g = c.getContext("2d"); g.drawImage(img, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; };
  const a = read(i), m = read(window.hole), n = { painted: 0, hidden: 0, nearly: 0, rest: 0, grey: 0 };
  for (let k = 0; k < a.length; k += 4) {
    const off = Math.max(...[0, 1, 2].map((c) => Math.abs(a[k + c] - 128))), flat = off < 4;
    if (m[k] < 20) { n.painted++; if (flat) n.hidden++; else if (off < 20) n.nearly++; } else if (m[k] > 235) { n.rest++; if (flat) n.grey++; }
  }
  return n;
}, `/api/v1/images/i/${view}/full`);
say(holes && grey?.painted > 500 && grey.hidden > grey.painted * .95 && grey.hidden + grey.nearly === grey.painted && grey.grey < grey.rest * .3, `and all of it is hidden in the picture they get, with a soft edge (${JSON.stringify(grey)})`);
await stepBack();
await page.locator("#tries").fill("4");
await page.getByText("Touch it up", { exact: true }).click();
say(await page.locator("#variety").isDisabled() && await text("Only with “Draw it new”").isVisible(), "where Variety can't do anything it's off, and says why");
await page.getByText("Keep its shape", { exact: true }).click();
await page.locator("#variety").fill("1");
await page.locator("#side legend .tip").first().hover();
say(/About the same outline/.test(await page.locator("#tip").innerText()), "the question mark says what each way of redrawing does");
await shot("09-paint");
const before = await pixel(.2, .1);
queued = [];
await api("PUT", "v1/queue/default/processor/pause");
await button("Make 4 tries").click();
await text("Drawing 4 pictures").waitFor();
await stepBack();
say(await button("See the tries: 0 of 4 done").isVisible() && await page.getByLabel("What should change?").isVisible(), "leaving tries that are being drawn leaves a way back to them, under the button that started them");
await shot("09b-way-back");
await button("See the tries: 0 of 4 done").click();
say(await text("Drawing 4 pictures").isVisible() && !await page.locator("#under-way button").count(), "it opens them again");
await stepBack();
await api("PUT", "v1/queue/default/processor/resume");
await page.locator("#under-way button").waitFor({ state: "detached", timeout: 90000 });
say(!await page.locator("#stage .tries").count(), "it goes away once they're all done, and nothing opens by itself");
await page.locator("#back").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
const g2 = queued[0].graph.nodes, cutBox = g2.cut.bounding_box;
say(Math.abs(g2.draw.denoising_start - 0.0582) < 0.001 && /Keep its outline/.test(g2.write.prompt) && g2.shown, "and Keep its shape starts from the old picture, with 70% of the work left to do");
say(g2.draw.type === "flux3_denoise" && g2.write && g2.bigger && cutBox.x_max <= 3840 && (cutBox.x_max - cutBox.x_min) < 2000, `Change a part cuts out ${cutBox.x_max - cutBox.x_min} × ${cutBox.y_max - cutBox.y_min} at 4K, with the helper`);
const zoomed = async () => { await wait(300); return +(await page.locator("#zoom").textContent()).replace("%", ""); };
const whole = await zoomed();
await shot("10-change");
await button("What changed").click();
const near = await zoomed();
await button("Whole picture").click();
say(near > whole * 2 && await zoomed() === whole, `tries start out whole (${whole}%), and What changed zooms in (${near}%)`);
await page.getByText("What the helper wrote").click();
say((await page.getByLabel("What the helper wrote").inputValue()).startsWith("A full description from the helper"), "what the helper wrote is shown and can be edited");
say(new Set(told(queued[0], "write")).size === 4, "the helper gets a different direction for each try");
await page.getByLabel("What the helper wrote").fill("My own full description");
say(await page.locator("#variety").isDisabled() && await text("Off: your own words").isVisible(), "and Variety is off while your own words are used");
queued = [];
await button("Make 4 more").click();
await wait(1200);
say(!queued[0].graph.nodes.write && queued[0].graph.nodes.words.prompt === "My own full description", "edited words are used exactly, without the helper");
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
await page.getByRole("button", { name: "Open try 1" }).click();
await button("Before and after").click();
await page.waitForTimeout(1500);
await shot("11-before-after");
await button("Whole picture").click();
await wait(600);
const after = await pixel(.2, .1);
say(before[3] === 255 && before.every((v, i) => Math.abs(v - after[i]) <= 3), `outside the painted area nothing changed on the screen (${before} and ${after})`);
await button("Whole picture").click();
await button("100%").click();
await page.waitForTimeout(300);
say(await page.locator("#zoom").textContent() === "100%", "100% is one pixel for one");
await button("Full screen").click();
await shot("12-full");
await page.keyboard.press("Escape");

// The pixels themselves, in the stored files.
const images = await onBoard("Golem Studio"), changed = images.find((i) => i.width === 3840 && i.height < i.width);
const compare = await page.evaluate(async ([a, w]) => {
  const load = async (u) => createImageBitmap(await (await fetch(u)).blob());
  const one = await load(`/api/v1/images/i/${a}/full`), c = new OffscreenCanvas(one.width, one.height), g = c.getContext("2d");
  g.drawImage(one, 0, 0);
  const d = g.getImageData(0, 0, one.width, one.height).data;
  let l = 1e9, t = 1e9, r = 0, b = 0, solid = true;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] !== 255) solid = false;
    if (d[i] > 180 && d[i + 2] < 140 && Math.abs(d[i + 2] - 120) < 12 && Math.abs(d[i] - 190) < 6) { const x = (i / 4) % one.width, y = (i / 4 - x) / one.width; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  }
  return { l: l / w, t: t / w, r: r / w, b: b / w, solid };
}, [changed.image_name, 3840]);
say(compare.solid && compare.l > .4 && compare.r < .56 && compare.t > .2 && compare.b < .34, `the new colour is only where it was painted (${JSON.stringify(compare)})`);

// The family: both sets of changes are with the picture they were made from, and not in the strip.
const tile = (where, text) => page.locator(`${where} .tile`, { hasText: text });
say(await tile("#family", "Made from").count() === 1 && await tile("#strip", "Solid armoured briefs").count() === 0, "a change is in the family of its picture, not in the strip");
await shot("12b-family");
await tile("#family", "Made from").locator("button").click();
say(await tile("#family", "Solid armoured briefs").count() === 2 && await page.locator("#strip .edits", { hasText: "8 edits" }).count() === 1, "its picture shows both sets, and says it has 8 edits");
await shot("12c-family");
await tile("#family", "Solid armoured briefs").last().locator(".th > button").click();
say(await page.locator("#family .group .tile").count() === 4 && await page.locator(".tries").count() === 0, "a stack in the family spreads out in its row too");
await page.locator("#family .group .tile").nth(1).locator(".th > button").click();
say(await page.locator("#family .group .tile").nth(1).locator("[aria-current=true]").count() === 1 && await tile("#family", "Made from").count() === 1, "and stays spread out when one of its pictures is opened");
await shot("12c2-beside");
await page.locator("#family .group").getByRole("button", { name: "Compare all 4" }).click();
say(await button("Use this prompt again").isVisible() && !await button("Make 4 more").count(), "an older set opens with its own prompt");
await page.locator("#back").click();
await page.locator("#back").click();
await page.locator("#back").click();
await page.locator("#side summary", { hasText: "Edit history" }).click();
say(await page.locator("#side .tree .tree button", { hasText: "Solid armoured briefs" }).count() === 2 && await page.locator("#side .tree [aria-current=true]").count() === 1, "Edit history lists both edits under the picture they were made from");
await shot("12c3-history");

// 6. Faces, a picture to copy from, and keeping the painted area.
await button("Keep changing the same area").click();
queued = [];
await page.getByRole("button", { name: /^Erase the painted area/ }).click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
const g4 = queued[0].graph.nodes;
say(!g4.draw.denoising_start, "Erase always starts from nothing");
say(g4.draw.type === "flux3_denoise" && /^Remove what is in this area/.test(g4.settings.positive_prompt) && !JSON.stringify(queued[0]).includes("briefs") && !JSON.stringify(queued[0]).includes("For this one"), "Erase asks for the painted area to be filled in, not for what is in the box");
say(g4.shown && !g4.write && /only what is around it/.test(g4.words.prompt) && !/Remove what/.test(g4.words.prompt), "what's erased is hidden from the model, which would copy it");
say(await tile("#family", "Erased").count() === 1 && await page.getByRole("button", { name: /^Erase it again/ }).isVisible(), "its tries are called Erased, and it can be done again");
await shot("12d-erased");
say(await page.locator("#behind").innerText() === "← Back to Edit", "Back says where it goes");
await stepBack();
await page.waitForTimeout(600);
say(await button("Clear").isEnabled(), "the painted area can come along to the result");
await page.locator("#strip .tile:not(:has(.many)) .th button").last().click();
await page.waitForTimeout(300);
say(await button("Clear").isDisabled() && await page.locator("#go").isVisible(), "clicking another picture carries on with that one, with nothing painted");
await page.locator("#back").click();
await page.waitForTimeout(300);
say(await button("Clear").isEnabled(), "and Back has the paint again");
await page.waitForTimeout(600);
await page.getByText("A face", { exact: true }).click();
await page.getByText("Best quality, about 2½ min each").click();
await page.getByText("Copy from another picture").click();
await button("Choose an area to copy from").click();
await page.locator(".thumbs button").last().click();
await page.locator(".area canvas").waitFor();
await page.waitForTimeout(700);
const area = await page.locator(".area canvas").boundingBox();
await stroke([area.x + area.width * .45, area.y + area.height * .3], [area.x + area.width * .55, area.y + area.height * .5]);
await shot("13-area");
await button("Use this area").click();
await shot("14-face");
queued = [];
const was = await working();
await button("Make 4 tries").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
await wait(2500);
const g3 = queued[0].graph.nodes;
say(g3.draw.type === "qwen_image_denoise" && g3.draw.steps === 40 && !g3.fast && g3.like_cut && /picture 2/.test(g3.words.prompt) && !g3.write, "a face uses Qwen at best quality, with the other picture's area");
say(await working() <= was, `the working pictures are cleared away (${was} before, ${await working()} after)`);

// 7. Another angle, and the clip.
await button("Open try 2").click();
await button("Use this one").click();
say(await page.locator("#stage").getByRole("button", { name: "✓ Kept", exact: true }).waitFor({ timeout: 5000 }).then(() => true, () => false) && await page.locator("#stage.paint, #stage.unpaint, #stage.pick").count() === 1, "Use this one keeps a try and goes on with it in Edit");
await button("Done editing").click();
await button("Another angle, as one loose picture").click();
say(await button("Front view").getAttribute("aria-pressed") === "true" && await page.locator("#behind").innerText() === "← Back to Front view", "another angle is part of Turnaround");
await page.getByText("Left side", { exact: true }).click();
await shot("15-angle");
queued = [];
await button("Make 4 views").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
say(queued[0].graph.nodes.draw.type === "flux3_denoise" && /<ref_image_0>, seen from the character's left side/.test(queued[0].graph.nodes.words.prompt) && !queued[0].graph.nodes.write, "Another angle asks for the chosen side of the current picture");
// Words edited beside one set of tries stay with that request.
await stepBack();
await page.getByText("Shape and helper").click();
await page.getByText("Let the helper fill in the detail").click();
await button("Make 4 views").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
await page.getByText("What the helper wrote").click();
await page.getByLabel("What the helper wrote").fill("My own words for the angle");
queued = [];
await button("Make 4 more").click();
await wait(1200);
say(!queued[0].graph.nodes.write && queued[0].graph.nodes.words.prompt === "My own words for the angle", "edited words are used for another angle too");
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
queued = [];
await button("Make 4 more").click();
await wait(1200);
say(queued[0].graph.nodes.words.prompt === "My own words for the angle", "and stay in use for the four after that");
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
await makeOrAdd();
await page.getByText(/^Quick draft/).click();
queued = [];
await button("Make 4 pictures").click();
await wait(1200);
say(queued[0].graph.nodes.write?.prompt.includes("A tall adult knight.") && !JSON.stringify(queued[0].graph).includes("My own words"), "a new picture uses its own request, not words edited elsewhere");
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
await stepBack();

// A reference picture.
await page.locator(".gallery .th button").last().click();
await button("Make more like this").click();
say(await page.locator("#ref img").count() === 1 && await page.locator(".gallery").isVisible(), "Make more like this opens Make or add with it");
await page.getByText("Copy closely", { exact: true }).click();
await page.getByLabel("What should be different?").fill("");
await shot("15b-reference");
queued = [];
await button("Make 4 pictures").click();
await page.getByRole("button", { name: "Open try 4" }).waitFor({ timeout: 90000 });
const copy = queued[0].graph.nodes, asIs = copy.settings.studio;
say(copy.draw.type === "flux3_denoise" && copy.like_1 && / again: the same composition.*Only small details differ/.test(copy.write.prompt) && !copy.write.prompt.includes("Comic book") && asIs.take === "close" && asIs.ref === copy.like_1.image.image_name, "Copy closely works without a request, and leaves the style out");
await stepBack();
await page.getByLabel("What should be different?").fill("Black armour");
await page.getByText("Same character", { exact: true }).click();
say(await page.getByLabel("What do you want to see?").inputValue() === "A tall adult knight.", "each keeps its own request");
await page.getByText("Style only", { exact: true }).click();
say(await page.getByLabel("How strongly").isVisible(), "Style only can be set stronger or weaker");
await page.locator("#ref .tip").hover();
say(/Copy closely: .*\nSame character: .*\nStyle only: /.test(await page.locator("#tip").innerText()), "the question mark explains the three");
await shot("15c-reference-tip");
await page.locator("#ref").getByRole("button", { name: "Remove" }).click();
say(await page.locator("#ref").getByRole("button", { name: "Choose a picture" }).isVisible(), "and the reference can be taken away");

// How many at a time.
await page.getByLabel("How many").fill("16");
await page.locator("#variety").fill("4");
say(await text("Pose, camera, expression and light").isVisible(), "the Variety slider says what it changes");
await shot("16a-how-many");
await page.locator("#variety").fill("0");
queued = [];
await button("Make 16 pictures").click();
await wait(1000);
say(!JSON.stringify(queued[0]).includes("For this one"), "and all the way down adds nothing");
await page.getByRole("button", { name: "Open try 16" }).waitFor({ timeout: 120000 });
const tiles = await page.locator(".tries canvas").evaluateAll((all) => all.map((c) => { const r = c.getBoundingClientRect(), s = document.getElementById("stage").getBoundingClientRect(); return r.width > 100 && r.height > 80 && r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1; }));
say(tiles.length === 16 && tiles.every(Boolean), "sixteen tries all fit in the middle");
await button("100%").click();
await wait(4000);
const loads = [], seeLoad = (r) => { if (/\/images\/i\//.test(r.url())) loads.push(r.url()); };
page.on("request", seeLoad);
await page.getByRole("button", { name: "Zoom in" }).click();
await wait(2500);
page.off("request", seeLoad);
say(!loads.length, `and stay loaded while zooming (${loads.length} loaded again)`);
await shot("16b-sixteen");
await page.getByLabel("How many").fill("1");
await button("Make 1 more").click();
await button("Keep").waitFor({ timeout: 60000 });
await shot("16c-one");
say(await page.locator(".tries").count() === 0 && await button("Make 1 more").isVisible(), "a single one opens by itself, with the request beside it to change and run again");
await page.getByLabel("How many").fill("4");
await button("Animation").click();
await shot("16-move");
await button("Make the clip").click();
await text("This one failed").waitFor({ timeout: 60000 });
say(clip.graph.nodes.draw.num_frames === 81 && Math.min(clip.graph.nodes.draw.width, clip.graph.nodes.draw.height) === 480, "Make it move queues one 480p clip");
say(!await page.getByText("The engine gave no reason").count(), "a job the engine can't do shows as failed, with its reason");
await shot("17-failed");
await stepBack();

// 8. Deleting, the bin, undo, and downloads.
const count = async () => +(await page.locator("#bar h3 + .dim").textContent());
const had = await count();
await page.getByRole("button", { name: /^Select the \d+ I didn't keep/ }).click();
const some = +(await page.locator("#bar strong").textContent()).split(" ")[0];
await shot("18-select");
await button("Delete").click();
await page.getByText(`${some} moved to the bin`).waitFor();
say(await count() === had - some && (await onBoard("Golem Studio bin")).length === some, `${some} pictures go to the bin together`);
await page.locator("#toast button").click();
await isTotal(had);
say(true, "undo brings them back");
await button("Redo").click();
await isTotal(had - some);
await page.getByRole("button", { name: /^Bin/ }).click();
await shot("19-bin");
await page.locator(".thumbs button").first().click();
await isTotal(had - some + 1);
await button("Empty the bin").click();
await button("Delete for good").click();
await page.getByText("Bin emptied").waitFor();
say((await onBoard("Golem Studio bin")).length === 0 && await page.locator("#undo").isDisabled(), "emptying the bin deletes them and clears the undo that would need them");
const [file1] = await Promise.all([page.waitForEvent("download"), (async () => { await page.locator(".th button").first().click(); await button("Download").first().click(); })()]);
say(/^golem-studio-\d{4}-\d\d-\d\d-\w+\.png$/.test(file1.suggestedFilename()), `a download comes through the browser (${file1.suggestedFilename()})`);

// 9. Settings, and the same from another computer.
await button("Settings").click();
await page.getByRole("button", { name: /^Reef/ }).click();
await shot("20-settings");
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();
await wait(900);
const other = await (await browser.newContext({ viewport: { width: 1500, height: 1050 } })).newPage();
await prepare(other);
await other.goto(base + "/studio/");
await other.getByRole("button", { name: /^My first project/ }).click();
await other.locator(".th").first().waitFor();
say(await other.evaluate(() => document.documentElement.dataset.look) === "reef" && await other.locator("#strip .th button[aria-current=true]").count() === 1, "another computer shows the same colours and picture");
await shot("21-reef", other);
await other.setViewportSize({ width: 420, height: 900 });
say(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits a narrow window");
await shot("22-narrow", other);

// More kept pictures than fit in one page of them.
await other.route(/\/api\/v1\/(images|videos)\/\?.*limit=300/, (r) => r.continue({ url: r.request().url().replace("limit=300", "limit=3") }));
await other.reload();
await other.locator(".th").first().waitFor();
await other.getByRole("button", { name: "Concept art", exact: true }).click();
await other.locator(".th .kept").first().waitFor();
say(await other.locator(".th .kept").count() >= 3 && await other.locator("#strip .line").count() === 1 && await other.getByRole("button", { name: "Older ones" }).isVisible(), "with more kept than one page holds, the newest is still there");
// The reference picture can be older than all of those.
const keptState = JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio"));
const mainId = Object.keys(keptState.projects)[0];
const oldest = (await onBoard("Golem Studio")).filter((i) => !i.starred && i.image_name !== keptState.projects[mainId].current).sort((a, b) => a.created_at.localeCompare(b.created_at))[0].image_name;
const withRef = async (ref) => {
  await api("POST", "v1/client_state/default/set_by_key?key=golem-studio", JSON.stringify({ ...keptState, projects: { [mainId]: { ...keptState.projects[mainId], ref } } }));
  await other.reload();
  await other.locator(".th").first().waitFor();
  await makeOrAdd(other);
  await wait(900);        // until what this visit remembers is written
  return other.locator("#ref img").count();
};
say(await withRef(oldest) === 1 && await withRef("gone.png") === 0, "a reference picture older than the ones shown is still used, and one that's gone isn't");
await withRef(null);

// 10. Pictures from 0.7.0's boards.
const old = await api("POST", "v1/boards/?board_name=New%20concept");
const saved = JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")), { current } = Object.values(saved.projects)[0];   // always shown, whatever its board
const moving = (await onBoard("Golem Studio")).filter((i) => i.image_name !== current).slice(0, 1).map((i) => i.image_name);
await api("POST", "v1/board_images/batch", { board_id: old.board_id, image_names: moving });
await page.reload();
await page.locator(".th").first().waitFor();
await button("Concept art").click();
await wait(300);
const now = await count();
await button("Settings").click();
await page.getByText("The three buttons made 1 result").waitFor();
await button("Bring them in here").click();
await isTotal(now + 1);
say(true, "results of 0.7.0's buttons can be brought in");
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();

// 11. Home and projects.
const card = (name) => page.locator(".project", { has: page.getByText(name, { exact: true }) });
const theirs = () => page.locator("#strip .tile").count();
const inFirst = await count();
await page.locator("#home-open").click();
await card("My first project").getByText(new RegExp(`^Character · ${inFirst} pictures`)).or(card("My first project").getByText(/pictures, 1 clip/)).first().waitFor();
await page.locator(".hero img").waitFor();
await wait(500);
await page.waitForFunction(() => /[GM]B\s+in total/.test(document.querySelector(".totals").innerText));
say(/\d\s+models?\s+Space used[^]*pictures and clips[^]*models[^]*in total/i.test(await page.locator(".totals").innerText()) && await page.locator(".cover img").count() === 1, "Home shows a picture, the project with its cover, and the totals");
await shot("23-home");
await button("New project").click();
await page.locator("#name").fill("Style tests");
await button("Go on").click();
await button("Character").click();
await button("Create it").click();
await text("Start with a picture").waitFor();
say(await page.locator("#which option:checked").textContent() === "Style tests" && await theirs() === 0, "a new project opens empty, with its name at the top");
await page.getByLabel("What do you want to see?").fill("A tall adult archer.");
await button("Make 4 pictures").click();
await page.locator(".tries").waitFor();
await page.locator("#which").selectOption({ label: "My first project" });
await button("Concept art").click();          // it opens in Turnaround, where the row has only what was kept
await isTotal(inFirst);
say(!await page.getByRole("button", { name: /being drawn: see them/ }).count(), "what's being drawn for one project isn't offered in another");
await page.goBack();
await isTotal(4);
say((await onBoard("Golem Studio: Style tests")).length === 4 && await count() === 4, "pictures land in the project they were asked in, and the browser's Back goes back to it");
await page.reload();
await isTotal(4);
say(true, "a reload stays in the project");

await page.locator("#which").selectOption({ label: "My first project" });
await button("Concept art").click();
await isTotal(inFirst);
await page.locator("#strip .th").first().hover();
await page.locator("#strip .th input").first().click();
await page.locator("#strip .th input").nth(1).click();
const names = (await onBoard("Golem Studio")).length;
await button("Move to…").click();
await shot("24-move");
await page.locator("#dialog").getByRole("button", { name: "Style tests" }).click();
await text("2 pictures moved to Style tests").waitFor();
await isTotal(inFirst - 2);
say((await onBoard("Golem Studio: Style tests")).length === 6, "selected pictures move to another project");
await page.locator("#undo").click();
await isTotal(inFirst);
say((await onBoard("Golem Studio")).length === names, "and Undo brings them back");
await page.locator("#redo").click();
await isTotal(inFirst - 2);

await makeOrAdd();
if (await page.locator("#ref").getByRole("button", { name: "Remove" }).count()) await page.locator("#ref").getByRole("button", { name: "Remove" }).click();
await button("Choose a picture").click();
await page.locator("#dialog select").selectOption({ label: "Style tests" });
await page.waitForFunction(() => document.querySelectorAll("#dialog .thumbs button").length === 6);
await page.locator("#dialog .thumbs button").last().click();
await page.locator("#ref img").waitFor();
await wait(700);
await page.reload();
await makeOrAdd();
await isTotal(inFirst - 2);
say(await page.locator("#ref img").count() === 1, "a picture from another project can be the reference, also after a reload");
const refName = Object.values(JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")).projects).find((p) => p.ref).ref;
const kept = async () => (await onBoard("Golem Studio: Style tests")).find((i) => i.image_name === refName)?.starred;
const keptBefore = await kept();
const make = page.getByRole("button", { name: /^Make (\d+ pictures|1 picture|it)$/ }), many = parseInt((await make.textContent()).match(/\d+/)?.[0] || 1);
await make.click();
for (let i = 0; i < 40 && !await kept(); i++) await wait(250);
say(keptBefore === false && await kept(), "using a picture from another project keeps it there");
await isTotal(inFirst - 2 + many);

// The newest picture isn't in the project opened last, nor a kept one.
await page.locator("#which").selectOption({ label: "Style tests" });
await isTotal(6);
await page.locator("#home-open").click();
await page.locator(".hero img").waitFor();
const heroOf = async () => decodeURIComponent((await page.locator(".hero img").last().getAttribute("src")).split("/i/")[1].split("/")[0]);
const everything = [...await onBoard("Golem Studio"), ...await onBoard("Golem Studio: Style tests")].map((i) => i.image_name), slide = [await heroOf()];
for (let i = 0; i < 60 && slide.length < 3; i++) { await wait(500); const now = await heroOf(); if (now !== slide.at(-1)) slide.push(now); }
say(new Set(slide).size === 3 && slide.every((n) => everything.includes(n)), "the large picture on Home changes by itself, through the pictures of the projects");
await button("Settings").click();
await page.locator("#dialog").getByText("The newest one").click();
await wait(700);
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();
const newestOf = [...await onBoard("Golem Studio"), ...await onBoard("Golem Studio: Style tests")].reduce((a, b) => (a.created_at >= b.created_at ? a : b));
say(!newestOf.starred && (await page.locator(".hero img").getAttribute("src")).includes(newestOf.image_name), "Home shows the newest picture of all the projects");
await card("Style tests").getByRole("button", { name: /^Options/ }).click();
await button("Rename").click();
await page.locator("#name").fill("Archers");
await button("Save").click();
await card("Archers").getByRole("button", { name: /^Options/ }).click();
await button("Change the cover").click();
await page.locator("#dialog .thumbs button").nth(5).click();
await wait(700);
const newer = Object.values(JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")).projects).find((p) => p.cover);
say(newer && (await card("Archers").locator(".cover img").getAttribute("src")).includes(newer.cover), "a project can be renamed and given a cover");
await card("My first project").getByRole("button", { name: /^Options/ }).click();
say(await page.locator("#dialog").getByRole("button", { name: "Delete" }).isDisabled(), "the first project can't be deleted");
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();
await shot("25-home-two");
await page.setViewportSize({ width: 420, height: 900 });
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Home fits a narrow window");
await shot("26-home-narrow");
await page.setViewportSize({ width: 1500, height: 1050 });
const inBin = (await onBoard("Golem Studio bin")).length;
await card("Archers").getByRole("button", { name: /^Options/ }).click();
await page.locator("#dialog").getByRole("button", { name: "Delete" }).click();
await page.locator("#dialog").getByText("Its pictures go to the bin").waitFor();
await page.locator("#dialog").getByRole("button", { name: "Delete", exact: true }).click();
await text("Its pictures are in the bin").waitFor();
await wait(500);
say(await page.locator(".project").count() === 1 && (await onBoard("Golem Studio bin")).length === inBin + 6, "deleting a project puts its pictures in the bin");
await button("Turn tips off").click();
say(await page.locator(".tipbox").count() === 0, "tips can be turned off");
await button("Settings").click();
await page.getByLabel("Show tips").check();
await page.locator("#dialog").getByRole("button", { name: "Close" }).click();
say(await page.locator(".tipbox").count() === 1, "and on again in Settings");
await wait(900);
await page.goto(base + "/studio/#project-gone");
await page.reload();
await card("My first project").waitFor();
say(await page.locator("#col").isHidden(), "the address of a project that's gone leads to Home");

// What 0.8.6 left behind: one current picture and reference, and no word of projects.
await wait(900);
const { projects: dropped, home: too, ...before086 } = JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio"));
const left = await onBoard("Golem Studio"), older = left.at(-1).image_name;
await page.goto("about:blank");
await api("POST", "v1/client_state/default/set_by_key?key=golem-studio", JSON.stringify({ ...before086, current: older, ref: older, ask: { ...before086.ask, new: "A knight from long ago" } }));
await page.goto(base + "/studio/");
await card("My first project").getByRole("button", { name: /^My first/ }).click();
await isTotal(left.length);
await wait(900);
const taken = Object.values(JSON.parse(await api("GET", "v1/client_state/default/get_by_key?key=golem-studio")).projects)[0];
say(taken.current === older && taken.ref === older && taken.ask.new === "A knight from long ago", "coming from 0.8.6, the picture and reference that were open still are, and so is what was typed");

say(!errors.length, `no errors in the browser${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
await browser.close();
process.exit(failed ? 1 : 0);
