// Golem Studio's page. It talks straight to InvokeAI's own API on the same address; there is no
// server code of ours behind it. Results live on one InvokeAI board per button, so they're also in
// the engine's gallery. The controls are remembered in this browser.
import {
  RECIPES, MODELS, SHAPES, MAX_REFS, MAX_SEED, FLUX_LICENCE_PAGE,
  batchFor, seedsFrom, sourceKey, findInstalled,
} from "./recipes.js";

const $ = (id) => document.getElementById(id);
const PAGE = 60;                       // results shown at a time
const FAST = 1200, SLOW = 6000;        // ms between looks while something is happening, and otherwise

// --- small helpers ---------------------------------------------------------------------------------

/** Replace what's inside an element, leaving out the parts that don't apply (null, false). */
function fill(e, ...children) {
  e.replaceChildren(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
}

/** An element. Text always goes in as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v);
  }
  fill(e, ...children);
  return e;
}

async function api(method, path, body) {
  const form = body instanceof FormData;
  let r;
  try {
    r = await fetch("/api/" + path, {
      method, cache: "no-store", body: form ? body : body && JSON.stringify(body),
      headers: body && !form ? { "Content-Type": "application/json" } : {},
    });
  } catch {
    throw Object.assign(new Error("Can't reach Golem Studio. Is it still running?"), { offline: true });
  }
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON: the message below says so */ }
  if (!r.ok) {
    const d = data && data.detail;
    throw Object.assign(new Error(typeof d === "string" ? d : `The engine answered with error ${r.status}.`), { status: r.status });
  }
  return data;
}

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem("studio." + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem("studio." + key, JSON.stringify(value)); } catch { /* private window: not remembered */ } },
};

const gb = (n) => (n >= 10 ? Math.round(n) : n.toFixed(1)) + " GB";
const src = (url) => (url.startsWith("/") || url.startsWith("http") ? url : "/" + url);

// --- state -----------------------------------------------------------------------------------------

const blank = (recipe) => ({
  prompt: RECIPES[recipe].prompt, keepSeed: false, seed: Math.floor(Math.random() * MAX_SEED),
  shape: recipe === "back" ? "same" : "wide", strength: 1, style: null, pictures: [], size: "480", start: null,
});
const settings = Object.fromEntries(Object.keys(RECIPES).map((r) => [r, { ...blank(r), ...store.get(r, {}) }]));
let tab = RECIPES[store.get("tab")] ? store.get("tab") : "concept";
let models = null;        // InvokeAI's model records; null until first read
let installs = [];        // its install jobs
let hfToken = null;       // "valid", "invalid" or "unknown"
let jobs = store.get("jobs", []);   // what was started here and isn't dealt with: {id, recipe, batch}
let items = new Map();    // queue item id → its summary
let previews = new Map(); // queue item id → {message, percentage, image}
let results = {};         // recipe → {list, total}
let problem = "";         // the message above the button
let sending = false;
const boards = {};

const save = (recipe) => store.set(recipe, settings[recipe]);
const saveJobs = () => store.set("jobs", jobs);

// --- models ----------------------------------------------------------------------------------------

const key = (spec) => sourceKey(spec.source);
const have = (id) => models && findInstalled(MODELS[id], models);
const missing = (ids) => ids.filter((id) => !have(id));
const sizeOf = (ids) => ids.reduce((sum, id) => sum + MODELS[id].gb, 0);
const jobFor = (id) => installs.filter((j) => sourceKey(j.source) === key(MODELS[id])).sort((a, b) => b.id - a.id)[0];
const BUSY = ["waiting", "downloading", "downloads_done", "running"];
const downloading = (id) => !have(id) && BUSY.includes(jobFor(id)?.status);

function whyFailed(job) {
  const last = (job.error_traceback || "").trim().split("\n").pop() || job.error || job.error_reason || "";
  if (/\b40[13]\b|gated|restricted|unauthori[sz]ed|forbidden|access token/i.test(last + job.error + job.error_reason)) {
    return "Hugging Face refused the download. Accept the licence and check your sign-in, then try again.";
  }
  if (/no space/i.test(last)) return "The disk is full.";
  return last.replace(/^[\w.]+(Error|Exception):\s*/, "") || "The download failed.";
}

