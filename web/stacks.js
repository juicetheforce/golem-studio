// How the pictures are grouped below the stage. No page code here.
//
// `pics` is the list as the page has it: kept ones first, each part newest first. `from(name)` gives what was
// saved with a picture when it was made: { batch, source, recipe, ask }, or undefined for one from elsewhere.
//
// A tile is { pics, batch }: one picture, or a stack of the pictures made with one press of a button.

/** Tiles for `list`, one for each set, where its first picture is. */
function bySet(list, from) {
  const sets = new Map(), tiles = [];
  for (const p of list) {
    const batch = from(p.name)?.batch;
    if (batch && sets.has(batch)) { sets.get(batch).pics.push(p); continue; }
    const tile = { pics: [p], batch: batch || null };
    if (batch) sets.set(batch, tile);
    tiles.push(tile);
  }
  return tiles;
}

/**
 * The top row: every kept or added picture by itself, then the rest in stacks. What was made from a picture that has
 * a place of its own up here is left to that picture's family, so changes don't fill the row.
 */
export function topRow(pics, from) {
  const own = (p) => p.used || p.mine, places = new Set(pics.filter(own).map((p) => p.name));
  return {
    own: pics.filter(own).map((p) => ({ pics: [p], batch: null })),
    sets: bySet(pics.filter((p) => !own(p) && !places.has(from(p.name)?.source)), from),
  };
}

/** How many were made from each picture. */
export function madeFrom(pics, from) {
  const count = new Map();
  for (const p of pics) {
    const source = from(p.name)?.source;
    if (source) count.set(source, (count.get(source) || 0) + 1);
  }
  return count;
}

/** The family of one picture: what it was made from, and a stack for each time something was made from it. Null if there's neither. */
export function family(name, pics, from) {
  const self = pics.find((p) => p.name === name), parent = pics.find((p) => p.name === from(name)?.source);
  const made = bySet(pics.filter((p) => from(p.name)?.source === name).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)), from);
  return self && (parent || made.length) ? { parent, self, made } : null;
}

/** A few words that tell one set from another: the start of its request. */
export function shortName(ask) {
  const words = String(ask || "").trim().replace(/^(a|an|the|give her|give him|give it)\s+/i, "").split(/[.,;:\n]/)[0].trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}
