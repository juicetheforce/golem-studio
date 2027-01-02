// What a shaped body is, and how it becomes skin and a skeleton. Everything on the page, from the first try to the last pull, ends
// up in this one description, so it can always be changed again:
// { who, tall: metres, sliders: { name: value }, points: { line: [centimetres] }, lock: { line: [numbers] }, details: { name: amount },
//   grabs: [{ at, by, r, arm }], pose: how it stands (see pose.js) }
// Everything but `tall` is for a body of 1.75 m. Its real height only comes in at the end.
import { shapeOf } from "./mesh.js";
import { muscles } from "./muscles.js";
import { APOSE } from "./pose.js";
import { ARM_PART, PARTS, chart, detail, nipples, noPoints, pull, withoutOwn } from "./points.js";

export const SIZE = 1.75;
export const plain = (who) => ({ who, tall: who === "Man" ? 1.8 : 1.68, sliders: {}, points: noPoints(), lock: {}, details: {}, grabs: [], pose: { ...APOSE } });

/** The skin after pulls anywhere on it. at, by: metres on the body at rest; r: how far it reaches, in centimetres. Both sides follow. */
function grabbed(m, rest, C, grabs, p) {
  for (const { at, by, r, arm } of grabs) {
    const mid = Math.abs(at[0]) < .012, reach = Math.max(r / 100, Math.hypot(...by) * 2.6);
    for (const side of mid ? [1] : [1, -1]) for (let i = 0; i < m.body; i++) {
      const d = Math.hypot(rest[i * 3] - at[0] * side, rest[i * 3 + 1] - at[1], rest[i * 3 + 2] - at[2]);
      if (d >= reach || (!mid && rest[i * 3] * side < -.004)) continue;
      const u = 1 - (d / reach) ** 2, onArm = C.W[i * PARTS + ARM_PART], w = u * u * (arm ? onArm : 1 - onArm);      // an arm hangs close to the hip, and isn't part of it
      p[i * 3] += (mid ? 0 : by[0] * side) * w; p[i * 3 + 1] += by[1] * w; p[i * 3 + 2] += by[2] * w;
    }
  }
  return p;
}

/** Builds bodies one after the other, and keeps what the last one has in common with the next. */
export class Builder {
  constructor(m) { this.m = m; }

  /** quick: while a slider is being dragged. Where each skin point sits on its line hardly changes then, so that waits. */
  build(b, quick = false) {
    const key = JSON.stringify([b.who, b.sliders]);
    if (key !== this.key) {
      this.rest = shapeOf(this.m, b.who, b.sliders, SIZE);
      if (!quick || !this.chart) this.chart = chart(this.m, this.rest);
      this.stale = quick;
      this.key = key;
    } else if (this.stale && !quick) { this.chart = chart(this.m, this.rest); this.stale = false; }
    const S = { ...this.rest, p: pull(this.m, this.rest, b.points, this.chart) };
    if (b.who === "Man") withoutOwn(this.m, this.rest, S.p);
    if (Object.values(b.details).some(Boolean)) S.p = detail(this.m, S, S.p, b.details, muscles(this.m, b.who, b.details));
    if (b.who === "Man") S.p = nipples(this.m, this.rest, S.p, b.details);
    grabbed(this.m, this.rest.p, this.chart, b.grabs, S.p);
    return S;
  }
}