async function download(ids) {
  problem = "";
  for (const id of missing(ids)) {
    const m = MODELS[id], job = jobFor(id);
    if (downloading(id)) continue;
    try {
      if (job?.status === "paused") await api("POST", `v2/models/install/${job.id}/resume`);
      else await api("POST", "v2/models/install?source=" + encodeURIComponent(m.source), { name: m.name });
    } catch (e) {
      problem = `${m.name}: ${e.message}`;
    }
  }
  await refreshModels();
  look();
}

async function refreshModels() {
  const before = new Set((models || []).map((m) => m.key));
  const [list, jobsNow] = await Promise.all([api("GET", "v2/models/"), api("GET", "v2/models/install")]);
  models = list.models;
  installs = jobsNow;
  drawModels();
  if (!before.size || models.some((m) => !before.has(m.key)) || $("need")) drawNeed();
}

/** One set of models per button: what's there, what's coming, and a button for the rest. */
function drawModels() {
  const box = $("models");
  // Typing a token must survive the redraw that comes with every look at the downloads.
  if (!box.open || box.contains(document.activeElement) && document.activeElement.type === "password") return;
  const all = Object.keys(MODELS), left = missing(all);
  const gated = left.some((id) => MODELS[id].gated);
  fill(box, 
    el("div", { class: "row" },
      el("h2", { id: "models-title" }, "Models"),
      el("span", { class: "dim small" }, left.length ? `${gb(sizeOf(left))} still to download` : "Everything is downloaded")),
    left.length ? el("p", { class: "dim small" }, "Downloads run in the background; you can close this. Stopping Golem Studio stops them. Start it again and they carry on, or press Download.") : null,
    gated ? licence() : null,
    left.length ? el("button", { class: "main", type: "button", disabled: left.every(downloading), onclick: () => download(all) },
      left.every(downloading) ? "Downloading…" : `Download everything missing (about ${gb(sizeOf(left.filter((id) => !downloading(id))))})`) : null,
    problem ? el("p", { class: "note bad small", role: "alert" }, problem) : null,
    ...Object.values(RECIPES).map((r) => {
      const need = missing(r.needs), idle = need.filter((id) => !downloading(id));
      return el("section", { class: "set" },
        el("div", { class: "row" }, el("h3", {}, r.title),
          !need.length ? el("span", { class: "dim small" }, "Ready")
            : el("button", { type: "button", disabled: !idle.length, onclick: () => download(r.needs) }, idle.length ? `Download (about ${gb(sizeOf(idle))})` : "Downloading…")),
        r.needs.map(modelRow));
    }),
    el("div", { class: "row" }, el("button", { type: "button", onclick: () => box.close() }, "Close")),
  );
}

function modelRow(id) {
  const m = MODELS[id], job = jobFor(id);
  let state = `${gb(m.gb)}, not downloaded`, bar = null, why = null;
  if (have(id)) state = "Downloaded";
  else if (job?.status === "downloading" || job?.status === "downloads_done" || job?.status === "running") {
    const total = job.total_bytes || m.gb * 1e9;
    state = job.status === "downloading" ? `${gb(job.bytes / 1e9)} of ${gb(total / 1e9)}` : "Checking and adding it…";
    bar = el("progress", { max: total, value: Math.min(job.bytes, total), "aria-label": m.name });
  } else if (job?.status === "waiting") state = "Waiting for its turn";
  else if (job?.status === "paused") state = "Paused. Press Download to carry on.";
  else if (job?.status === "error") { state = "Failed"; why = el("p", { class: "why" }, whyFailed(job)); }
  return el("div", { class: "model" }, el("span", {}, m.name), el("span", { class: "dim" }, state), bar, why);
}

