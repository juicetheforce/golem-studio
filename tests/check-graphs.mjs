// Development only: check the page's graphs (web/recipes.js) against a real, running InvokeAI.
//   node tests/check-graphs.mjs http://127.0.0.1:9190
// InvokeAI validates a graph when it's queued: every node, input, link and value. The models aren't
// needed for that; the queued items are cancelled straight away. It leaves one small test picture and
// a board behind, so use a throwaway InvokeAI root.
import { pickFor, RECIPES, MODELS, SETS, SHAPES, STYLES, ANGLES, batchFor, seedsFrom, cutFor, bigSize, VIEW_STEPS, PROP_STEPS, PROP_ALWAYS, STANDS, viewRequest, viewWords } from "../web/recipes.js";
import { direction, THIS_ONE } from "../web/variety.js";

const base = process.argv[2];
if (!base) { console.error("usage: node tests/check-graphs.mjs <InvokeAI address>"); process.exit(64); }
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "ok" : "NOT OK"}  ${what}`); if (!ok) failed += 1; };

async function api(method, path, body) {
  const form = body instanceof FormData;
  const r = await fetch(base + "/api/" + path, {
    method, body: form ? body : body && JSON.stringify(body), headers: body && !form ? { "Content-Type": "application/json" } : {},
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : null;
}

// The page's model list against InvokeAI's own starter models: same names, sources, bases and types.
// Except a gated model: InvokeAI sends the Hugging Face sign-in only for repo::file, never for a web link.
const repoFile = (url) => url.replace(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\//, "$1::");
const starters = (await api("GET", "v2/models/starter_models")).starter_models;
const known = [...starters, ...starters.flatMap((m) => m.dependencies || [])];
const listed = new Set(Object.values(SETS).flatMap((set) => set.models));
say(Object.keys(MODELS).every((k) => listed.has(k)) && [...listed].every((k) => MODELS[k]), "every model is in a set");
for (const m of Object.values(MODELS).filter((x) => !x.ours)) {
  const found = known.find((x) => x.name === m.name);
  const s = found && m.gated ? { ...found, source: repoFile(found.source) } : found;
  say(s && s.source === m.source && s.base === m.base && s.type === m.type,
    `model: ${m.name}${s ? "" : " (not in InvokeAI's list)"}${s && s.source !== m.source ? ` source is ${s.source}` : ""}${s && (s.base !== m.base || s.type !== m.type) ? ` is ${s.base}/${s.type}` : ""}`);
}

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const form = new FormData();
form.append("file", new Blob([png], { type: "image/png" }), "test.png");
const up = await api("POST", "v1/images/upload?image_category=user&is_intermediate=false", form);
const picture = { name: up.image_name, width: 2960, height: 1648 };
const board = (await api("POST", "v1/boards/?board_name=check-graphs")).board_id;
const models = Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { ...m, key: k, hash: "blake3:0" }]));

const small = { ...picture, width: 896, height: 1152 };
const box = cutFor([1200, 600, 1500, 900], 2960, 1648), size = { w: 2960, h: 1648 };
const change = { picture, mask: up.image_name, box, size, prompt: "x", amount: 1, helper: true, face: false, best: false, bigger: false };
const fresh = { words: STYLES.anime.words, prompt: "x", shape: "portrait", engine: "moss", helper: true, strength: 1 };
const cases = [
  ["change", change],
  ["change", { ...change, helper: false, amount: 0.4 }],
  ["change", { ...change, kind: "part", vary: 2 }],
  ["change", { ...change, kind: "part", vary: 2, blank: true }],
  ["change", { ...change, blank: true, helper: false, like: { ...picture, box: { x_min: 800, y_min: 60, x_max: 1100, y_max: 330 } } }],
  ["change", { ...change, kind: "part", vary: 2, helper: false }],
  ["change", { ...change, kind: "part", vary: 2, caption: "written by hand" }],
  ["change", { ...change, face: true, kind: "face", vary: 3 }],
  ...["moss", "flux", "krea"].map((engine) => ["new", { ...fresh, engine, kind: "new", vary: 4 }]),
  ["change", { ...change, caption: "written by hand", like: { ...picture, box: { x_min: 800, y_min: 60, x_max: 1100, y_max: 330 } } }],
  ["change", { ...change, face: true, like: { ...picture, box: { x_min: 800, y_min: 60, x_max: 1100, y_max: 330 } } }],
  ["change", { ...change, helper: false, clear: picture.name, like: { ...picture, box: { x_min: 0, y_min: 0, x_max: 800, y_max: 600 } }, also: { ...picture, box: { x_min: 0, y_min: 0, x_max: 800, y_max: 600 } } }],
  ["change", { ...change, face: true, best: true }],
  ["change", { ...change, picture: small, size: bigSize(896, 1152), box: cutFor([100, 100, 2900, 3700], 2987, 3840), bigger: true }],
  ...Object.keys(SHAPES).map((shape) => ["new", { ...fresh, shape }]),
  ["new", { ...fresh, engine: "flux" }],
  ["new", { ...fresh, engine: "flux", caption: "written by hand" }],
  ["new", { ...fresh, engine: "krea" }],
  ["new", { ...fresh, picture, take: "design" }],
  ["new", { ...fresh, picture, take: "close", prompt: "", kind: "close", vary: 3 }],
  ["new", { ...fresh, picture, take: "style", strength: 1.4 }],
  ...Object.values(ANGLES).map((a) => ["angle", { prompt: a.request, shape: "same", pictures: [picture], helper: false }]),
  ["angle", { prompt: "picture 1 and picture 2", shape: "tall", pictures: [picture, picture, picture], helper: true }],
  ...VIEW_STEPS.map((v) => ["views", { step: v.id, w: v.w, h: v.h, prompt: viewRequest(v.words, "x"), pictures: v.from.map((f) => ({ ...picture, ...(f === "character" ? { box: { x_min: 690, y_min: 0, x_max: 1500, y_max: 1648 } } : {}) })) }]),
  ...PROP_STEPS.map((v) => ["views", { step: v.id, w: v.w, h: v.h, prompt: viewRequest(v.words, "x", PROP_ALWAYS), pictures: v.from.map(() => picture) }]),
  ...Object.values(STANDS).map((v) => ["views", { step: "side", w: v.w, h: v.h, prompt: viewRequest(v.words, "", PROP_ALWAYS), pictures: [picture] }]),
  ...VIEW_STEPS.filter((v) => v.own).map((v) => ["views", { step: v.id, w: v.w, h: v.h, prompt: viewRequest(viewWords(v, v.id === "sides" ? 2 : 1), "x"), pictures: [...v.from, ...(v.id === "sides" ? "ab" : "a")].map(() => ({ ...picture, box: { x_min: 690, y_min: 0, x_max: 1500, y_max: 1648 } })) }]),
  ["big", { picture: small }],
  ["move", { prompt: "x", size: "480", picture }],
  ["move", { prompt: "x", size: "720", picture: { ...picture, width: 1648, height: 2960 } }],
];
await api("PUT", "v1/queue/default/processor/pause");
for (const [recipe, settings] of cases) {
  const label = `graph: ${recipe} ${JSON.stringify(settings).slice(0, 90)}`;
  try {
    const seeds = seedsFrom(2147483646, RECIPES[recipe].count);
    const r = await api("POST", "v1/queue/default/enqueue_batch", batchFor(recipe, settings, Object.fromEntries(RECIPES[recipe].needs(settings).map((k) => [k, models[k]])), board, seeds));
    say(r.enqueued === seeds.length && r.item_ids.length === seeds.length, `${label} → ${r.enqueued} queued`);
    const item = await api("GET", `v1/queue/default/i/${r.item_ids[0]}`);
    const nodes = item.session.graph.nodes;
    say((!nodes.draw || nodes.draw.seed === seeds[0]) && nodes.settings.seed === seeds[0] && nodes.settings.studio.recipe === recipe,
      "  its seed and settings are recorded");
    const kept = nodes.settings.positive_prompt || "", told = (nodes.write || nodes.words)?.prompt || "";
    if (settings.vary) {
      const second = (await api("GET", `v1/queue/default/i/${r.item_ids[1]}`)).session.graph.nodes.settings.positive_prompt;
      const mine = direction(settings.kind, settings.vary, seeds[0]);
      say(settings.caption ? !kept.includes(THIS_ONE) : kept.endsWith(mine) && told.endsWith(mine) && kept !== second,
        settings.caption ? "  words written by hand are left alone" : `  it has its own direction:${mine}`);
    } else say(!kept.includes(THIS_ONE) && !told.includes(THIS_ONE), "  nothing is added to its request");
    await api("PUT", "v1/queue/default/cancel_by_batch_ids", { batch_ids: [r.batch.batch_id] });
  } catch (e) {
    say(false, `${label}\n${e.message}`);
  }
}
for (const where of [{ box: { x_min: 20, y_min: 30, x_max: 200, y_max: 300 } }, { points: [{ x: 100, y: 120, keep: true }, { x: 30, y: 40, keep: false }] }]) {
  const r = await api("POST", "v1/queue/default/enqueue_batch", pickFor(picture.name, { x_min: 0, y_min: 0, x_max: 400, y_max: 400 }, where));
  say(r.enqueued === 1, `graph: pick a piece ${JSON.stringify(where)}`);
  await api("PUT", "v1/queue/default/cancel_by_batch_ids", { batch_ids: [r.batch.batch_id] });
}
await api("PUT", "v1/queue/default/processor/resume");
process.exit(failed ? 1 : 0);
