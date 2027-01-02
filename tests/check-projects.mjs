// Cloud sessions only (needs node and Playwright): projects and their tasks in a real browser against a real, running InvokeAI.
// Use a throwaway root: it empties the page's boards first.
//   node tests/check-projects.mjs http://127.0.0.1:9190 <folder for screenshots>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { OLD_ANGLES, OLD_MOVE } from "../web/recipes.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [base, out] = process.argv.slice(2);
if (!out) { console.error("usage: node tests/check-projects.mjs <InvokeAI address> <folder>"); process.exit(64); }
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
const boards = async () => (await api("GET", "v1/boards/?all=true")).filter((b) => /^Golem Studio/.test(b.board_name));
const named = async () => (await boards()).map((b) => b.board_name).filter((n) => n !== "Golem Studio bin").sort();
const state = async () => JSON.parse(await api("GET", KEY.replace("%s", "get")));

// A flat picture, as a PNG.
const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcs[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), a = Buffer.alloc(4), b = Buffer.alloc(4); a.writeUInt32BE(data.length); b.writeUInt32BE(crc(body)); return Buffer.concat([a, body, b]); };
function png(r, g, b, w = 320, h = 400) {
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}
async function add(board, n, colour) {
  for (let i = 0; i < n; i++) {
    const form = new FormData();
    form.append("file", new Blob([png(...colour.map((c) => Math.min(255, c + i * 12)))], { type: "image/png" }), "a.png");
    await api("POST", `v1/images/upload?image_category=general&is_intermediate=false&board_id=${board}`, form);
  }
}

// What 0.11.0 leaves behind: every task is a project of its own.
for (const b of await boards()) await api("DELETE", `v1/boards/${b.board_id}?include_images=true`);
await api("POST", KEY.replace("%s", "delete"));
const make = async (name, n, colour) => { const { board_id } = await api("POST", "v1/boards/?board_name=" + encodeURIComponent(name)); await add(board_id, n, colour); return board_id; };
const first = await make("Golem Studio", 3, [60, 90, 160]), hero = await make("Golem Studio: Hero", 2, [170, 80, 90]), scythe = await make("Golem Studio: Scythe", 4, [70, 150, 120]);
await make("Golem Studio: Walks", 0, []); await make("Golem Studio: Other game", 1, [150, 130, 60]);
await api("POST", KEY.replace("%s", "set"), JSON.stringify({ projects: { [first]: { current: null, ref: null, opened: 5, name: "Start" }, [hero]: { current: null, ref: null, opened: 9 } },
  ask: { change: "", new: "A knight with a dented shield", like: "", move: OLD_MOVE, angle: { behind: OLD_ANGLES[0], left: OLD_ANGLES[1].replace("blue-grey", "red") } } }));
const untouched = await named();

const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1500, height: 1050 } }), errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// The 500 is the one made here on purpose.
page.on("console", (m) => { if (m.type() === "error" && !/styles\/|404|status of 500/.test(m.text())) errors.push(m.text()); });
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const button = (name) => page.getByRole("button", { name, exact: true }), dialog = (name) => page.locator("#dialog").getByRole("button", { name, exact: true });
const card = (name) => page.locator("#home .project", { has: page.locator("strong", { hasText: new RegExp(`^${name}$`) }) });
const cards = async () => (await page.locator("#home").isVisible() ? page.locator("#home .project strong").allInnerTexts() : []);
/** Delete, in the window that asks whether you're sure. */
const sure = async () => { await page.locator("#dialog").getByRole("heading", { name: /^Delete .+\?$/ }).waitFor(); await dialog("Delete").click(); };
const open = (name) => card(name).locator(".open").click(),options = (name) => card(name).locator(".options").click();
const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (await test()) return true; await wait(150); } console.log("   waited for:", what); return false; };
const tiles = (n) => until(async () => await page.locator("#strip .tile, .gallery .tile").count() === n, `${n} pictures`);      // in the row, or the ones to choose from
const has = (names) => until(async () => JSON.stringify((await cards()).sort()) === JSON.stringify([...names].sort()), names.join(", "));
const name = async (value, go) => { await page.locator("#name").fill(value); await dialog(go).click(); };

