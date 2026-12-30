// Small helpers for the page: elements, InvokeAI's API, and what is remembered between visits.

export const $ = (id) => document.getElementById(id);

/** Replace what's inside an element, leaving out the parts that don't apply (null, false). */
export function fill(e, ...children) {
  e.replaceChildren(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

/** An element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v);
  }
  return fill(e, ...children);
}

export async function api(method, path, body) {
  const form = body instanceof FormData;
  let r;
  try {
    r = await fetch("/api/" + path, {
      method, cache: "no-store", body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: body !== undefined && !form ? { "Content-Type": "application/json" } : {},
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

export const gb = (n) => (n >= 10 ? Math.round(n) : n.toFixed(n < 1 ? 2 : 1)) + " GB";
export const words = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Send a picture from this computer (or one drawn here). `where`: a board, or "" for a passing one. */
export async function upload(file, board, category = "user") {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("That isn't a PNG, JPEG or WebP picture.");
  const form = new FormData();
  form.append("file", file, file.name || "picture.png");
  return api("POST", `v1/images/upload?image_category=${category}&is_intermediate=${!board}${board ? "&board_id=" + encodeURIComponent(board) : ""}`, form);
}

// What is remembered lives on the machine Golem Studio runs on, not in this browser, so it's the
// same from every computer. InvokeAI keeps it in its own database, under this key.
const KEY = "v1/client_state/default/%s_by_key?key=golem-studio";
let timer = 0, sending = Promise.resolve(), sent = null;

/** What is remembered, or null if it hasn't changed since the last read or write here. */
export async function recall() {
  if (timer) return null;
  await sending;
  const text = await api("GET", KEY.replace("%s", "get"));
  if (timer || text === sent) return null;
  sent = text;
  try { return JSON.parse(text) || {}; } catch { return {}; }
}

export function remember(value, failed) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = 0;
    const text = JSON.stringify(value);
    if (text === sent) return;
    sent = text;
    sending = sending.then(() => api("POST", KEY.replace("%s", "set"), text)).catch((e) => { sent = null; failed(e); });
  }, 400);
}
