// Laptop only: check the page's graphs (web/recipes.js) against a real, running InvokeAI.
//   node tests/check-graphs.mjs http://127.0.0.1:9190
// InvokeAI validates a graph when it's queued: every node, input, link and value. The models aren't
// needed for that; the queued items are cancelled straight away. It leaves one small test picture and
// a board behind, so use a throwaway InvokeAI root.
import { RECIPES, MODELS, SHAPES, batchFor, seedsFrom } from "../web/recipes.js";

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
for (const m of Object.values(MODELS)) {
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

const cases = [
  ...Object.keys(SHAPES).map((shape) => ["concept", { prompt: "x", shape, strength: 1, style: picture }]),
  ["concept", { prompt: "x", shape: "wide", strength: 1, style: null }],
  ["concept", { prompt: "x", shape: "wide", strength: 2, style: picture }],
  ["back", { prompt: "picture 1", shape: "same", pictures: [picture] }],
  ["back", { prompt: "picture 1 and picture 2", shape: "tall", pictures: [picture, picture, picture] }],
  ["walk", { prompt: "x", size: "480", start: picture }],
  ["walk", { prompt: "x", size: "720", start: { ...picture, width: 1648, height: 2960 } }],
];
await api("PUT", "v1/queue/default/processor/pause");
for (const [recipe, settings] of cases) {
  const label = `graph: ${recipe} ${JSON.stringify(settings).slice(0, 90)}`;
  try {
    const seeds = seedsFrom(2147483646, RECIPES[recipe].count);
    const r = await api("POST", "v1/queue/default/enqueue_batch", batchFor(recipe, settings, models, board, seeds));
    say(r.enqueued === seeds.length && r.item_ids.length === seeds.length, `${label} → ${r.enqueued} queued`);
    const item = await api("GET", `v1/queue/default/i/${r.item_ids[0]}`);
    const nodes = item.session.graph.nodes;
    say(nodes.draw.seed === seeds[0] && nodes.settings.seed === seeds[0] && nodes.settings.studio.recipe === recipe,
      "  its seed and settings are recorded");
    await api("PUT", "v1/queue/default/cancel_by_batch_ids", { batch_ids: [r.batch.batch_id] });
  } catch (e) {
    say(false, `${label}\n${e.message}`);
  }
}
await api("PUT", "v1/queue/default/processor/resume");
process.exit(failed ? 1 : 0);
