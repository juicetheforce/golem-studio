// The models: what's installed, what's downloading, and the window that adds and removes them.
import { MODELS, SETS, FLUX_LICENCE_PAGE, sourceKey, findInstalled } from "./recipes.js";
import { $, api, el, fill, gb } from "./base.js";

let installed = null;     // InvokeAI's model records; null until first read
let installs = [];        // its install jobs
let signedIn = null;      // Hugging Face: "valid", "invalid" or "unknown"
let problem = "";
let asking = "";          // the set whose removal is being confirmed
let changed = () => {};   // told when models come or go

const box = () => $("models");
const key = (spec) => sourceKey(spec.source);
export const known = () => installed !== null;
export const have = (id) => (installed ? findInstalled(MODELS[id], installed) : undefined);
export const missing = (ids) => ids.filter((id) => !have(id));
export const sizeOf = (ids) => ids.reduce((sum, id) => sum + MODELS[id].gb, 0);
const jobFor = (id) => installs.filter((j) => sourceKey(j.source) === key(MODELS[id])).sort((a, b) => b.id - a.id)[0];
const BUSY = ["waiting", "downloading", "downloads_done", "running"];
export const downloading = (id) => !have(id) && BUSY.includes(jobFor(id)?.status);
export const anyComing = () => Object.keys(MODELS).some(downloading);
export const isOpen = () => box().open;
export const onChange = (f) => { changed = f; };

/** Every model the page needs, without the optional sets. */
const wanted = () => [...new Set(Object.values(SETS).filter((s) => !s.optional).flatMap((s) => s.models))];
const setReady = (id) => !missing(SETS[id].models).length;

/** What removing a set deletes: its installed models that no other complete set uses. */
export function onlyIn(id) {
  const others = new Set(Object.keys(SETS).filter((o) => o !== id && setReady(o)).flatMap((o) => SETS[o].models));
  return SETS[id].models.filter((m) => have(m) && !others.has(m));
}

function whyFailed(job) {
  const last = (job.error_traceback || "").trim().split("\n").pop() || job.error || job.error_reason || "";
  if (/\b40[13]\b|gated|restricted|unauthori[sz]ed|forbidden|access token/i.test(last + job.error + job.error_reason)) {
    return "Hugging Face refused the download. Accept the licence and check your sign-in, then try again.";
  }
  if (/no space/i.test(last)) return "The disk is full.";
  if (/Max retries|resolve|timed out|connection/i.test(last)) {
    return `Couldn't reach ${/host='([^']+)'/.exec(last)?.[1] || "the site it comes from"}. Check that this computer is online, then try again.`;
  }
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
  await refresh();
  changed();
}

async function remove(id) {
  asking = "";
  problem = "";
  try {
    for (const m of onlyIn(id)) await api("DELETE", "v2/models/i/" + encodeURIComponent(have(m).key));
  } catch (e) { problem = e.message; }
  await refresh();
  changed();
}

export async function refresh() {
  const before = installed && installed.map((m) => m.key).sort().join(), waiting = installs.filter((j) => BUSY.includes(j.status)).length;
  const [list, jobsNow] = await Promise.all([api("GET", "v2/models/"), api("GET", "v2/models/install")]);
  installed = list.models;
  installs = jobsNow;
  redraw();
  if (before !== installed.map((m) => m.key).sort().join() || waiting !== installs.filter((j) => BUSY.includes(j.status)).length) changed();
}

