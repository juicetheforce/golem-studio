// Pictures and projects as InvokeAI keeps them. No page code here.
//
// A task is one of InvokeAI's boards, and a project is the tasks that name it: "Golem Studio: <project> ▸ <task>", or only
// "Golem Studio: <name>" for a task that is called the same as its project, which is how a project starts. The very first
// board is "Golem Studio" (the only one there was up to 0.8.6) and stays that; its names are in S. So the pictures, the
// names and what belongs together are safe with the engine, whatever happens to what the page remembers (S), and an older
// Golem Studio, which knows no tasks, still shows every one of them. Deleted pictures of all of them wait on one board, the bin.
import { api } from "./base.js";

export const FIRST = "Golem Studio", BIN = "Golem Studio bin", OLD_BOARDS = ["New concept", "Show her back", "Make her walk"];
const PREFIX = "Golem Studio: ", IN = " ▸ ", START = "My first project";

export const isImage = (p) => p && !p.video;

/** InvokeAI's record of a picture or clip, as the page uses it. */
export function known(dto) {
  const name = dto.image_name || dto.video_name, video = !!dto.video_name, kind = video ? "videos" : "images";
  return {
    name, video, width: dto.width, height: dto.height, at: dto.created_at, used: dto.starred, mine: dto.image_category === "user",
    url: `/api/v1/${kind}/i/${encodeURIComponent(name)}/full`, thumb: `/api/v1/${kind}/i/${encodeURIComponent(name)}/thumbnail`,
  };
}

let boards = null;
/** Every board. Read once, however many ask at the same time; `again` reads them anew. */
export function allBoards(again = false) {
  if (again) boards = null;
  boards ??= api("GET", "v1/boards/?all=true").catch((e) => { boards = null; throw e; });
  return boards;
}
const making = {};
/** The id of a board, made if it isn't there. */
export function board(name) {
  making[name] ??= (async () => {
    const found = (await allBoards()).find((b) => b.board_name === name && !b.archived);
    return (found || await api("POST", "v1/boards/?board_name=" + encodeURIComponent(name))).board_id;
  })().catch((e) => { delete making[name]; throw e; });
  return making[name];
}

/** The kept ones first, then the rest, each newest first. */
export const inOrder = (list) => list.sort((x, y) => (!!y.used - !!x.used) || (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));

const some = (id, count, keptFirst) => {
  const q = `board_id=${encodeURIComponent(id)}&is_intermediate=false&limit=${count}&offset=0&order_dir=DESC&starred_first=${keptFirst}`;
  return Promise.all([api("GET", "v1/images/?" + q), api("GET", "v1/videos/?" + q)]);
};

export async function onBoard(id, count) {
  const [a, b] = await some(id, count, true);
  let items = [...a.items, ...b.items];
  // With more than fits, a page full of kept ones would leave out what was just made, so read the newest as well.
  if (a.total > a.items.length || b.total > b.items.length) items = [...items, ...(await some(id, count, false)).flatMap((r) => r.items)];
  const list = inOrder([...new Map(items.map(known).map((p) => [p.name, p])).values()]);
  return { list, total: a.total + b.total };
}

export async function moveTo(id, list) {
  const images = list.filter(isImage).map((p) => p.name), videos = list.filter((p) => p.video).map((p) => p.name);
  if (images.length) await api("POST", "v1/board_images/batch", { board_id: id, image_names: images });
  for (const v of videos) await api("POST", "v1/videos/board", { board_id: id, video_name: v });
}

/** One picture by its name, with the board it's on, or null if it's gone. */
export async function find(name) {
  try {
    const dto = await api("GET", "v1/images/i/" + encodeURIComponent(name));
    return { ...known(dto), board: dto.board_id };
  } catch (e) { if (e.status === 404) return null; throw e; }
}

// --- projects and tasks -----------------------------------------------------------------------------

/** A name as typed, without the sign that stands between a project and a task. */
export const clean = (name) => name.replaceAll(IN.trim(), " ").replace(/\s+/g, " ").trim();
const boardName = (project, name) => PREFIX + (project === name ? name : project + IN + name);
function namesIn(title) {
  const at = title.indexOf(IN);
  return at < 1 ? { project: title, name: title } : { project: title.slice(0, at), name: title.slice(at + IN.length) };
}

/** Every task, the one opened last first. `saved` is what the page remembers of each: { name and project (the first one's), cover, opened }. */
export async function tasks(saved) {
  const first = await board(FIRST), others = (await allBoards(true)).filter((b) => b.board_name.startsWith(PREFIX) && !b.archived);
  const name = saved[first]?.name || START;
  return [{ id: first, first: true, name, project: saved[first]?.project || name }, ...others.map((b) => ({ id: b.board_id, first: false, ...namesIn(b.board_name.slice(PREFIX.length)) }))]
    .map((t) => ({ ...t, kind: saved[t.id]?.kind || "character", cover: saved[t.id]?.cover || null, opened: saved[t.id]?.opened || 0 }))
    .sort((a, b) => b.opened - a.opened);
}

/** The projects these tasks make up, in the same order: [{ name, tasks }]. */
export function grouped(list) {
  const all = new Map();
  for (const t of list) { if (!all.has(t.project)) all.set(t.project, { name: t.project, tasks: [] }); all.get(t.project).tasks.push(t); }
  return [...all.values()];
}

export const createTask = async (project, name) => (await api("POST", "v1/boards/?board_name=" + encodeURIComponent(boardName(project, name)))).board_id;

/** Give a task another name or project. The first one's board keeps its name, so an older Golem Studio still finds it. */
export async function place(task, { project, name }, saved) {
  if (task.first) saved[task.id] = { ...saved[task.id], name, project };
  else await api("PATCH", "v1/boards/" + encodeURIComponent(task.id), { board_name: boardName(project, name) });
}

/** Take a task away. Its pictures go to the bin first: deleting a board never deletes what's in it. */
export async function deleteTask(id) {
  const bin = await board(BIN);
  for (;;) {
    const { list } = await onBoard(id, 500);
    if (!list.length) break;
    await moveTo(bin, list);
  }
  await api("DELETE", `v1/boards/${encodeURIComponent(id)}?include_images=false`);
}

/** The names of all its pictures. */
export const namesOn = async (id) => (await api("GET", `v1/images/names?board_id=${encodeURIComponent(id)}&is_intermediate=false`)).image_names;

/** What Home shows of a project: how much is in it, a picture for its card (the newest kept one, if there is one) and its newest picture. */
export async function peek(id) {
  const [[images, videos], [latest]] = await Promise.all([some(id, 1, true), some(id, 1, false)]);
  const first = (r) => (r.items[0] ? known(r.items[0]) : null);
  return { pictures: images.total, clips: videos.total, face: first(images), newest: first(latest) };
}