/** On the page that asks what to create: a character, with this name or the one that's there. */
const create = async (value = "", on = page) => { const press = (label) => on.locator("#home").getByRole("button", { name: label, exact: true }).click(); await press("Character"); if (value) await on.locator("#task-name").fill(value); await press("Create it"); };

await page.goto(base + "/studio/");
say(await has(["Hero", "Start", "Scythe", "Walks", "Other game"]), "everything from 0.11.0 is still there, each as a project");
say(await page.locator("#undo").isHidden() && await page.locator("#inside").isHidden(), "Home is as it was");

// Put them together.
await button("Group projects").click();
say(await button("Put into a new project").isDisabled(), "nothing is picked to begin with");
await button("Pick all").click();
await open("Other game");
await shot("01-picking");
say(/^4 picked/.test(await page.locator(".pickbar").innerText()) && await card("Other game").locator(".open").getAttribute("aria-pressed") === "false", "all but one are picked");
await button("Put into a new project").click();
say(await page.locator("#name").inputValue() === "", "the name is the user's to choose");
await name("other GAME", "Put them in");
say(await page.getByText("There's already a project called Other game").isVisible(), "a name that's taken is refused, and says why");
await name("Big game", "Put them in").catch(() => {});
say(await has(["Big game", "Other game"]), "four projects became one");
await shot("02-grouped");
say(/^4 tasks · 9 pictures/.test(await card("Big game").locator(".about .dim").innerText()) && await card("Big game").locator(".cover img").count() === 3, "its card says what's inside, with three covers");
say(JSON.stringify(await named()) === JSON.stringify(["Golem Studio", "Golem Studio: Big game ▸ Hero", "Golem Studio: Big game ▸ Scythe", "Golem Studio: Big game ▸ Walks", "Golem Studio: Other game"]), "the names are kept with the engine, and the first board keeps its own");
await wait(600);
await page.reload();
say(await has(["Big game", "Other game"]), "and a reload shows the same");

// Undo and Redo, also from a page that forgot them.
await options("Big game"); await dialog("Rename").click(); await name("A ▸ game", "Save");
say(await has(["A game", "Other game"]), "a project can be renamed, without the sign that stands between a project and its tasks");
await page.locator("#undo").click();
say(await has(["Big game", "Other game"]), "Undo takes the name back");
await page.locator("#redo").click();
say(await has(["A game", "Other game"]), "and Redo gives it again");
await page.keyboard.press("Control+z");
await has(["Big game", "Other game"]);

// Its page.
await open("Big game");
say(await has(["Hero", "Start", "Scythe", "Walks"]) && await page.locator("#home h1").innerText() === "Big game" && await page.locator("#col").isHidden(), "opening it shows its tasks");
await shot("03-project");
await page.reload();
say(await has(["Hero", "Start", "Scythe", "Walks"]), "a reload stays there");
await open("Scythe");
say(await tiles(4) && await page.locator("#inside").innerText() === "Big game" && await page.locator("#which option:checked").innerText() === "Scythe", "a task opens with its own pictures, and its project beside it");
await shot("04-task");
// What's typed belongs to the task. Up to 0.11.0 it was the same everywhere, and came with words for one particular character.
const want = page.locator("#want");
say(await page.locator(".gallery").isVisible() && await button("Turnaround").getAttribute("aria-disabled") === "true", "nothing in it was kept, so it opens with its pictures to choose from");
say(await want.inputValue() === "", "another task doesn't get the words typed for the one opened last");
await want.fill("A wooden crate");
await page.locator("#which").selectOption({ label: "Hero" });
say(await tiles(2), "the list goes to another task");
say(await want.inputValue() === "A knight with a dented shield", "that one keeps them");
await button("Keep").first().click(); await button("Done").click(); await button("No changes needed").click();
await button("Another angle, as one loose picture").click();
say(/^The same character as in picture 1, seen from directly behind\./.test(await want.inputValue()), "Another angle asks for the character, not for the one it used to come with");
await page.getByText("Left side", { exact: true }).click();
say(/plain red sky/.test(await want.inputValue()), "but a request that someone changed is kept");
await button("Animation").click();
say(/^The character, an adult, walks slowly/.test(await want.inputValue()), "and so does Make it move");
await page.goBack(); await tiles(4);
say(await want.inputValue() === "A wooden crate", "each task has its own words again when you come back");
await page.goForward(); await tiles(2);
say(await page.getByText("Draw a box around the character").isVisible(), "a task opens where its work is");
await page.goBack(); await tiles(4); await page.goBack();
say(await has(["Hero", "Start", "Scythe", "Walks"]), "the browser's Back goes back the same way");
await open("Hero"); await tiles(2);
await page.locator("#back").click();
say(await has(["Hero", "Start", "Scythe", "Walks"]), "the page's own Back leads from a task to its project");
await open("Hero"); await tiles(2);
await page.locator("#inside").click();
say(await has(["Hero", "Start", "Scythe", "Walks"]), "and so does the project's name");

