// Gets the base body and the test moves from where the page is served.
import { load } from "./mesh.js";
import { loadMoves } from "./moves.js";

const get = async (name) => {
  const r = await fetch(new URL(name, import.meta.url)).catch(() => null);
  if (!r?.ok) throw new Error("The 3D body didn't load. Check that Golem Studio is on, then try again.");
  return r;
};
const bytes = async (name) => new Response((await get(name)).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

/** The base body, and with `moves` the moves to test it with. */
export async function body(moves = false) {
  const [meta, buf, clips, data] = await Promise.all([get("body.json").then((r) => r.json()), bytes("body.bin.gz"), ...(moves ? [get("moves.json").then((r) => r.json()), bytes("moves.bin.gz")] : [])]);
  const m = load(meta, buf);
  if (moves) loadMoves(m, clips, data);
  return m;
}