/** FLUX.3 can only be downloaded after accepting its licence, so say how. */
function licence() {
  const token = el("input", { type: "password", placeholder: "hf_…", "aria-label": "Hugging Face access token", autocomplete: "off" });
  const signIn = async () => {
    if (!token.value.trim()) return;
    try {
      hfToken = await api("POST", "v2/models/hf_login", { token: token.value.trim() });
      problem = hfToken === "valid" ? "" : hfToken === "invalid" ? "Hugging Face didn't accept that token." : "That token couldn't be confirmed. Check that you copied all of it, and that this machine is online.";
    } catch (e) { problem = e.message; }
    token.blur();
    drawModels();
  };
  return el("div", { class: "note small" },
    el("h3", {}, "Before Show her back can download"),
    el("p", {}, "1. Sign in to Hugging Face and accept the FLUX.3 licence: ", el("a", { href: FLUX_LICENCE_PAGE, target: "_blank", rel: "noopener" }, "open the licence page"), "."),
    hfToken === "valid" ? el("p", {}, "2. This machine is signed in to Hugging Face. Use the same account for the licence.")
      : el("p", {}, "2. Make a token with “Read” access on ", el("a", { href: "https://huggingface.co/settings/tokens", target: "_blank", rel: "noopener" }, "your tokens page"), " and paste it here:"),
    hfToken === "valid" ? null : el("div", { class: "row" }, token, el("button", { type: "button", onclick: signIn }, "Sign in")));
}

async function openModels() {
  problem = "";
  $("models").showModal();
  drawModels();
  try { hfToken = await api("GET", "v2/models/hf_login"); await refreshModels(); } catch (e) { problem = e.message; }
  drawModels();
}

// --- controls --------------------------------------------------------------------------------------

const change = (values) => { Object.assign(settings[tab], values); save(tab); };

function choices(name, title, options, value, onpick) {
  return el("fieldset", {}, el("legend", {}, title), el("div", { class: "choices" },
    options.map(([v, label]) => el("label", {},
      el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onpick(v) }), el("span", {}, label)))));
}

/** A place for one picture: choose a file or drop one on it. */
function slot(label, picture, put, remove) {
  const from = tab;
  const take = async (file) => {
    if (!file) return;
    let wrong = "";
    try { put(await upload(file)); } catch (e) { wrong = e.message; }
    if (tab === from) { problem = wrong; drawControls(); }
  };
  const pick = el("label", { class: "file" }, picture ? "Change" : "Choose a picture",
    el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", "aria-label": label, onchange: (e) => take(e.target.files[0]) }));
  const box = el("div", { class: "slot" },
    picture ? el("img", { src: thumb(picture.name), alt: label }) : null,
    el("div", {}, el("span", { class: "small" }, picture ? label : `${label}: drop a picture here, or`),
      el("div", { class: "row" }, pick, picture ? el("button", { type: "button", onclick: () => { remove(); drawControls(); } }, "Remove") : null)));
  box.addEventListener("dragover", (e) => { e.preventDefault(); box.classList.add("over"); });
  box.addEventListener("dragleave", () => box.classList.remove("over"));
  box.addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });
  return box;
}

const thumb = (name) => `/api/v1/images/i/${encodeURIComponent(name)}/thumbnail`;

async function upload(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("That isn't a PNG, JPEG or WebP picture.");
  const form = new FormData();
  form.append("file", file);
  const dto = await api("POST", "v1/images/upload?image_category=user&is_intermediate=false", form);
  return { name: dto.image_name, width: dto.width, height: dto.height };
}

function seedControl(s) {
  const number = el("input", {
    type: "number", id: "seed", min: 0, max: MAX_SEED, step: 1, value: s.seed, disabled: !s.keepSeed, "aria-label": "Seed number",
    onchange: (e) => { const n = Math.round(+e.target.value); change({ seed: Number.isFinite(n) ? Math.min(MAX_SEED, Math.max(0, n)) : 0 }); e.target.value = s.seed; },
  });
  return el("div", {}, choices("seed-mode", "Seed", [["new", "New each time"], ["keep", "Keep this one"]], s.keepSeed ? "keep" : "new",
    (v) => { change({ keepSeed: v === "keep" }); number.disabled = v !== "keep"; }),
  el("div", { class: "row" }, number),
  el("p", { class: "dim small" }, "The same seed with the same settings gives the same result again."));
}