// Tasks: new, renamed, moved, away while something happens.
await page.locator("#home").getByRole("button", { name: "New task" }).click(); await create("New guy");
say(await until(async () => await page.locator("#which option:checked").innerText().catch(() => "") === "New guy", "New guy") && await page.locator("#inside").innerText() === "Big game", "a new task opens, in the same project");
await page.locator("#task-new").click(); await create("Another");
await until(async () => await page.locator("#which option:checked").innerText().catch(() => "") === "Another", "Another");
say((await named()).includes("Golem Studio: Big game ▸ Another"), "also from inside a task");
await page.locator("#home-open").click(); await has(["Big game", "Other game"]); await open("Big game");
await has(["Hero", "Start", "Scythe", "Walks", "New guy", "Another"]);
await options("Another"); await dialog("Rename").click(); await name("Shield", "Save");
say(await has(["Hero", "Start", "Scythe", "Walks", "New guy", "Shield"]), "a task can be renamed");
await options("Start"); await dialog("Rename").click(); await name("First tries", "Save");
await has(["Hero", "First tries", "Scythe", "Walks", "New guy", "Shield"]);
await wait(600);
say((await state()).projects[first].name === "First tries" && (await state()).projects[first].project === "Big game" && (await named()).includes("Golem Studio"), "also the first one, whose board keeps its name");
await options("First tries");
say(await dialog("Delete").isDisabled(), "but the first one can't be deleted");
await dialog("Close").click();
await options("Scythe"); await dialog("Move to another project").click(); await dialog("Other game").click();
say(await has(["Hero", "First tries", "Walks", "New guy", "Shield"]) && (await named()).includes("Golem Studio: Other game ▸ Scythe"), "a task moves to another project");
await page.locator("#undo").click();
say(await has(["Hero", "First tries", "Scythe", "Walks", "New guy", "Shield"]), "and Undo brings it back");
await options("Walks"); await dialog("Move to another project").click(); await dialog("New project").click();
say(await page.locator("#name").inputValue() === "Walks", "a task that becomes a project starts with its own name");
await dialog("Create it and move").click();
await has(["Hero", "First tries", "Scythe", "New guy", "Shield"]);
await page.locator("#home-open").click();
say(await has(["Big game", "Other game", "Walks"]) && (await named()).includes("Golem Studio: Walks"), "and can be one again");
await options("Walks"); await dialog("Put into a project").click();
say(await card("Walks").locator(".open").getAttribute("aria-pressed") === "true", "the card's own menu picks it");
await shot("05-into");
await button("Put into Big game").click();
say(await has(["Big game", "Other game"]) && /^6 tasks/.test(await card("Big game").locator(".about .dim").innerText()), "and it goes into a project that's there already");

// A project with one task opens straight into it, and a new one starts that way.
await open("Other game");
say(await tiles(1) && await page.locator("#inside").isHidden(), "a project with only one task opens straight into it");
await page.locator("#which").selectOption({ label: "Hero" });
await button("Front view").waitFor();
say(await tiles(1), "a task that got to Turnaround opens there, and the row has only what was kept");
await button("Concept art").click();
say(await tiles(2) && await page.locator("#inside").innerText() === "Big game", "its list leads to the tasks of other projects too");

// Pictures go from task to task.
await page.locator("#strip .th").first().hover();
await page.locator("#strip .th input").first().click();
await button("Move to…").click();
await shot("06-move");
await dialog("Scythe").click();
say(await tiles(1) && (await api("GET", `v1/images/names?board_id=${scythe}&is_intermediate=false`)).image_names.length === 5, "a picture moves to another task");
await page.locator("#undo").click();
say(await tiles(2), "and Undo brings it back");

