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

/**
 * A picked piece as a mark: { m: its shape, b: where it goes, [x, y, w, h] }. `img` is the engine's answer, with a
 * guess in each colour (`guess`: 0, 1 or 2), for the part `box` (in pixels) of a picture `width` wide. It gets a little wider all round, so no rim of what
 * was there is left. Null if there's nothing in it.
 */
export function piece(img, box, width, guess) {
  const bw = box.x_max - box.x_min, bh = box.y_max - box.y_min, k = Math.min(1, 1600 / Math.max(bw, bh)), w = Math.max(1, Math.round(bw * k)), h = Math.max(1, Math.round(bh * k));
  const blank = () => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = blank(), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const all = g.getImageData(0, 0, w, h), d = all.data;
  let count = 0;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i + guess];
    if (d[i + 3] > 127) count += 1;
    d[i] = d[i + 1] = d[i + 2] = 0;
  }
  if (count < 40) return null;
  g.putImageData(all, 0, 0);
  const wide = blank(), o = wide.getContext("2d"), room = Math.max(1.5, Math.sqrt(count) * 0.015);
  o.drawImage(c, 0, 0);
  for (let i = 0; i < 16; i++) o.drawImage(c, Math.cos((i * Math.PI) / 8) * room, Math.sin((i * Math.PI) / 8) * room);
  return { m: wide, b: [box.x_min / width, box.y_min / width, bw / width, bh / width], n: count };
}

/** Is the point [x, y] painted by this picked piece? */
export function covers({ m, b }, [x, y]) {
  const at = [Math.floor(((x - b[0]) / b[2]) * m.width), Math.floor(((y - b[1]) / b[3]) * m.height)];
  return at.every((v, i) => v >= 0 && v < (i ? m.height : m.width)) && m.getContext("2d").getImageData(...at, 1, 1).data[3] > 127;
}

/** Draw painted marks. Each is a stroke, { r: half its width, p: points, e: true when it takes paint off }, or a picked piece. */
export function strokes(g, list, paint = "source-over", unpaint = "destination-out") {
  g.lineCap = g.lineJoin = "round";
  for (const s of list) {
    g.globalCompositeOperation = s.e ? unpaint : paint;
    if (s.m) { g.drawImage(s.m, ...s.b); continue; }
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
  // Taking paint off has to uncover the white again, so the strokes go on their own layer first.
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
  if (o.through && o.marks?.length) {
    // The painted part shows another picture of the same size.
    const t = Object.assign(document.createElement("canvas"), { width: W, height: H }), q = t.getContext("2d");
    q.setTransform(k, 0, 0, k, -x * k, -y * k);
    strokes(q, o.marks);
    q.globalCompositeOperation = "source-in";
    q.drawImage(o.through, 0, 0, 1, ratio);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(t, 0, 0);
  } else if (o.marks?.length) {
    const t = Object.assign(document.createElement("canvas"), { width: W, height: H }), q = t.getContext("2d");
    q.setTransform(k, 0, 0, k, -x * k, -y * k);
    strokes(q, o.marks);
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.globalCompositeOperation = "source-in";
    q.fillStyle = "#4fd3ea";
    q.fillRect(0, 0, W, H);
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