/** What still stops the button from working, or "". */
function lacking() {
  const s = settings[tab];
  if (!s.prompt.trim()) return "Write a prompt first.";
  if (tab === "back" && !s.pictures.length) return "Add a picture of the front first.";
  if (tab === "walk" && !s.start) return "Add a starting picture first.";
  return "";
}

function drawControls() {
  const recipe = tab, s = settings[recipe], r = RECIPES[recipe], parts = [];
  // For these controls' own button, also if another one is open by the time an upload finishes.
  const change = (values) => { Object.assign(s, values); save(recipe); };
  if (tab === "concept") {
    parts.push(el("fieldset", {}, el("legend", {}, "Style picture"),
      slot("Style picture", s.style, (p) => change({ style: p }), () => change({ style: null })),
      el("p", { class: "dim small" }, "Its colours, materials and rendering are copied. The prompt decides what's in the picture.")));
    const out = el("output", {}, s.strength.toFixed(2));
    parts.push(el("div", {}, el("label", { class: "head", htmlFor: "strength" }, "Style strength: ", out),
      el("input", { type: "range", id: "strength", min: 0, max: 2, step: 0.05, value: s.strength, oninput: (e) => { change({ strength: +e.target.value }); out.value = s.strength.toFixed(2); } }),
      el("p", { class: "dim small" }, "0 ignores the style picture. 1 is normal.")));
  }
  if (tab === "back") {
    // Where an upload was meant to go may have shifted or gone meanwhile: then it goes at the end.
    const put = (old) => (p) => {
      const i = s.pictures.indexOf(old);
      if (i >= 0) s.pictures[i] = p;
      else if (s.pictures.length < MAX_REFS) s.pictures.push(p);
      save(recipe);
    };
    const drop = (old) => () => { s.pictures = s.pictures.filter((p) => p !== old); save(recipe); };
    parts.push(el("fieldset", {}, el("legend", {}, "Pictures of her"),
      s.pictures.map((p, i) => slot(`Picture ${i + 1}`, p, put(p), drop(p))),
      s.pictures.length < MAX_REFS ? slot(s.pictures.length ? `Picture ${s.pictures.length + 1} (optional)` : "Picture 1, the front", null, put(null)) : null,
      el("p", { class: "dim small" }, "In the prompt, call them picture 1, picture 2 and so on.")));
  }
  if (tab === "walk") {
    parts.push(el("fieldset", {}, el("legend", {}, "Starting picture"),
      slot("Starting picture", s.start, (p) => change({ start: p }), () => change({ start: null })),
      el("p", { class: "dim small" }, "The clip starts on exactly this picture.")));
  }
  parts.push(el("div", {}, el("label", { class: "head", htmlFor: "prompt" }, "Prompt"),
    el("textarea", { id: "prompt", value: s.prompt, oninput: (e) => change({ prompt: e.target.value }) }),
    el("button", { type: "button", class: "small", onclick: () => { change({ prompt: r.prompt }); drawControls(); } }, "Put the example back")));
  if (tab !== "walk") {
    const shapes = Object.entries(SHAPES).map(([k, v]) => [k, v.label]);
    parts.push(choices("shape", "Shape", tab === "back" ? [["same", "Same as picture 1"], ...shapes] : shapes, s.shape, (v) => change({ shape: v })));
  } else {
    parts.push(choices("size", "Size", [["480", "480p, faster"], ["720", "720p, sharper and slower"]], s.size, (v) => change({ size: v })));
  }
  parts.push(seedControl(s));
  parts.push(el("div", { id: "need" }));
  $("controls").replaceChildren(...parts);
  drawNeed();
}