// Undo belongs where it was done: not a task's from Home, nor the other way round.
await page.locator("#home-open").click(); await has(["Big game", "Other game"]);
await page.keyboard.press("Control+z");
say(await has(["Big game", "Other game", "Walks"]) && (await api("GET", `v1/images/names?board_id=${hero}&is_intermediate=false`)).image_names.length === 2, "Undo on Home undoes what was done on Home");

// The same page on another computer.
const other = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await other.goto(base + "/studio/#in-Big game");
await other.locator("#home .project").first().waitFor();
await options("Big game"); await dialog("Rename").click(); await name("Big game 2 / 100% & #1", "Save");
say(await has(["Big game 2 / 100% & #1", "Other game", "Walks"]), "a name can have signs in it");
await open("Big game 2 / 100% & #1");
say(await until(async () => await page.locator("#home h1").innerText() === "Big game 2 / 100% & #1", "its page"), "and still has a page");
say(await until(async () => await other.locator("#home h1").innerText().catch(() => "") === "Golem Studio", "Home"), "a page open elsewhere on the old name goes Home");
await other.close();

// An error halfway leaves nothing half done.
let calls = 0;
await page.route("**/api/v1/boards/*", (r) => (r.request().method() === "PATCH" && ++calls === 2 ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
const beforehand = await named();
await options("Big game 2 / 100% & #1"); await dialog("Rename").click(); await name("Broken", "Save");
await page.getByText("The engine answered with error 500.").waitFor();
await wait(500);
say(JSON.stringify(await named()) === JSON.stringify(beforehand) && await has(["Big game 2 / 100% & #1", "Other game", "Walks"]), "if the engine fails halfway, every name is as it was");
await page.unroute("**/api/v1/boards/*");

// A slow one that ends after something else was opened.
await page.route("**/api/v1/boards/*", async (r) => { if (r.request().method() === "PATCH") await wait(500); await r.continue(); });
await options("Other game"); await dialog("Rename").click(); await name("Slow game", "Save");
await open("Big game 2 / 100% & #1"); await has(["Hero", "First tries", "Scythe", "New guy", "Shield"]); await open("Hero"); await tiles(2);
await page.locator("#home-open").click();
say(await has(["Big game 2 / 100% & #1", "Slow game", "Walks"]), "a rename that takes a while is there when you come back");
await options("Slow game"); await dialog("Rename").click(); await name("Other game", "Save");
await page.evaluate((id) => { location.hash = "#project-" + id; }, hero);
await page.getByText("It's called Other game now").waitFor();
say(await page.locator("#toast button").count() === 0 && await page.locator("#which option", { hasText: "Other game" }).count() === 1, "one that ends in a task doesn't offer an Undo that would undo something else there");
await page.unroute("**/api/v1/boards/*");
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);

// Undo pressed while it's still going on, and then also Redo.
await page.route("**/api/v1/boards/*", async (r) => { if (r.request().method() === "PATCH") await wait(400); await r.continue(); });
const settled = await named();
await options("Big game 2 / 100% & #1"); await dialog("Rename").click(); await name("Too soon", "Save");
await page.keyboard.press("Control+z");
await wait(400 * 12);
say(JSON.stringify(await named()) === JSON.stringify(settled) && await has(["Big game 2 / 100% & #1", "Other game", "Walks"]), "Undo waits for what it takes back");
await page.keyboard.press("Control+y"); await page.keyboard.press("Control+z"); await page.keyboard.press("Control+y");
await wait(400 * 18);
say((await named()).some((n) => /Too soon/.test(n)) && await has(["Too soon", "Other game", "Walks"]), "and Redo, Undo and Redo in one go end in the right place");
await page.keyboard.press("Control+z");
await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
// A second change while the first is still going on starts from what the first one makes of it.
await options("Walks"); await dialog("Rename").click(); await name("Runs", "Save");
await card("Walks").locator(".options").click();
await dialog("Rename").waitFor();
say(await page.locator("#dialog h2").innerText() === "Runs", "a card's options wait for the change that's going on, and have the new name");
await dialog("Rename").click(); await name("Jumps", "Save");
await has(["Big game 2 / 100% & #1", "Other game", "Jumps"]);
await page.keyboard.press("Control+z");
say(await has(["Big game 2 / 100% & #1", "Other game", "Runs"]), "Undo goes back to the name in between");
await page.keyboard.press("Control+z");
await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
await page.unroute("**/api/v1/boards/*");
// A new project can take the old name. Undoing the rename would then put the two together.
await options("Walks"); await dialog("Rename").click(); await name("Runs", "Save"); await has(["Big game 2 / 100% & #1", "Other game", "Runs"]);
say(await page.locator("#undo").isEnabled(), "a rename can be undone");
await page.locator("#home").getByRole("button", { name: "New project" }).click(); await name("Walks", "Go on"); await create();
await page.getByText("Start with a picture").waitFor();
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Runs", "Walks"]);
say(await page.locator("#undo").isDisabled(), "but not once there's a new project, which can have the old name");
await options("Runs"); await dialog("Rename").click(); await name("Jogs", "Save"); await has(["Big game 2 / 100% & #1", "Other game", "Jogs", "Walks"]);
const third = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await third.goto(base + "/studio/");
await third.locator("#home").getByRole("button", { name: "New project" }).click(); await third.locator("#name").fill("Runs"); await third.locator("#dialog").getByRole("button", { name: "Go on" }).click(); await create("", third);
await third.getByText("Start with a picture").waitFor();
await has(["Big game 2 / 100% & #1", "Other game", "Jogs", "Runs", "Walks"]);
say(await page.locator("#undo").isDisabled(), "also when it was made on another computer");
await third.close();
for (const gone of ["Runs", "Walks"]) { await options(gone); await dialog("Delete").click(); await sure(); await card(gone).waitFor({ state: "detached" }); }
await options("Jogs"); await dialog("Rename").click(); await name("Walks", "Save"); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
// What only changes the page doesn't wait for the engine.
await open("Other game"); await button("Keep").click(); await button("Done").click();
await page.route("**/api/v1/images/unstar", async (r) => { await wait(2500); await r.continue(); });
await button("✓ Kept").click();
const middle = await page.locator("#cv").boundingBox();
await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2); await page.mouse.down(); await page.mouse.move(middle.x + middle.width / 2 + 30, middle.y + middle.height / 2 + 10, { steps: 3 }); await page.mouse.up();
await wait(200);
say(await button("Clear").isEnabled() && await button("✓ Kept").count() === 1, "painting works at once while Kept is still being changed");
await page.keyboard.press("Control+z"); await wait(200);
say(await button("Clear").isDisabled(), "and so does taking it back");
await button("Keep").waitFor();
await page.unroute("**/api/v1/images/unstar");
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);