/** One set of models per thing the page does: what's there, what's coming, and buttons to add or remove. */
function redraw() {
  if (!box().open) return;
  // Typing a token must survive the redraw that comes with every look at the downloads.
  if (box().contains(document.activeElement) && document.activeElement.type === "password") return;
  const left = missing(wanted()), idle = left.filter((id) => !downloading(id));
  const gated = missing(Object.keys(MODELS)).some((id) => MODELS[id].gated);
  const scroll = box().scrollTop;
  fill(box(), el("div", { class: "stack loose" },
    el("div", { class: "row" }, el("h2", { id: "models-title" }, "Models"),
      el("span", { class: "dim" }, left.length ? `${gb(sizeOf(left))} still to download` : "Everything is downloaded"),
      el("span", { class: "sp" }), el("button", { type: "button", onclick: () => box().close() }, "Close")),
    left.length ? el("p", { class: "dim sm" }, "Downloads run in the background; you can close this. Stopping Golem Studio stops them. Start it again and they carry on, or press Download.") : null,
    gated ? licence() : null,
    left.length ? el("button", { class: "main", type: "button", disabled: !idle.length, onclick: () => download(wanted()) },
      idle.length ? `Download everything missing (about ${gb(sizeOf(idle))})` : "Downloading…") : null,
    problem ? el("p", { class: "note bad", role: "alert" }, problem) : null,
    Object.entries(SETS).map(([id, set]) => section(id, set))));
  box().scrollTop = scroll;
}

function section(id, set) {
  const need = missing(set.models), idle = need.filter((m) => !downloading(m)), gone = onlyIn(id);
  return el("section", { class: "set" },
    el("div", { class: "row" },
      el("div", { class: "sp" }, el("h3", {}, set.title, set.optional ? el("span", { class: "dim" }, " (optional)") : null), el("span", { class: "dim sm" }, set.makes)),
      need.length
        ? el("button", { type: "button", disabled: !idle.length, onclick: () => download(set.models) }, idle.length ? `Download (about ${gb(sizeOf(idle))})` : "Downloading…")
        : el("span", { class: "dim" }, "Ready"),
      gone.length ? el("button", { type: "button", class: "quiet", onclick: () => { asking = id; redraw(); } }, "Remove") : null),
    asking === id ? el("div", { class: "note" },
      el("p", {}, `Remove ${gone.map((m) => MODELS[m].name).join(", ")}? That frees about ${gb(sizeOf(gone))}. Your pictures stay, and you can download it again. A file you added yourself stays on the disk.`),
      el("div", { class: "row" }, el("button", { type: "button", class: "main", onclick: () => remove(id) }, "Remove"),
        el("button", { type: "button", onclick: () => { asking = ""; redraw(); } }, "Keep it"))) : null,
    set.models.map(row));
}

function row(id) {
  const m = MODELS[id], job = jobFor(id);
  let state = `${gb(m.gb)}, not downloaded`, bar = null, why = null;
  if (have(id)) state = gb(m.gb);
  else if (["downloading", "downloads_done", "running"].includes(job?.status)) {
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
      signedIn = await api("POST", "v2/models/hf_login", { token: token.value.trim() });
      problem = signedIn === "valid" ? "" : signedIn === "invalid" ? "Hugging Face didn't accept that token." : "That token couldn't be confirmed. Check that you copied all of it, and that this machine is online.";
    } catch (e) { problem = e.message; }
    token.blur();
    redraw();
  };
  const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text);
  return el("div", { class: "note" },
    el("h3", {}, "Before FLUX.3 can download"),
    el("p", {}, "1. Sign in to Hugging Face and accept the FLUX.3 licence: ", link(FLUX_LICENCE_PAGE, "open the licence page"), "."),
    signedIn === "valid" ? el("p", {}, "2. This machine is signed in to Hugging Face. Use the same account for the licence.")
      : el("p", {}, "2. Make a token with “Read” access on ", link("https://huggingface.co/settings/tokens", "your tokens page"), " and paste it here:"),
    signedIn === "valid" ? null : el("div", { class: "row" }, token, el("button", { type: "button", onclick: signIn }, "Sign in")));
}

export async function open() {
  problem = "";
  asking = "";
  box().showModal();
  redraw();
  try { signedIn = await api("GET", "v2/models/hf_login"); await refresh(); } catch (e) { problem = e.message; }
  redraw();
}