/** The button, and above it whatever stops it: missing models or the last problem. */
function drawNeed() {
  const box = $("need");
  if (!box) return;
  const r = RECIPES[tab], need = models ? missing(r.needs) : [];
  fill(box, el("fieldset", {},
    problem ? el("p", { class: "note bad small", role: "alert" }, problem) : null,
    need.length ? el("div", { class: "note small" },
      el("p", {}, need.some(downloading) ? "Its models are downloading." : `This needs models that aren't here yet: about ${gb(sizeOf(need))}.`),
      el("button", { type: "button", onclick: openModels }, need.some(downloading) ? "See the progress" : "Get the models")) : null,
    el("button", { type: "submit", class: "main", disabled: sending || !models || need.length > 0 }, sending ? "Starting…" : r.action)));
}

/** The button's board, made the first time. Everyone waits for the same lookup, so it's made once. */
function boardFor(recipe) {
  boards[recipe] ??= findBoard(RECIPES[recipe].title).catch((e) => { delete boards[recipe]; throw e; });
  return boards[recipe];
}

async function findBoard(title) {
  const all = await api("GET", "v1/boards/?all=true");
  const found = all.find((b) => b.board_name === title && !b.archived);
  return (found || await api("POST", "v1/boards/?board_name=" + encodeURIComponent(title))).board_id;
}

async function make(event) {
  event.preventDefault();
  if (sending) return;
  const recipe = tab, r = RECIPES[recipe], s = settings[recipe];
  problem = lacking();
  if (problem) { drawNeed(); return; }
  sending = true;
  drawNeed();
  try {
    // A picture deleted in the engine since would only fail much later, in the queue.
    for (const p of [s.style, s.start, ...s.pictures].filter(Boolean)) {
      try { await api("GET", "v1/images/i/" + encodeURIComponent(p.name)); } catch (e) {
        if (e.status === 404) throw new Error("One of the pictures was deleted. Remove it here and add it again.");
        throw e;
      }
    }
    if (!s.keepSeed) s.seed = Math.floor(Math.random() * MAX_SEED);
    save(recipe);
    const installed = Object.fromEntries(r.needs.map((id) => [id, have(id)]));
    const batch = batchFor(recipe, s, installed, await boardFor(recipe), seedsFrom(s.seed, r.count));
    const queued = await api("POST", "v1/queue/default/enqueue_batch", batch);
    jobs.push(...queued.item_ids.sort((a, b) => a - b).map((id) => ({ id, recipe, batch: queued.batch.batch_id })));
    saveJobs();
    if ($("seed")) $("seed").value = settings[tab].seed;
  } catch (e) {
    problem = e.message;
  }
  sending = false;
  drawNeed();
  look();
}

// --- results ---------------------------------------------------------------------------------------

async function loadResults(recipe, more = 0) {
  const kind = RECIPES[recipe].media;
  const limit = Math.max(PAGE, results[recipe]?.list.length || 0) + more;
  // Boards hold only what these buttons made, unless something was moved there in the engine.
  const got = await api("GET", `v1/${kind}/?board_id=${encodeURIComponent(await boardFor(recipe))}&is_intermediate=false&limit=${limit}&offset=0&order_dir=DESC&starred_first=false`);
  results[recipe] = { list: got.items, total: got.total };
  if (recipe === tab) drawResults();
}

const nameOf = (dto) => dto.image_name || dto.video_name;

function waitingTile(job) {
  const item = items.get(job.id), p = previews.get(job.id), state = item?.status;
  if (state === "failed") {
    return el("div", { class: "tile waiting" }, el("div", { class: "words small", role: "alert" },
      el("strong", {}, "This one failed"), el("span", {}, whyItemFailed(item)),
      el("button", { type: "button", onclick: () => { jobs = jobs.filter((j) => j !== job); saveJobs(); drawResults(); } }, "Dismiss")));
  }
  const working = state === "in_progress";
  return el("div", { class: "tile waiting" },
    p?.image?.dataURL ? el("img", { src: p.image.dataURL, alt: "" }) : null,
    el("div", { class: "words small" }, el("span", {}, working ? (p?.message || "Loading the models") : "Waiting for its turn"),
      working ? el("progress", { max: 1, value: p?.percentage ?? undefined, "aria-label": "Progress" }) : null));
}

