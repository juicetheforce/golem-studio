#!/usr/bin/env python3
"""Development only: write web/body/body.bin.gz and web/body/body.json, the base body the Body step shapes.

The mesh, its shapes, its skeleton and its skin weights are MakeHuman's (CC0), as they come with MPFB:
    curl -LO https://github.com/makehumancommunity/mpfb2/archive/refs/heads/master.tar.gz    (then unpack it)
    uv run --no-project --with numpy --with scipy scripts/body-data.py <unpacked mpfb2 folder>

Every slider is an offset per point, and so is its effect on the joints, so the skeleton always follows the shape.
Only adult shapes are used. The chest and the crotch are smooth, like a shop-window doll's.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sl

DATA = Path(sys.argv[1]) / "src/mpfb/data"
OUT = Path(__file__).resolve().parent.parent / "web/body"
STEP = 0.001      # decimetres: offsets are whole numbers of a tenth of a millimetre

verts, groups, group = [], {}, None
for line in gzip.open(DATA / "3dobjs/base.obj.gz", "rt") if (DATA / "3dobjs/base.obj.gz").exists() else open(DATA / "3dobjs/base.obj"):
    if line.startswith("v "):
        verts.append([float(x) for x in line.split()[1:4]])
    elif line.startswith("g "):
        group = line.split()[1]
    elif line.startswith("f "):
        groups.setdefault(group, []).append([int(x.split("/")[0]) - 1 for x in line.split()[1:]])
V = np.array(verts)
N = len(V)
faces = np.array(groups["body"])
used = np.unique(faces)
eyes = np.array(groups["helper-l-eye"] + groups["helper-r-eye"])
kept = np.concatenate([used, np.unique(eyes)])      # the skin first, then the eyes
near = [set() for _ in range(N)]
for q in faces:
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]
        near[a].add(b)
        near[b].add(a)


def target(name, weight=1.0):
    d = np.zeros((N, 3))
    with gzip.open(DATA / "targets" / (name + ".target.gz"), "rt") as f:
        for line in f:
            if line[0] != "#" and line.strip():
                a = line.split()
                d[int(a[0])] = [float(x) for x in a[1:4]]
    return d * weight


def both(folder, name):
    """A shape that exists once per side of the body."""
    return target(f"{folder}/l-{name}") + target(f"{folder}/r-{name}")


def pair(folder, name, get=target, ends=("incr", "decr")):
    return tuple(get(f"{folder}/{name}-{e}") if get is target else get(folder, f"{name}-{e}") for e in ends)


def total(*pairs):
    """Several (more, less) pairs as one slider."""
    return tuple(sum(p[i] for p in pairs) for i in (0, 1))


def joint(points, cube):
    return points[np.unique(np.array(groups[cube]))].mean(0)


def grow(some, times):
    for _ in range(times):
        some = some | {b for a in some for b in near[a]}
    return some


def plate(patch):
    """Gives a function that replaces a patch of skin by the smoothest sheet that joins what surrounds it."""
    patch = sorted(patch)
    ring = sorted(grow(set(patch), 2))
    at = {v: i for i, v in enumerate(ring)}
    rows, cols, vals, n = [], [], [], 0
    for v in sorted(grow(set(patch), 1)):
        if any(b not in at for b in near[v]):
            continue
        rows += [n] * (len(near[v]) + 1)
        cols += [at[v]] + [at[b] for b in near[v]]
        vals += [1] + [-1 / len(near[v])] * len(near[v])
        n += 1
    lap = sp.csr_matrix((vals, (rows, cols)), (n, len(ring)))
    inside = [at[v] for v in patch]
    outside = [i for i in range(len(ring)) if ring[i] not in set(patch)]
    a, c = lap[:, inside], lap[:, outside]
    solve = sl.factorized((a.T @ a).tocsc())
    ring = np.array(ring)

    def smooth(points):
        points = points.copy()
        b = -a.T @ (c @ points[ring[outside]])
        points[patch] = np.stack([solve(b[:, i]) for i in range(3)], 1)
        return points
    return smooth


# --- the skeleton: MPFB's "game engine" rig, whose bones are named as in most ready-made motions ---
def rig_file(name):
    return json.loads((DATA / "rigs/standard" / name).read_text())


rig = rig_file("rig.game_engine.json")
rig = rig.get("bones", rig)
weights = rig_file("weights.game_engine.json")
weights = weights.get("weights", weights)
order = []


def walk(parent):
    for bone, about in rig.items():
        if (about.get("parent") or None) == parent:
            order.append(bone)
            walk(bone)


walk(None)
number = {b: i for i, b in enumerate(order)}
W = np.zeros((N, len(order)))
for bone, some in weights.items():
    if bone in number:
        for v, w in some:
            W[int(v), number[bone]] = w
W[np.unique(eyes)] = 0
W[np.unique(eyes), number["head"]] = 1
top = np.argsort(-W[kept], 1)[:, :4]
share = np.take_along_axis(W[kept], top, 1)
share /= np.maximum(share.sum(1, keepdims=True), 1e-9)


def joints(points):
    head = [joint(points, rig[b]["head"]["cube_name"]) if rig[b]["head"].get("cube_name") in groups else np.zeros(3) for b in order]
    tail = [joint(points, rig[b]["tail"]["cube_name"]) if rig[b]["tail"].get("cube_name") in groups else head[i] for i, b in enumerate(order)]
    return np.array(head + tail)


def region(bones, cubes):
    """How much each point belongs to these bones; the joints that move along are named with their share."""
    w = W[:, [number[b] for b in bones]].sum(1)
    for cube, k in cubes.items():
        if cube in groups:
            w[np.unique(np.array(groups[cube]))] = k
    return w


def body(sex):
    woman = sex == "female"
    macro = "macrodetails/"
    build = lambda muscle, weight, age="young": target(f"{macro}universal-{sex}-{age}-{muscle}muscle-{weight}weight")
    plain = V + target(f"{macro}caucasian-{sex}-young") + build("average", "average") \
        + 0.6 * target(f"{macro}proportions/{sex}-young-averagemuscle-averageweight-idealproportions")

    tip = sum(np.linalg.norm(target(n), axis=1) for n in ("breast/nipple-size-incr", "breast/nipple-point-incr"))
    hip, pelvis = joint(plain, "joint-l-upper-leg"), joint(plain, "joint-pelvis")
    crotch = {v for v in used if abs(plain[v][0]) < abs(hip[0]) * .55 and hip[1] - 1.6 < plain[v][1] < pelvis[1] - .05}
    chest, low = plate(grow(set(np.where(tip > 1e-4)[0]) & set(used), 1)), plate(crotch)
    smooth = lambda p: low(chest(p))
    base = smooth(plain)
    change = lambda d: smooth(plain + d) - base

    average = build("average", "average")
    mw = {(m, w): build(m, w) - average for m in ("max", "average", "min") for w in ("max", "average", "min")}
    s = {"muscle": (mw["max", "average"], mw["min", "average"]), "weight": (mw["average", "max"], mw["average", "min"])}
    # Muscle and weight were sculpted together, and so were the size and firmness of a bust: what the two don't add up to.
    cross = {"muscle*weight": [mw[a, b] - mw[a, "average"] - mw["average", b] for a in ("max", "min") for b in ("max", "min")]}
    s["age"] = (target(f"{macro}caucasian-{sex}-old") - target(f"{macro}caucasian-{sex}-young") + build("average", "average", "old") - average, None)

    s["shoulders"] = pair("torso", "measure-shoulder-dist")
    s["vshape"], s["lats"] = pair("torso", "torso-vshape"), pair("torso", "torso-muscle-dorsi")
    s["twidth"], s["tdepth"], s["ttall"] = (pair("torso", "torso-scale-" + k) for k in ("horiz", "depth", "vert"))
    s["ribs"], s["upchest"] = pair("torso", "measure-underbust-circ"), pair("torso", "measure-frontchest-dist")
    s["waist"] = pair("torso", "measure-waist-circ")
    s["waistup"] = (target("hip/hip-waist-up"), target("hip/hip-waist-down"))
    s["tone"], s["belly"] = pair("stomach", "stomach-tone"), pair("stomach", "stomach-pregnant")
    s["hips"], s["hipw"], s["hipd"] = pair("torso", "measure-hips-circ"), pair("hip", "hip-scale-horiz"), pair("hip", "hip-scale-depth")
    s["butt"] = pair("buttocks", "buttocks-volume")
    if woman:
        cup = lambda c, f: target(f"breast/female-young-averagemuscle-averageweight-{c}cup-{f}firmness")
        s["bsize"], s["bfirm"] = (cup("max", "average"), cup("min", "average")), (cup("average", "max"), cup("average", "min"))
        cross["bsize*bfirm"] = [cup(a, b) - cup(a, "average") - cup("average", b) for a in ("max", "min") for b in ("max", "min")]
        s["blift"] = (target("breast/breast-trans-up"), target("breast/breast-trans-down"))
        s["bgap"] = pair("breast", "breast-dist")
        s["bfull"] = (target("breast/breast-volume-vert-up"), target("breast/breast-volume-vert-down"))
    else:
        s["pecs"] = pair("torso", "torso-muscle-pectoral")

    length = lambda limb, parts: total(*(pair(limb, p) for p in parts))
    s["arms"] = length("arms", ["measure-upperarm-length", "measure-lowerarm-length"])
    s["legs"] = length("legs", ["upperlegs-height", "lowerlegs-height"])
    s["shins"] = pair("legs", "lowerlegs-height")
    thick = lambda limb, part: total(*(pair(limb, f"{part}-scale-{k}", both) for k in ("horiz", "depth")))
    s["upperarm"], s["forearm"] = thick("arms", "upperarm"), thick("arms", "lowerarm")
    s["thigh"], s["calf"] = thick("legs", "upperleg"), thick("legs", "lowerleg")
    s["armmuscle"] = total(pair("arms", "upperarm-muscle", both), pair("arms", "upperarm-shoulder-muscle", both), pair("arms", "lowerarm-muscle", both))
    s["legmuscle"] = total(pair("legs", "upperleg-muscle", both), pair("legs", "lowerleg-muscle", both))
    s["neck"], s["neckw"] = pair("neck", "measure-neck-height"), pair("neck", "measure-neck-circ")

    scaled = lambda w, pivot: w[:, None] * (plain - pivot)
    head = region(["head"], {"joint-head-2": 1, "joint-l-eye": 1, "joint-r-eye": 1, "joint-mouth": 1, "joint-jaw": 1, "joint-head": 0})
    h = scaled(head, joint(plain, "joint-head") + np.array([0, -.1, 0]))
    s["head"] = (h, -.5 * h)
    s["headw"], s["headd"] = pair("head", "head-scale-horiz"), pair("head", "head-scale-depth")
    s["chin"] = (target("chin/chin-triangle") + target("chin/chin-width-decr") * .6 + target("head/head-invertedtriangular") * .6,
                 target("chin/chin-width-incr") + target("head/head-square") * .6)
    fingers = [f"{f}_0{i}" for f in ("thumb", "index", "middle", "ring", "pinky") for i in (1, 2, 3)]
    hand, foot = np.zeros((N, 3)), np.zeros((N, 3))
    for side in "lr":
        w = region([f"hand_{side}"] + [f"{f}_{side}" for f in fingers], {f"joint-{side}-finger-{a}-{b}": 1 for a in range(1, 6) for b in range(1, 5)})
        hand += scaled(w, joint(plain, f"joint-{side}-hand"))
        w = region([f"foot_{side}", f"ball_{side}"], {f"joint-{side}-foot-1": 1, f"joint-{side}-foot-2": 1})
        foot += scaled(w, joint(plain, f"joint-{side}-ankle"))
    s["hands"], s["feet"] = (hand, -.5 * hand), (foot, -.5 * foot)
    return base, {k: [None if d is None else change(d) for d in ends] for k, ends in s.items()}, {k: [change(d) for d in four] for k, four in cross.items()}


blob, size = [], 0


def put(a):
    global size
    b = a.tobytes()
    b += b"\0" * (-len(b) % 4)
    at, size = size, size + len(b)
    blob.append(b)
    return at


renumber = np.full(N, -1)
renumber[kept] = np.arange(len(kept))
quads = renumber[np.concatenate([faces, eyes])]
tris = np.stack([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]], 1).reshape(-1, 3)
meta = {"verts": len(kept), "body": len(used), "tris": len(tris), "bodyTris": 2 * len(faces), "bones": order, "parents": [number.get(rig[b].get("parent"), -1) for b in order],
        "step": STEP, "index": put(tris.astype("<u2")), "si": put(top.astype("u1")), "sw": put((share * 65535).round().astype("<u2")), "bodies": {}}
for name, sex in (("Woman", "female"), ("Man", "male")):
    base, sliders, cross = body(sex)
    rest = joints(base)

    def offset(d):
        if d is None:
            return None
        # Each axis after the other: neighbours are alike, so it packs better.
        return {"at": put((d[kept] / STEP).round().astype("<i2").T), "j": (joints(base + d) - rest).round(3).tolist()}
    meta["bodies"][name] = {"pos": put(base[kept].astype("<f4")), "j0": rest.round(4).tolist(),
                            "sliders": {k: [offset(d) for d in ends] for k, ends in sliders.items()},
                            "cross": {k: [offset(d) for d in four] for k, four in cross.items()}}
    print(name, len(sliders), "sliders, height", round(float(np.ptp(base[used][:, 1])) * 10), "cm")
OUT.mkdir(exist_ok=True)
(OUT / "body.bin.gz").write_bytes(gzip.compress(b"".join(blob), 9, mtime=0))
(OUT / "body.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
print(round(size / 1e6, 1), "MB,", round((OUT / "body.bin.gz").stat().st_size / 1e6, 2), "MB packed,", (OUT / "body.json").stat().st_size // 1000, "KB of numbers")