// Narrow, and deleting.
await page.setViewportSize({ width: 420, height: 900 });
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Home fits a narrow window");
await button("Group projects").click(); await shot("07-narrow");
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "also while picking");
await button("Cancel").click();
await open("Big game 2 / 100% & #1"); await has(["Hero", "First tries", "Scythe", "New guy", "Shield"]);
say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "and a project's page");
await page.setViewportSize({ width: 1500, height: 1050 });
await options("Shield"); await dialog("Delete").click(); await sure();
await has(["Hero", "First tries", "Scythe", "New guy"]);
say(await page.locator("#undo").isHidden(), "after deleting there's nothing to undo that would need it");
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
await options("Big game 2 / 100% & #1");
say(await dialog("Delete").isDisabled() && await page.getByText("First tries can't be deleted").isVisible(), "a project with the first one in it says why it can't be deleted");
await dialog("Close").click();
await open("Big game 2 / 100% & #1"); await has(["Hero", "First tries", "Scythe", "New guy"]);
await options("First tries"); await dialog("Move to another project").click(); await dialog("Walks").click();
await has(["Hero", "Scythe", "New guy"]);
await page.locator("#home-open").click(); await has(["Big game 2 / 100% & #1", "Other game", "Walks"]);
await options("Big game 2 / 100% & #1"); await dialog("Delete").click();
await shot("08-delete");
await sure();
const bin = (await boards()).find((b) => b.board_name === "Golem Studio bin").board_id;
say(await has(["Other game", "Walks"]) && (await api("GET", `v1/images/names?board_id=${bin}&is_intermediate=false`)).image_names.length === 6, "deleting a project deletes its tasks, and its pictures are in the bin");
say(untouched.length === 5 && !errors.length, `no errors in the browser${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