function whyItemFailed(item) {
  const text = `${item.error_type || ""} ${item.error_message || ""}`;
  if (/out ?of ?memory/i.test(text)) return "The graphics card ran out of memory. Close other programs that use it, or pick a smaller size.";
  return item.error_message || item.error_type || "The engine gave no reason. The log in the Golem Studio app may say more.";
}

function drawResults() {
  const r = RECIPES[tab], mine = jobs.filter((j) => j.recipe === tab), got = results[tab];
  const active = mine.filter((j) => items.get(j.id)?.status !== "failed");
  const shown = got ? got.list : [];
  fill($("results"), 
    el("div", { class: "row" }, el("h2", {}, "Results"),
      active.length ? el("button", { type: "button", onclick: () => cancel(active) }, "Cancel") : null),
    !mine.length && got && !shown.length ? el("p", { class: "dim" }, "Nothing here yet. Results stay here until you delete them in the engine.") : null,
    el("div", { class: "grid" }, mine.map(waitingTile), shown.map((dto) => el("button", { class: "tile", type: "button", onclick: () => view(tab, dto), "aria-label": `Open a result from ${new Date(dto.created_at.replace(" ", "T") + (/Z|[+-]\d\d:\d\d$/.test(dto.created_at) ? "" : "Z")).toLocaleString()}` },
      el("img", { src: src(dto.thumbnail_url), loading: "lazy", alt: "" }), dto.video_name ? el("span", { class: "play" }, "▶ Clip") : null))),
    got && got.total > shown.length ? el("div", {}, el("button", { type: "button", onclick: () => loadResults(tab, PAGE).catch(fail) }, "Show older ones")) : null,
  );
  $("results").setAttribute("aria-label", r.title + ": results");
}

async function cancel(list) {
  try {
    await api("PUT", "v1/queue/default/cancel_by_batch_ids", { batch_ids: [...new Set(list.map((j) => j.batch))] });
  } catch (e) { fail(e); }
  look();
}

function fail(e) { problem = e.message; drawNeed(); }

/** One result, large, with the settings that made it and where it can go next. */
async function view(recipe, dto) {
  const kind = RECIPES[recipe].media, name = nameOf(dto), box = $("viewer");
  let meta = null;
  try { meta = await api("GET", `v1/${kind}/i/${encodeURIComponent(name)}/metadata`); } catch { /* shown without its settings */ }
  const made = meta?.studio, seed = meta?.seed, url = src(dto.video_url || dto.image_url);
  const go = (to, values) => { Object.assign(settings[to], values); save(to); box.close(); choose(to); };
  const picture = { name, width: dto.width, height: dto.height };
  const again = (keep) => {
    const { recipe: from, ...values } = made;
    go(from, { ...values, ...(keep ? { keepSeed: true, seed } : { keepSeed: false }) });
  };
  const close = () => box.close();
  fill(box, 
    el("div", { class: "media" }, dto.video_name ? el("video", { src: url, controls: true, loop: true, autoplay: true, muted: true }) : el("img", { src: url, alt: "The result" })),
    el("div", { class: "side" },
      el("button", { type: "button", onclick: close }, "Close"),
      el("a", { class: "ghost", href: url, download: name }, "Save a copy"),
      dto.image_name ? el("button", { type: "button", onclick: () => go("back", { pictures: [picture] }) }, "Show her back from this") : null,
      dto.image_name ? el("button", { type: "button", onclick: () => go("walk", { start: picture }) }, "Make her walk from this") : null,
      dto.image_name ? el("button", { type: "button", onclick: () => go("concept", { style: picture }) }, "Use as the style picture") : null,
      made && RECIPES[made.recipe] ? el("button", { type: "button", onclick: () => again(true) }, "Use its settings and seed") : null,
      made && RECIPES[made.recipe] ? el("button", { type: "button", onclick: () => again(false) }, "Use its settings, new seed") : null,
      el("p", { class: "dim small" }, `${dto.width} × ${dto.height}${seed === undefined || seed === null ? "" : ` · seed ${seed}`}`),
      made ? el("p", { class: "said small" }, made.prompt) : null));
  box.showModal();
}

