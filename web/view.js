// Drawing pictures, painted areas and close-ups on canvases.
//
// Places in a picture are fractions of its width, on both axes, so a painted area or a named part fits
// the same picture at any size. A view is the rectangle [x, y, w, h] that has to be visible.

const images = new Map();      // address → image, the most recently used last
const KEEP = 44;               // full pictures are big, so only so many stay loaded: 16 tries with their small versions, and some room

/** The picture at an address, loading it the first time; `ready` runs once it can be drawn. */
export function picture(url, ready) {
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.waiting = new Set();
    img.onload = () => { const all = [...img.waiting]; img.waiting.clear(); all.forEach((f) => f()); };
    img.onerror = () => { images.delete(url); };
    img.src = url;
  }
  images.delete(url);
  images.set(url, img);
  for (const old of images.keys()) { if (images.size <= KEEP) break; images.delete(old); }
  if (img.complete && img.naturalWidth) return img;
  if (ready) img.waiting.add(ready);
  return null;
}

/** Draw painted strokes. Each is { r: half its width, p: points, e: true when it rubs out }. */
export function strokes(g, list, paint = "source-over", rub = "destination-out") {
  g.lineCap = g.lineJoin = "round";
  for (const s of list) {
    g.globalCompositeOperation = s.e ? rub : paint;
    g.lineWidth = s.r * 2;
    g.beginPath();
    s.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    if (s.p.length === 1) g.lineTo(s.p[0][0] + 1e-5, s.p[0][1]);
    g.stroke();
  }
  g.globalCompositeOperation = "source-over";
}

/** What strokes really cover in a picture `ratio` times as high as wide: [left, top, right, bottom], or null. */
export function covered(list, ratio) {
  if (!list.some((s) => !s.e)) return null;
  const w = 512, h = Math.max(1, Math.round(w * ratio)), c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = c.getContext("2d", { willReadFrequently: true });
  g.setTransform(w, 0, 0, w, 0, 0);
  strokes(g, list);
  const d = g.getImageData(0, 0, w, h).data;
  let l = w, t = h, r = -1, b = -1;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 128) continue;
    const n = (i - 3) / 4, x = n % w, y = (n - x) / w;
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  return r < 0 ? null : [l / w, t / w, (r + 1) / w, (b + 1) / w];
}

/** The mask for a cut-out: white, black where it's painted. `box` is in pixels of a picture `width` wide. */
export function maskFile(list, box, width) {
  const w = box.x_max - box.x_min, h = box.y_max - box.y_min;
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  // Rubbing out has to uncover the white again, so the strokes go on their own layer first.
  const over = Object.assign(document.createElement("canvas"), { width: w, height: h }), o = over.getContext("2d");
  o.setTransform(width, 0, 0, width, -box.x_min, -box.y_min);
  strokes(o, list);
  g.drawImage(over, 0, 0);
  return new Promise((done, failed) => c.toBlob((b) => (b ? done(new File([b], "mask.png", { type: "image/png" })) : failed(new Error("The painted area couldn't be prepared."))), "image/png"));
}

const dots = () => Math.min(2, window.devicePixelRatio || 1);

/** An area with some room around it. */
export function around([l, t, r, b], room = 0.3) {
  const g = Math.max(0.012, Math.max(r - l, b - t) * room);
  return [l - g, t - g, r - l + 2 * g, b - t + 2 * g];
}

/**
 * Draw one picture so `view` is visible. o.img: the picture (null while it loads). o.low: a small one to
 * show meanwhile. o.ratio: its height for a width of 1. o.marks: strokes to tint.
 */
export function draw(canvas, view, o) {
  const d = dots(), W = Math.max(2, Math.round(canvas.clientWidth * d)), H = Math.max(2, Math.round(canvas.clientHeight * d));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const { ratio } = o, shape = W / H;
  let [x, y, w, h] = view || [0, 0, 1, ratio];
  if (w / h < shape) { const n = h * shape; x -= (n - w) / 2; w = n; } else { const n = w / shape; y -= (n - h) / 2; h = n; }
  x = w > 1 ? 0.5 - w / 2 : Math.max(0, Math.min(1 - w, x));
  y = h > ratio ? ratio / 2 - h / 2 : Math.max(0, Math.min(ratio - h, y));
  const k = W / w, g = canvas.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, -x * k, -y * k);
  const img = o.img || o.low;
  if (img) {
    // Past 100 % show the picture's own pixels instead of blurring them.
    g.imageSmoothingEnabled = k / img.naturalWidth < 1.5;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, 1, ratio);
  }
  if (o.marks?.length) {
    const t = Object.assign(document.createElement("canvas"), { width: W, height: H }), q = t.getContext("2d");
    q.setTransform(k, 0, 0, k, -x * k, -y * k);
    q.strokeStyle = "#4fd3ea";
    strokes(q, o.marks);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 0.42;
    g.drawImage(t, 0, 0);
    g.restore();
  }
  // Where it ended up, in screen pixels, for the pointer and the zoom.
  canvas.at = { x, y, k: k / d, ratio };
}

export const place = (canvas, e) => {
  const r = canvas.getBoundingClientRect(), v = canvas.at;
  return [(e.clientX - r.left) / v.k + v.x, (e.clientY - r.top) / v.k + v.y];
};

/** The view after zooming a canvas by `by` around a point on it (its middle by default). `width`: the picture's own. */
export function zoomed(canvas, by, width, mx = canvas.clientWidth / 2, my = canvas.clientHeight / 2) {
  const v = canvas.at, cw = canvas.clientWidth, ch = canvas.clientHeight;
  const least = Math.min(cw, ch / v.ratio), most = Math.max(least, (4 * width) / dots()), k = Math.min(most, Math.max(least, v.k * by));
  return [v.x + mx / v.k - mx / k, v.y + my / v.k - my / k, cw / k, ch / k];
}

/** How many times to zoom for one pixel of the picture on one of the screen, and where it is now in per cent. */
export const toReal = (canvas, width) => width / dots() / canvas.at.k;
export const percent = (canvas, width) => Math.round((100 * canvas.at.k * dots()) / width);

/** Which of the parts ({ strokes }) is at a place, the smallest first. */
export function partAt(parts, [x, y], ratio) {
  const g = document.createElement("canvas").getContext("2d");
  const hits = parts.filter((part) => {
    const box = part.box ??= covered(part.strokes, ratio);
    if (!box || x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false;
    let on = false;
    for (const s of part.strokes) {
      const path = new Path2D();
      s.p.forEach((q, i) => (i ? path.lineTo(q[0] * 1000, q[1] * 1000) : path.moveTo(q[0] * 1000, q[1] * 1000)));
      if (s.p.length === 1) path.lineTo(s.p[0][0] * 1000 + 0.01, s.p[0][1] * 1000);
      g.lineWidth = s.r * 2000;
      g.lineCap = g.lineJoin = "round";
      if (g.isPointInStroke(path, x * 1000, y * 1000)) on = !s.e;
    }
    return on;
  });
  const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  return hits.sort((a, b) => area(a.box) - area(b.box))[0] || null;
}