// --- keeping up ------------------------------------------------------------------------------------

function drawTabs() {
  $("tabs").replaceChildren(...Object.entries(RECIPES).map(([id, r]) => el("button", {
    type: "button", role: "tab", id: "tab-" + id, "aria-selected": String(id === tab), onclick: () => choose(id),
  }, el("strong", {}, r.title), el("span", { class: "dim small" }, r.makes))));
}

function choose(recipe) {
  tab = recipe;
  store.set("tab", tab);
  problem = "";
  drawTabs(); drawControls(); drawResults();
  loadResults(tab).catch(fail);
}

async function lookAtQueue() {
  // Also finds what was started from another browser, such as the laptop.
  const active = await api("GET", "v1/queue/default/active_ids?origin_prefix=" + encodeURIComponent("studio:"));
  const ids = [...new Set([...jobs.map((j) => j.id), ...active.item_ids])];
  if (!ids.length) { items = new Map(); previews = new Map(); return; }
  const [now, shown] = await Promise.all([
    api("POST", "v1/queue/default/item_summaries_by_ids", { item_ids: ids }), api("GET", "v1/queue/default/previews")]);
  // The summaries leave out why something failed; the full item has it, so read that once.
  await Promise.all(now.filter((i) => i.status === "failed").map(async (i) => {
    const known = items.get(i.item_id);
    const full = known?.status === "failed" ? known : await api("GET", `v1/queue/default/i/${i.item_id}`);
    i.error_type = full.error_type;
    i.error_message = full.error_message;
  }));
  items = new Map(now.map((i) => [i.item_id, i]));
  previews = new Map(shown.map((p) => [p.item_id, p]));
  for (const i of now) {
    const recipe = (i.origin || "").split(":")[1];
    if (RECIPES[recipe] && !jobs.some((j) => j.id === i.item_id)) jobs.push({ id: i.item_id, recipe, batch: i.batch_id });
  }
  const over = (j) => !items.has(j.id) || ["completed", "canceled"].includes(items.get(j.id).status);
  const finished = [...new Set(jobs.filter(over).map((j) => j.recipe))];
  jobs = jobs.filter((j) => !over(j));
  saveJobs();
  for (const r of finished) await loadResults(r);
}

let timer = 0, looking = false, lookAgain = false, drawn = "";
async function look() {
  if (looking) { lookAgain = true; return; }
  looking = true;
  clearTimeout(timer);
  let busy = false;
  try {
    await lookAtQueue();
    const coming = Object.keys(MODELS).some(downloading);
    if (!models || coming || $("models").open) await refreshModels();
    if (!results[tab]) await loadResults(tab);
    const working = jobs.filter((j) => items.get(j.id)?.status !== "failed").length;
    busy = working > 0 || coming;
    $("status").textContent = [working ? `${working} in the queue` : "", coming ? "downloading models" : ""].filter(Boolean).join(" · ") || "Ready";
    // Redraw the results only when something in them changed, so buttons there keep their focus.
    const state = JSON.stringify([tab, jobs, [...items.values()].map((i) => i.status), [...previews.values()].map((p) => [p.item_id, p.revision, p.percentage, p.message])]);
    if (state !== drawn) { drawn = state; drawResults(); }
  } catch (e) {
    $("status").textContent = e.message;
  }
  looking = false;
  if (lookAgain) { lookAgain = false; look(); return; }
  timer = setTimeout(look, busy ? FAST : SLOW);
}

$("controls").addEventListener("submit", make);
$("models-open").addEventListener("click", openModels);
for (const id of ["models", "viewer"]) $(id).addEventListener("click", (e) => { if (e.target === $(id)) $(id).close(); });
$("viewer").addEventListener("close", () => $("viewer").replaceChildren());   // stops a clip that is playing
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
// A picture dropped beside its box would make the browser leave the page.
for (const type of ["dragover", "drop"]) window.addEventListener(type, (e) => e.preventDefault());

drawTabs();
drawControls();
drawResults();
look();
