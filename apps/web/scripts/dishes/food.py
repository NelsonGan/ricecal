"""Crockery, and the things that go on it. Everything here is built out of `kit.py`."""

import math
from contextlib import contextmanager

import numpy as np

import kit as k
from kit import TAU, between, blend, linear, material, pick, put, slab

# ---------------------------------------------------------------- crockery

GLAZES = {
    "white": dict(colour="#f1eee7", vary=("#e6e1d6", 0.16), rough=0.2, coat=0.55),
    "celadon": dict(colour="#a9bfae", vary=("#8eaa99", 0.22), rough=0.16, coat=0.8),
    "indigo": dict(colour="#2c4468", vary=("#1c2f50", 0.2), rough=0.2, coat=0.7),
    "iron": dict(colour="#2a2522", vary=("#4a3a2e", 0.3), rough=0.42, coat=0.25, bump=("noise", 3.0, 0.012)),
    "sand": dict(colour="#cdb795", vary=("#b89d77", 0.35), spots=("#6d5437", 5.5, 0.66, 0.7), rough=0.4, coat=0.25),
    "stone": dict(colour="#8f8f89", vary=("#75756f", 0.3), spots=("#3f3f3c", 7.0, 0.66, 0.69), rough=0.45, coat=0.2),
    "pink": dict(colour="#e8a9a0", rough=0.3, coat=0.3),
    "green": dict(colour="#7fb08c", rough=0.3, coat=0.3),
    "yellow": dict(colour="#e9bf5e", rough=0.3, coat=0.3),
    "orange": dict(colour="#dc7a45", rough=0.3, coat=0.3),
    "blue": dict(colour="#7fa6c4", rough=0.3, coat=0.3),
    "steel": dict(colour="#c9cbcc", rough=0.42, metal=1.0, bump=("noise", 11.0, 0.004)),
    "clay": dict(colour="#2d2927", vary=("#46392f", 0.4), rough=0.6, coat=0.1, bump=("noise", 5.0, 0.02)),
}


def glaze(name):
    return material(**GLAZES[name])


# The plate a dip bowl is standing on, so that it can stand clear of the rim.
_under = None
# How much higher the crockery is than where food goes in it, by the distance from
# its middle: `(distances, heights)`.
_climb = None
# The inside of a bowl, the same way, for what lies at the bottom of one.
_inside = None
# The dip bowls: where, and how wide. What is in one is not on the plate.
_dips = []


def clear():
    """For a new dish: nothing is on the table yet."""
    global _under, _climb, _inside
    _under = _climb = _inside = None
    _dips.clear()


def settle():
    """
    Lays the food in its crockery. A recipe is written as if a plate were flat; a
    plate is not, and it would come up through an egg at its edge and hide it. So
    everything on the slope is raised by as much as the plate has risen there.
    """
    if not _climb:
        return
    height = lambda px, py: np.interp(np.hypot(px, py), *_climb)
    dipped = lambda px, py: any(math.hypot(px - x, py - y) < r for x, y, r in _dips)
    k.lift_all(k.loose(), height, dipped)


@contextmanager
def over(height, gap=0.0):
    """What is put down in here lies on something of that height, and bends to it."""
    before = {obj.name for obj in k.loose()}
    yield
    rise = np.vectorize(lambda px, py: height(px, py) + gap, otypes=[float])
    k.lift_all([obj for obj in k.loose() if obj.name not in before], rise)


@contextmanager
def atop(gap=0.05):
    """What is put down in here lies on the food there already, and takes its shape."""
    before = k.loose()
    names = {obj.name for obj in before}
    yield
    k.lay([obj for obj in k.loose() if obj.name not in names], before, gap)


def heap(z=0.0):
    """How high the food there already comes, and `z` where that is lower."""
    top = k.top_of(k.loose())
    return lambda px, py: max(z, top(px, py) or z)


def peak(z, x, y, r):
    """The highest of it within `r`, for what is to lie clear of all of it."""
    return max(height(z, x + r * u * math.cos(a), y + r * u * math.sin(a)) for u in (0, 0.5, 1) for a in np.linspace(0, TAU, 16, endpoint=False))


def floor(px, py):
    """How high the inside of the bowl is there."""
    return float(np.interp(math.hypot(px, py), *_inside))


def pile(places, sizes, z=0.0):
    """How high the middle of each ball is, dropped in that order on a floor of `z`."""
    lie = []
    for index, ((x, y), r) in enumerate(zip(places, sizes)):
        high = height(z, x, y) + r
        for j in range(index):
            far = math.hypot(x - places[j][0], y - places[j][1])
            if far < r + sizes[j]:
                high = max(high, lie[j] + math.sqrt((r + sizes[j]) ** 2 - far**2))
        lie.append(high)
    return lie


def _rounded(profile, count=70):
    return k.curve_through(profile, count)


@k.fixed
def plate(r=13.0, colour="white", band=None, deep=1.0, width=0.32):
    """A dinner plate. Returns how high its well is, for what stands in it."""
    h = 1.9 * deep
    k.rim(r, h)
    inside = [(0.0, 0.42), (r * 0.42, 0.42), (r * 0.62, 0.5), (r * 0.71, 0.92 * deep), (r * 0.8, 1.32 * deep), (r * 0.93, h * 0.9), (r - 0.06, h)]
    outside = [(r + 0.06, h - 0.14), (r * 0.94, h * 0.72), (r * 0.72, 0.6 * deep), (r * 0.56, 0.16), (r * 0.52, 0.0)]
    inside = _rounded(inside, 80)
    put(k.lathe(np.vstack([inside, _rounded(outside, 40)]), glaze(colour), 220, wobble=0.0016))
    if band:
        for at, wide, tone in band if isinstance(band, list) else [(0.955, width, band)]:
            _ring(r * at, wide, lambda q: np.interp(q, [r * 0.8, r * 0.93, r], [1.32 * deep, h * 0.9, h]) + 0.012, tone)
    global _under, _climb
    _climb = inside[:, 0], inside[:, 1] - inside[0, 1]
    _under = lambda px, py: float(np.interp(math.hypot(px, py), inside[:, 0], inside[:, 1]))
    return _under


def _ring(radius, wide, height, colour):
    """A line of pigment on the glaze, laid by hand: a little thick, a little thin."""
    seg, across = 260, 5
    phase = k.rng.uniform(0, TAU, 4)
    verts = []
    for i in range(across):
        t = i / (across - 1) - 0.5
        for a in np.linspace(0, TAU, seg, endpoint=False):
            hand = 1 + 0.16 * math.sin(3 * a + phase[0]) + 0.1 * math.sin(7 * a + phase[1])
            q = radius + t * wide * hand + 0.03 * math.sin(2 * a + phase[2])
            verts.append((q * math.cos(a), q * math.sin(a), height(q)))
    faces = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(across - 1) for j in range(seg)]
    put(k.mesh(verts, faces, material(colour, rough=0.2, coat=0.6)))


@k.fixed
def bowl(r=9.6, h=7.0, colour="white", band=None, inside=None, foot=0.48, fill=0.72):
    """A bowl. Returns the height its soup comes to and how wide it is there."""
    k.rim(r, h)
    wall = 0.36
    inner = [(0.0, 0.75), (r * 0.3, 0.85), (r * 0.62, 2.0), (r * 0.84, h * 0.58), (r * 0.95, h * 0.85), (r - wall * 0.6, h)]
    outer = [(r, h - 0.1), (r * 0.99, h * 0.84), (r * 0.88, h * 0.52), (r * 0.66, 1.6), (r * foot, 0.7), (r * foot, 0.0)]
    inner, outer = _rounded(inner, 90), _rounded(outer, 50)
    put(k.lathe(np.vstack([inner, outer]), glaze(colour), 220, wobble=0.0014))
    level = h * fill
    wide = float(np.interp(level, inner[:, 1], inner[:, 0]))
    if inside:
        for at, tone, thick in inside if isinstance(inside, list) else [(0.95, inside, 0.22)]:
            z = h * at
            q = float(np.interp(z, inner[:, 1], inner[:, 0]))
            _ring(q - 0.02, thick, lambda s, q=q, z=z: z + (s - q) * 3.0 + 0.02, tone)
    if band:
        _ring(r - 0.16, 0.26, lambda s: h + 0.012, band)
    global _climb, _inside
    _climb = inner[:, 0], np.maximum(0.0, inner[:, 1] - level)
    _inside = inner[:, 0], inner[:, 1]
    return level, wide


@k.fixed
def pot(r=9.4, h=6.4, colour="clay", fill=0.78):
    """A stone or clay pot, thick in the wall, with two ears."""
    k.rim(r + 0.6, h)
    wall = 0.95
    inner = [(0.0, 1.0), (r * 0.6, 1.1), (r * 0.8, 2.2), (r - wall, h * 0.7), (r - wall, h - 0.15)]
    outer = [(r - wall * 0.7, h), (r - 0.12, h), (r, h - 0.3), (r * 1.0, h * 0.6), (r * 0.86, 1.2), (r * 0.7, 0.0)]
    put(k.lathe(np.vstack([_rounded(inner, 60), _rounded(outer, 50)]), glaze(colour), 200, wobble=0.002))
    for side in (-1, 1):
        path = [(side * (r - 0.1), -2.0, h * 0.72), (side * (r + 1.5), -1.3, h * 0.74), (side * (r + 1.75), 0, h * 0.75), (side * (r + 1.5), 1.3, h * 0.74), (side * (r - 0.1), 2.0, h * 0.72)]
        put(k.tube(k.curve_through(path, 30), 0.62, glaze(colour), 18))
    global _climb
    _climb = [0.0, r - wall - 0.15, r - wall], [0.0, 0.0, h * (1 - fill)]
    return h * fill, r - wall


@k.fixed
def saucer_bowl(x, y, z, r=2.7, colour="white", sauce="#7a2a12", rough=0.08):
    """The little dish of something that comes with something else."""
    _dips.append((x, y, r))
    h = 1.5
    inner = [(0.0, 0.3), (r * 0.6, 0.36), (r * 0.9, h * 0.8), (r - 0.08, h)]
    outer = [(r, h - 0.1), (r * 0.9, h * 0.6), (r * 0.6, 0.0)]
    inner = _rounded(inner, 30)
    put(k.lathe(np.vstack([inner, _rounded(outer, 20)]), glaze(colour), 100), x, y, z)
    level = h * 0.7
    if _under and z < 1.0:
        away = math.hypot(x, y) or 1.0
        out = away + r * 0.82
        z = max(z, _under(x / away * out, y / away * out) - level + 0.2)
    liquid(float(np.interp(level, inner[:, 1], inner[:, 0])) + 0.03, level, sauce, rough=max(rough, 0.16), x=x, y=y, z=z, ripple=0.03)
    return z + level


# ---------------------------------------------------------------- wet things


@k.fixed
def liquid(r, z0, colour, second=None, rough=0.05, x=0.0, y=0.0, z=0.0, ripple=0.11, scale=0.35, alpha=1.0, sss=0.0, around=()):
    """
    The top of a broth or a sauce. It is never quite flat: it climbs the bowl, and
    whatever stands in it (`around`), and that is where the window shows.
    """
    seg, rings = 200, 90
    offset = k.rng.uniform(-90, 90, 3)
    verts = [(0, 0, 0)]
    for i in range(1, rings + 1):
        q = r * i / rings
        for a in np.linspace(0, TAU, seg, endpoint=False):
            px, py = q * math.cos(a), q * math.sin(a)
            zed = ripple * k.fractal((px + offset[0], py + offset[1], 0), 0.34, 2) + 0.16 * math.exp(-(r - q) / 0.22)
            for ox, oy, size in around:
                zed += 0.13 * math.exp(-max(0.0, math.hypot(px - ox, py - oy) - size) / 0.24)
            verts.append((px, py, zed))
    faces = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
    for i in range(rings - 1):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        faces += [(a + j, b + j, b + (j + 1) % seg, a + (j + 1) % seg) for j in range(seg)]
    mat = material(colour, rough=rough, coat=1.0, coat_rough=0.02, alpha=alpha, sss=sss, sss_scale=0.5, vary=(second, scale) if second else None)
    return put(k.mesh(verts, faces, mat), x, y, z + z0)


def oil(count, r, z, colour="#c8420f", biggest=0.42, x=0.0, y=0.0, alpha=0.5):
    """Chilli oil: a great many small beads, a few that have run together."""
    mat = material(colour, rough=0.02, coat=1.0, coat_rough=0.01, alpha=alpha)
    verts, faces = k.sphere(3)
    bead = k.mesh(verts, faces, mat)
    for _ in range(count):
        # In drifts, as it does, and not evenly.
        for _ in range(12):
            q, a = r * math.sqrt(k.rng.uniform()), k.rng.uniform(0, TAU)
            px, py = q * math.cos(a), q * math.sin(a)
            if k.fractal((px, py, x + 3.1), 0.32, 2) + 0.12 > k.rng.uniform(-0.25, 0.45):
                break
        size = min(biggest, 0.045 * math.exp(k.rng.exponential(0.62)))
        put(bead, x + px, y + py, z + 0.03, size=(size * between(0.9, 1.2), size, size * 0.3))


def sauce(rx, ry, colour, second=None, x=0.0, y=0.0, z=0.0, h=0.7, rough=0.16, seeds=None, turn=0.0, lumpy=0.22, scale=1.1, coat=0.9):
    """A spoonful of something thick, spread where it landed."""
    n, rings = 90, 26
    offset = k.rng.uniform(-50, 50, 3)
    edge = [1 + lumpy * k.fractal((math.cos(a) * 1.4 + offset[0], math.sin(a) * 1.4 + offset[1], 0), 1.0) for a in np.linspace(0, TAU, n, endpoint=False)]
    verts = [(0, 0, h)]
    for i in range(1, rings + 1):
        t = i / rings
        for j, a in enumerate(np.linspace(0, TAU, n, endpoint=False)):
            px, py = rx * t * edge[j] * math.cos(a), ry * t * edge[j] * math.sin(a)
            body = h * (1 - t**2.6) * (1 + 0.5 * k.fractal((px + offset[0], py + offset[1], 3), scale)) + 0.05 * h * k.fractal((px * 4, py * 4, offset[2]), scale)
            verts.append((px, py, max(body, 0.02)))
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        a, b = 1 + i * n, 1 + (i + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    mat = material(colour, rough=rough, coat=coat, sss=0.15, sss_scale=0.2, vary=(second or blend(colour, "#1a0502", 0.35), 1.6), bump=("noise", 5.0, 0.05))
    put(k.mesh(verts, faces, mat), x, y, z, turn)
    if seeds:
        seed = k.mesh(*k.sphere(2), material(seeds, rough=0.4, coat=0.4))
        for px, py in k.spread(int(rx * ry * 2.6), 0.82, tries=3):
            c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            qx, qy = px * rx, py * ry
            put(seed, x + c * qx - s * qy, y + s * qx + c * qy, z + h * (1 - math.hypot(px, py) ** 2.6) + 0.03, between(0, 180), size=(0.13, 0.1, 0.05))


# ---------------------------------------------------------------- rice


def _grain(mat, length=0.42, r=0.135):
    verts, faces = k.sphere(3)
    out = []
    for vx, vy, vz in verts:
        taper = 1 - 0.18 * vx * vx
        out.append((vx * length, vy * r * taper + 0.03 * vx * vx, vz * r * taper))
    return k.mesh(out, faces, mat)


def rice(rx, ry=None, h=2.6, x=0.0, y=0.0, z=0.42, tones=("#fffcf5", "#fcf6e9"), cover=3.4, shape=2.2, stray=0.02, sss=0.5, turn=0.0, length=0.42):
    """A mound of it, every grain its own."""
    ry = ry or rx
    grains = [_grain(material(tone, rough=0.4, sss=sss, sss_scale=0.2, coat=0.18, warm=False), length) for tone in tones]
    offset = k.rng.uniform(-50, 50, 3)
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))

    def top(px, py):
        q = min(1.0, math.hypot(px / rx, py / ry))
        return h * (1 - q**shape) ** 0.62 * (1 + 0.16 * k.fractal((px + offset[0], py + offset[1], 0), 0.28))

    base, faces = k.sphere(5)
    heart = [(v[0] * rx * 0.95, v[1] * ry * 0.95, max(0.0, top(v[0] * rx * 0.95, v[1] * ry * 0.95) - 0.16) if v[2] > 0 else 0.0) for v in base]
    put(k.mesh(heart, faces, material(blend(tones[0], "#8a7a5a", 0.12), rough=0.6, sss=0.3)), x, y, z, turn)

    count = int(math.pi * rx * ry * cover / (length * 0.5))
    for _ in range(count):
        q, a = math.sqrt(k.rng.uniform()), k.rng.uniform(0, TAU)
        px, py = q * rx * math.cos(a) * 1.01, q * ry * math.sin(a) * 1.01
        step = 0.12
        slope = ((top(px + step, py) - top(px - step, py)) / (2 * step), (top(px, py + step) - top(px, py - step)) / (2 * step))
        lean = np.clip(slope, -1.6, 1.6)
        yaw = between(0, 360)
        obj = put(grains[int(k.rng.integers(len(grains)))], x + c * px - s * py, y + s * px + c * py, z + top(px, py) + between(-0.1, 0.12))
        normal = k.Vector((-lean[0], -lean[1], 1)).normalized()
        obj.rotation_mode = "QUATERNION"
        spin = k.Matrix.Rotation(math.radians(yaw), 4, "Z") @ k.Matrix.Rotation(math.radians(k.rng.normal(0, 24)), 4, "Y")
        obj.rotation_quaternion = (k.Matrix.Rotation(math.radians(turn), 4, "Z") @ normal.to_track_quat("Z", "Y").to_matrix().to_4x4() @ spin).to_quaternion()
        size = between(0.86, 1.12)
        obj.scale = (size, size, size)
    for _ in range(int(count * stray)):
        a = k.rng.uniform(0, TAU)
        q = between(1.02, 1.16)
        put(grains[0], x + rx * q * math.cos(a), y + ry * q * math.sin(a), z + 0.13, between(0, 360))
    return lambda px, py: z + top(px - x, py - y)


# ---------------------------------------------------------------- noodles


def noodles(r, h=1.8, z=0.42, colour="#ecc766", thick=0.13, bundles=26, each=7, x=0.0, y=0.0, squash=1.0, length=34, wave=0.0, rough=0.3, second=None, loose=0.55, dip=0.5, heap=True):
    """
    A tangle. Noodles lie in hanks, so each hank wanders and its strands wander
    together, a little apart, over and under the last one.
    """
    mat = material(colour, rough=rough, sss=0.35, sss_scale=0.16, coat=0.5, coat_rough=0.12, vary=(second, 0.5) if second else (blend(colour, "#8a4a14", 0.18), 0.4))
    paths = []
    for index in range(bundles):
        level = index / max(1, bundles - 1)
        q, a = r * math.sqrt(k.rng.uniform()) * 0.92, k.rng.uniform(0, TAU)
        p = np.array([q * math.cos(a), q * math.sin(a)])
        head = a + math.pi / 2 + k.rng.normal(0, 0.7)
        bend = k.rng.normal(0, 0.05)
        spine = []
        for _ in range(length):
            spine.append(p.copy())
            bend = 0.86 * bend + k.rng.normal(0, 0.045)
            out = math.hypot(*p) / r
            if out > 0.72:
                inward = math.atan2(-p[1], -p[0])
                head += 0.5 * (out - 0.72) * math.sin(inward - head) * 2.4
            head += bend
            p = p + 0.42 * np.array([math.cos(head), math.sin(head)])
            if math.hypot(*p) > r:
                p *= r / math.hypot(*p)
        spine = np.array(spine)
        along = np.gradient(spine, axis=0)
        side = np.stack([-along[:, 1], along[:, 0]], 1)
        side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9
        phase = k.rng.uniform(0, TAU, 3)
        t = np.arange(length)
        for strand in range(each):
            apart = (strand - (each - 1) / 2) * thick * 2.05
            drift = loose * thick * (np.sin(t * 0.21 + phase[0] + strand) + 0.6 * np.sin(t * 0.47 + phase[1] * strand))
            lane = apart * (0.75 + 0.35 * np.sin(t * 0.13 + phase[2])) + drift
            if wave:
                lane = lane + wave * np.sin(t * 1.25 + phase[0])
            xy = spine + side * lane[:, None]
            reach = np.hypot(xy[:, 0], xy[:, 1])
            xy *= np.minimum(1.0, r / np.maximum(reach, 1e-6))[:, None]
            dome = 1 - (np.hypot(xy[:, 0], xy[:, 1]) / (r * 1.03)) ** 2
            zed = thick + h * np.clip(dome, 0, 1) * (0.28 + 0.72 * level) + thick * 0.9 * np.sin(t * 0.35 + phase[1] + strand * 0.9)
            zed = np.maximum(zed, thick) - dip * (np.exp(-t / 2.2) + np.exp(-(length - 1 - t) / 2.2))
            paths.append(np.column_stack([xy[:, 0] + x, xy[:, 1] * squash + y, z + zed]))
    obj = k.strands(paths, thick, mat)
    if heap:
        under = k.lump((r * 0.9, r * 0.9 * squash, h * 0.5), material(blend(colour, "#4a2408", 0.55), rough=0.7), rough=0.04, flat=0.02)
        put(under, x, y, z)
    return obj


# ---------------------------------------------------------------- eggs


@k.whole
def egg(x=0.0, y=0.0, z=0.0, turn=0.0, tip=(0, 0), size=1.0, yolk="#e8720a", soft=True, tea=False):
    """Half a boiled egg, cut side up."""
    n, rings = 96, 30
    a, b = 2.45, 1.86

    def outline(angle):
        px = a * math.cos(angle)
        return px, b * math.sin(angle) * (1 - 0.085 * math.cos(angle))

    verts, colours = [(0.0, 0.0, -0.05)], [linear("#f7f4ec")]
    white, rim = np.array(linear("#f6f3ea")), np.array(linear("#a4672f" if tea else "#f1ede2"))
    for i in range(1, rings + 1):
        t = i / rings
        for angle in np.linspace(0, TAU, n, endpoint=False):
            px, py = outline(angle)
            if t <= 0.72:
                s = t / 0.72 * 0.985
                verts.append((px * s, py * s, 0.03 * s * s))
                colours.append(white if s < 0.93 else white + (rim - white) * (s - 0.93) / 0.07)
            else:
                fall = (t - 0.72) / 0.28 * math.pi / 2
                verts.append((px * math.cos(fall) ** 0.8, py * math.cos(fall) ** 0.8, -1.55 * math.sin(fall)))
                colours.append(rim)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        p, q = 1 + i * n, 1 + (i + 1) * n
        faces += [(p + j, q + j, q + (j + 1) % n, p + (j + 1) % n) for j in range(n)]
    lift = z + 1.5 * size
    body = put(k.mesh(verts, faces, material("#ffffff", rough=0.3, sss=0.55, sss_scale=0.25, coat=0.35, paint=True), paint=colours), x, y, lift, turn, tip, size)

    verts, colours = [], []
    core, skin = np.array(linear(yolk)), np.array(linear(blend(yolk, "#ffc64a", 0.6)))
    n, rings = 72, 22
    offset = k.rng.uniform(-9, 9, 2)
    verts.append((0.0, 0.0, 0.125))
    colours.append(core)
    for i in range(1, rings + 1):
        t = i / rings
        for angle in np.linspace(0, TAU, n, endpoint=False):
            q = 1.24 * (1 + 0.02 * math.sin(2 * angle + offset[0]) + 0.012 * math.sin(3 * angle + offset[1]))
            verts.append((q * t * math.cos(angle) * 1.06, q * t * math.sin(angle), 0.05 + 0.075 * (1 - t**3) - (0.08 if t == 1 else 0)))
            colours.append(core + (skin - core) * max(0.0, (t - 0.62) / 0.38) ** 1.6)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        p, q = 1 + i * n, 1 + (i + 1) * n
        faces += [(p + j, q + j, q + (j + 1) % n, p + (j + 1) % n) for j in range(n)]
    heart = k.mesh(verts, faces, material("#ffffff", rough=0.16 if soft else 0.5, sss=0.4, sss_scale=0.25, coat=0.9 if soft else 0.1, paint=True), paint=colours)
    obj = put(heart, 0, 0, 0)
    obj.matrix_world = body.matrix_world @ k.Matrix.Translation((0.22, 0, 0))


def fried_egg(x=0.0, y=0.0, z=0.0, r=4.3, turn=0.0, size=1.0, yolk="#f39a12", crisp=1.0):
    """One, out of a hot wok: blistered white, frilled and brown at the edge."""
    n, rings = 180, 46
    o = k.rng.uniform(-40, 40, 3)
    angles = np.linspace(0, TAU, n, endpoint=False)
    edge = np.array([1 + 0.17 * k.fractal((math.cos(q) + o[0], math.sin(q) + o[1], 0), 1.5) + 0.035 * k.fractal((math.cos(q) * 6 + o[0], math.sin(q) * 6, 0), 1.0) for q in angles])
    verts, colours = [(0.0, 0.0, 0.4)], [linear("#f8f5ee")]
    white, gold, burnt = (np.array(linear(c)) for c in ("#f7f4ec", "#d08a3a", "#7a3c12"))
    for i in range(1, rings + 1):
        t = i / rings
        for j, q in enumerate(angles):
            px, py = r * t * edge[j] * math.cos(q), r * t * edge[j] * math.sin(q)
            blister = k.fractal((px * 1.1 + o[0], py * 1.1 + o[1], 5), 1.0)
            frill = max(0.0, (t - 0.82) / 0.18)
            zed = 0.36 * (1 - t**3) + 0.13 * blister * (0.3 + t) + frill * (0.22 + 0.42 * k.fractal((math.cos(q) * 5 + o[0], math.sin(q) * 5 + o[1], t * 2), 1.0)) * crisp + 0.05
            verts.append((px, py, max(0.03, zed)))
            heat = np.clip(frill * 1.25 + 0.55 * k.fractal((px * 0.9 + o[2], py * 0.9, 1), 1.1) * t, 0, 1) * crisp
            colours.append(white + (gold - white) * min(1, heat * 1.35) + (burnt - gold) * max(0.0, heat - 0.66) * 1.5)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        p, q = 1 + i * n, 1 + (i + 1) * n
        faces += [(p + j, q + j, q + (j + 1) % n, p + (j + 1) % n) for j in range(n)]
    put(k.mesh(verts, faces, material("#ffffff", rough=0.28, sss=0.35, sss_scale=0.18, coat=0.45, paint=True), paint=colours), x, y, z, turn, size=size)
    cap, faces = k.sphere(5)
    wet = [(v[0] * 1.62, v[1] * 1.56, max(-0.1, v[2]) * 0.98 * (1 - 0.1 * (v[0] ** 2 + v[1] ** 2))) for v in cap]
    a = math.radians(turn)
    put(k.mesh(wet, faces, material(yolk, rough=0.12, sss=0.45, sss_scale=0.4, coat=0.8, coat_rough=0.05, vary=("#ffb43c", 0.6))), x + size * (0.3 * math.cos(a)), y + size * 0.3 * math.sin(a), z + 0.26 * size, size=size)


# ---------------------------------------------------------------- green things


def leaf(length=4.0, width=1.7, colour="#3f7a35", x=0.0, y=0.0, z=0.0, turn=0.0, tip=(0, 0), curl=0.5, fold=0.35, veins=7, rough=0.42, wilt=0.0, second=None, point=1.0, coat=0.25, quilt=1.0):
    """One leaf: a rib, veins off it, folded along the middle and curling at the end."""
    across, along = 15, 44
    o = k.rng.uniform(-40, 40, 3)
    pale, body, deep = (np.array(linear(c)) for c in (blend(colour, "#d8e8a8", 0.42), colour, second or blend(colour, "#0f2a12", 0.42)))
    verts, colours = [], []
    for i in range(along):
        u = i / (along - 1)
        half = width / 2 * (math.sin(math.pi * u**0.78) ** 0.85) * (1 - 0.22 * u * point) + 0.02
        for j in range(across):
            v = 2 * j / (across - 1) - 1
            px, py = u * length, v * half
            rib = math.exp(-((v * half / (0.045 * width)) ** 2))
            lane = (u * veins - abs(v) * 1.15) % 1.0
            vein = math.exp(-(((lane - 0.5) / 0.09) ** 2)) * (1 - abs(v)) ** 0.3 * 0.8
            puff = quilt * 0.055 * width * math.cos((lane - 0.5) * TAU) * (1 - abs(v)) * 0.5
            zed = fold * abs(v) * half + curl * (u**2) * length * 0.16 + puff * -0.8 + wilt * k.fractal((px + o[0], py + o[1], 0), 0.7) - 0.03 * rib
            verts.append((px, py, zed))
            shade = body + (deep - body) * np.clip(0.5 + 0.9 * k.fractal((px * 0.6 + o[1], py * 0.6 + o[2], 2), 1.0), 0, 1) * 0.75
            colours.append(shade + (pale - shade) * min(1, rib * 0.95 + vein * 0.5))
    faces = [(i * across + j, i * across + j + 1, (i + 1) * across + j + 1, (i + 1) * across + j) for i in range(along - 1) for j in range(across - 1)]
    obj = put(k.mesh(verts, faces, material("#ffffff", rough=rough, sss=0.12, sss_scale=0.1, coat=coat, coat_rough=0.2, paint=True), paint=colours), x, y, z, turn, tip)
    return slab(obj, 0.035)


def basil(x, y, z, turn=0.0, size=1.0, colour="#3a7a35", count=4):
    """The top of a sprig: small leaves in pairs."""
    for index in range(count):
        angle = turn + index * 360 / count + between(-14, 14)
        long = between(2.1, 3.0) * size
        leaf(long, long * 0.52, colour, x + 0.12 * math.cos(math.radians(angle)), y + 0.12 * math.sin(math.radians(angle)), z + 0.14 * (index % 2), angle, (between(-8, 8), -between(4, 20)), curl=between(-0.6, 0.5), fold=0.42, veins=6)
    leaf(1.1 * size, 0.6 * size, blend(colour, "#a8d070", 0.35), x, y, z + 0.3, turn + 40, (0, -30), curl=0.2, fold=0.5, veins=4)


def coriander(x, y, z, turn=0.0, size=1.0, sprigs=5, colour="#3f7427"):
    """Small fans of toothed lobes on thin stems, lying where they fell."""
    stems = []
    body, pale = np.array(linear(colour)), np.array(linear(blend(colour, "#a9cf6a", 0.5)))
    mat = material("#ffffff", rough=0.5, sss=0.15, sss_scale=0.08, coat=0.12, paint=True)
    for index in range(sprigs):
        angle = math.radians(turn + index * 360 / sprigs + between(-26, 26))
        reach = between(0.7, 2.1) * size
        end = np.array([x + reach * math.cos(angle), y + reach * math.sin(angle), z + between(0.1, 0.55)])
        mid = (x + reach * 0.5 * math.cos(angle + 0.3), y + reach * 0.5 * math.sin(angle + 0.3), z + 0.4)
        stems.append(k.curve_through([(x - 0.3 * math.cos(angle), y - 0.3 * math.sin(angle), z), mid, end], 10))
        for part, wide in ((0, 0.86), (-1, 0.66), (1, 0.66)):
            at = angle + part * 1.05 + between(-0.15, 0.15)
            wide *= size * between(0.85, 1.15)
            n = 150
            sweep = np.linspace(-2.3, 2.3, n)
            outline = []
            for q in sweep:
                d = min((q - c for c in (-1.75, 0.0, 1.75)), key=abs)
                far = wide * (0.16 + 0.94 * math.exp(-((abs(d) / 0.6) ** 3.2)) * (0.86 + 0.16 * math.cos(d * 10.5)) * (1.0 if abs(q) < 0.9 else 0.84))
                outline.append((far * math.cos(q) + 0.18 * wide, far * math.sin(q)))
            bend, sway = between(-0.5, 0.35), between(-0.35, 0.35)
            data = k.sheet(
                outline,
                mat,
                rings=8,
                lift=lambda px, py: bend * (px * px + py * py) / wide + sway * py * 0.7 + 0.04 * math.cos(3.6 * math.atan2(py, px + 1e-6)) * math.hypot(px, py),
                paint=lambda px, py, t: tuple(body + (pale - body) * min(1.0, 0.5 * (1 - t) ** 1.5 + 0.35 * math.exp(-((math.atan2(py, px + 1e-6) / 0.06) ** 2)))),
            )
            spot = end + np.array([0.12 * math.cos(at), 0.12 * math.sin(at), 0.06 * part])
            slab(put(data, *spot, math.degrees(at), (between(-24, 24), between(-26, 12))), 0.022)
    k.strands(stems, 0.045 * size, material(blend(colour, "#b5cf7a", 0.45), rough=0.4, coat=0.2))


def spring_onion(places, z, tone=("#4f9a3c", "#8fc65c", "#d9ebb0")):
    """Cut across into rings, lying every way. `z` is a height or a way to find one."""
    rings = []
    for colour in tone:
        for r in (0.2, 0.27, 0.35):
            path = [(r * math.cos(a), r * 0.94 * math.sin(a), 0) for a in np.linspace(0, TAU, 25)[:-1]]
            verts = [(px * s, py * s, h) for s, h in ((1, -0.09), (1, 0.09), (0.7, 0.09), (0.7, -0.09)) for px, py, _ in path]
            n = 24
            faces = [(i * n + j, i * n + (j + 1) % n, ((i + 1) % 4) * n + (j + 1) % n, ((i + 1) % 4) * n + j) for i in range(4) for j in range(n)]
            rings.append(k.mesh(verts, faces, material(colour, rough=0.36, sss=0.3, sss_scale=0.1, coat=0.3)))
    for px, py in places:
        h = z(px, py) if callable(z) else z
        put(pick(rings), px, py, h + 0.12, between(0, 360), (k.rng.normal(0, 32), k.rng.normal(0, 32)), between(0.85, 1.15))


def chilli_rings(places, z, colour="#c7201a"):
    seed = k.mesh(*k.sphere(2), material("#f0dfa8", rough=0.45, coat=0.3))
    for px, py in places:
        h = z(px, py) if callable(z) else z
        r = between(0.3, 0.48)
        turn, tip = between(0, 360), (k.rng.normal(0, 16), k.rng.normal(0, 16))
        path = [(r * math.cos(a) * between(0.98, 1.02), r * 0.92 * math.sin(a), 0) for a in np.linspace(0, TAU, 28)]
        put(k.tube(path, 0.095, material(colour, rough=0.18, sss=0.2, sss_scale=0.1, coat=0.8), 12, flat=1.5, caps=False), px, py, h + 0.14, turn, tip)
        for _ in range(int(k.rng.integers(1, 4))):
            a = between(0, TAU)
            put(seed, px + 0.45 * r * math.cos(a), py + 0.45 * r * math.sin(a), h + 0.1, between(0, 360), size=(0.11, 0.085, 0.04))


def cucumber(x, y, z, turn=0.0, tip=(0, 0), r=2.0, thick=0.34):
    """A slice, skin left on in stripes, wet."""
    n, rings = 120, 40
    skin, under, flesh, core = (np.array(linear(c)) for c in ("#2f5f2a", "#a9cf86", "#dbe9bd", "#c9dfa4"))
    o = k.rng.uniform(0, TAU)
    verts, colours = [(0, 0, thick / 2)], [core]
    for i in range(1, rings + 1):
        t = min(1.0, i / (rings - 6))
        down = max(0, i - (rings - 6)) / 6
        for a in np.linspace(0, TAU, n, endpoint=False):
            q = r * t * (1 + 0.012 * math.cos(9 * a))
            lobe = 0.5 + 0.5 * math.cos(3 * (a - o))
            seedy = t < 0.56
            verts.append((q * math.cos(a), q * math.sin(a), thick / 2 - down * thick + (-0.03 * lobe if seedy else 0)))
            tone = core * (1 - 0.18 * lobe) if seedy else flesh + (under - flesh) * max(0.0, (t - 0.8) / 0.14)
            colours.append(skin if t > 0.955 or down else tone)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        a, b = 1 + i * n, 1 + (i + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    obj = put(k.mesh(verts, faces, material("#ffffff", rough=0.22, sss=0.5, sss_scale=0.3, coat=0.7, paint=True), paint=colours), x, y, z + thick / 2, turn, tip)
    seed = k.mesh(*k.sphere(3), material("#dfeabb", rough=0.25, sss=0.5, sss_scale=0.1, coat=0.6))
    for lobe in range(3):
        for index in range(9):
            a = o + lobe * TAU / 3 + (index % 3 - 1) * 0.36 + between(-0.05, 0.05)
            q = r * (0.2 + 0.135 * (index // 3))
            bean = put(seed, 0, 0, 0)
            bean.matrix_world = obj.matrix_world @ k.Matrix.Translation((q * math.cos(a), q * math.sin(a), thick / 2)) @ k.Matrix.Rotation(a, 4, "Z") @ k.Matrix.Diagonal((0.13, 0.055, 0.03, 1))


@k.whole
def lime(x, y, z, turn=0.0, tip=(0, 0), r=2.1, colour="#8fae3a", rind="#4f7f2a"):
    """Half of one, cut side up."""
    n, rings = 160, 46
    pulp, pith, line_, skin = (np.array(linear(c)) for c in (blend(colour, "#d8e27a", 0.35), "#eef0cf", "#e8edc4", rind))
    parts = 9
    o = between(0, TAU)
    verts, colours = [(0, 0, 0.05)], [pith]
    for i in range(1, rings + 1):
        top = i <= rings - 14
        t = i / (rings - 14) if top else 1.0
        for a in np.linspace(0, TAU, n, endpoint=False):
            slot = ((a - o) / TAU * parts) % 1.0
            wall = math.exp(-((min(slot, 1 - slot) * t * 6.2) ** 2) * 5)
            if top:
                q = r * t
                grain = k.fractal((q * math.cos(a) * 2.2, q * math.sin(a) * 2.2, slot * 3), 1.4)
                verts.append((q * math.cos(a), q * math.sin(a), 0.05 * grain - 0.05 * (1 - wall)))
                inner = pulp * (1 + 0.35 * grain) + (line_ - pulp) * wall
                colours.append(pith if t < 0.07 else inner if t < 0.87 else inner + (pith - inner) * min(1, (t - 0.87) / 0.05) if t < 0.955 else skin)
            else:
                fall = (i - (rings - 14)) / 14 * math.pi / 2
                verts.append((r * math.cos(fall) * math.cos(a), r * math.cos(fall) * math.sin(a), -r * 0.92 * math.sin(fall)))
                colours.append(skin)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        a, b = 1 + i * n, 1 + (i + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    put(k.mesh(verts, faces, material("#ffffff", rough=0.16, sss=0.6, sss_scale=0.35, coat=0.8, paint=True), paint=colours), x, y, z + r * 0.8, turn, tip)


# ---------------------------------------------------------------- from the sea


def prawn(x, y, z, turn=0.0, size=1.0, tip=(0, 0), colour="#e8612c"):
    """Shelled to the tail and curled by the heat."""
    z = peak(z, x, y, 2.6 * size) if callable(z) else z
    n, seg = 90, 24
    t = np.linspace(0, 1, n)
    a = -0.55 + t * 4.15
    r = 2.0 - 0.75 * t
    path = np.column_stack([r * np.cos(a), r * np.sin(a), 0.1 * np.sin(t * math.pi)])
    fat = 0.98 * np.clip(np.sin(np.clip(t * 1.02 + 0.1, 0, 1) * math.pi) ** 0.5, 0, 1) * (1 - 0.5 * t) + 0.12
    ridge = np.abs(np.sin(t * math.pi * 6.2)) ** 0.5
    # Round where the head was: cut square, it looks like half a prawn.
    fat = fat * (0.9 + 0.12 * ridge) * np.sqrt(np.clip(1 - (1 - np.clip(t / 0.09, 0, 1)) ** 2, 0.004, 1))
    white, coral = np.array(linear("#f7e3d2")), np.array(linear(colour))
    verts, colours = [], []
    along = np.gradient(path, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    for i in range(n):
        side = np.cross(along[i], (0, 0, 1))
        for b in np.linspace(0, TAU, seg, endpoint=False):
            verts.append(path[i] + fat[i] * (math.cos(b) * side + math.sin(b) * np.array([0, 0, 1]) * 0.92))
            back = 0.5 + 0.5 * math.cos(b)
            stripe = (1 - ridge[i]) * 0.95 + 0.42 * back + 0.3 * k.fractal(path[i] * 1.5 + b, 1.2)
            colours.append(white + (coral - white) * np.clip(stripe * (0.45 + 0.9 * back), 0, 1))
    faces = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]
    faces += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    body = put(k.mesh(verts, faces, material("#ffffff", rough=0.22, sss=0.5, sss_scale=0.35, coat=0.7, paint=True, bump=("noise", 3.0, 0.02)), paint=colours), x, y, z + 0.85 * size, turn, tip, size)
    end, head = path[-1], math.atan2(along[-1][1], along[-1][0])
    red = material(blend(colour, "#b8300c", 0.35), rough=0.25, sss=0.2, sss_scale=0.1, coat=0.7)
    for angle in (-0.42, 0.0, 0.42):
        outline = [(1.45 * u * (1 - 0.12 * abs(angle)), 0.36 * v * math.sin(math.pi * min(1, u * 0.86 + 0.08)) ** 0.8) for u, v in [(q, -1) for q in np.linspace(0, 1, 16)] + [(q, 1) for q in np.linspace(1, 0, 16)[1:-1]]]
        blade = slab(put(k.sheet([(px - 0.8, py) for px, py in outline], red, rings=5, lift=lambda px, py: 0.1 * math.cos(py * 9) + 0.12 * (px + 0.8)), 0, 0, 0), 0.05)
        blade.matrix_world = body.matrix_world @ k.Matrix.Translation(end) @ k.Matrix.Rotation(head + angle, 4, "Z") @ k.Matrix.Translation((0.6, 0, 0.05 * (1 - abs(angle))))


# ---------------------------------------------------------------- meat


def drumstick(x, y, z, turn=0.0, size=1.0, colour="#9a4c16", second="#5f260a", crisp=0.06, tip=(0, 0)):
    """Fried, on the bone."""
    n, seg = 80, 56
    t = np.linspace(0, 1, n)
    profile = np.interp(t, [0, 0.04, 0.16, 0.34, 0.52, 0.7, 0.86, 1.0], [0.15, 1.0, 1.95, 2.3, 1.95, 1.2, 0.78, 0.62])
    o = k.rng.uniform(-30, 30, 3)
    verts, colours = [], []
    gold, deep, dark = (np.array(linear(c)) for c in (blend(colour, "#e8a04a", 0.35), colour, second))
    for i in range(n):
        px = -3.2 + t[i] * 7.4
        for b in np.linspace(0, TAU, seg, endpoint=False):
            v = np.array([px, profile[i] * math.cos(b), profile[i] * math.sin(b) * 0.86])
            big = k.fractal(v * 0.4 + o, 1.0)
            fine = k.fractal(v * 1.9 + o, 1.0)
            crust = k.fractal(v * 5.5 + o, 1.0)
            push = 1 + 0.14 * big + crisp * fine + crisp * 0.5 * crust
            verts.append((v[0], v[1] * push + 0.25 * math.sin(t[i] * 3), v[2] * push))
            heat = np.clip(0.5 + 0.75 * big + 0.55 * fine, 0, 1)
            colours.append(gold + (deep - gold) * min(1, heat * 2) + (dark - deep) * max(0.0, heat - 0.5) * 1.6)
    faces = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]
    faces += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    body = put(k.mesh(verts, faces, material("#ffffff", rough=0.36, coat=0.35, coat_rough=0.25, sss=0.1, sss_scale=0.2, paint=True, bump=[("noise", 4.0, 0.05), ("cells", 9.0, 0.03)]), paint=colours), x, y, z + 1.75 * size, turn, tip, size)
    bone = material("#e6d6b8", rough=0.5, vary=("#c9a878", 1.2))
    stick = put(k.tube(k.curve_through([(3.6, 0.15, 0), (4.8, 0.05, 0), (5.7, 0.0, 0)], 14), np.interp(np.linspace(0, 1, 14), [0, 0.6, 1], [0.42, 0.4, 0.56]), bone, 18), 0, 0, 0)
    stick.matrix_world = body.matrix_world
    for side in (-1, 1):
        knob = put(k.lump((0.46, 0.44, 0.42), bone, rough=0.08, level=3), 0, 0, 0)
        knob.matrix_world = body.matrix_world @ k.Matrix.Translation((5.9, side * 0.34, 0))


def chunks(places, z, size=(1.7, 1.35, 1.1), colour="#5a2810", second="#2f1206", rough=0.34, coat=0.6, uneven=0.3, crust=None):
    """Stewed or fried pieces, each different."""
    mat = material(colour, rough=rough, coat=coat, coat_rough=0.15, vary=(second, 0.9), spots=crust, bump=[("noise", 2.4, 0.12), ("noise", 8.0, 0.03)])
    kinds = [k.lump(size, mat, rough=uneven, scale=1.1, flat=0.55) for _ in range(min(6, len(places)))]
    for index, (px, py) in enumerate(places):
        h = z(px, py) if callable(z) else z
        put(kinds[index % len(kinds)], px, py, h + size[2] * 0.5, between(0, 360), (between(-14, 14), between(-14, 14)), between(0.85, 1.18))


def peanuts(places, z, colour="#c08a4c", skin=0.45):
    """Roasted, some still in their red skins and some split."""
    verts, faces = k.sphere(4)
    bare = material(colour, rough=0.5, coat=0.12, sss=0.15, sss_scale=0.1, vary=("#a5692e", 1.3), bump=("noise", 5.0, 0.015))
    red = material("#7c3014", rough=0.42, coat=0.2, vary=("#a04c22", 1.6), bump=("noise", 9.0, 0.03))
    whole = [(v[0] * 0.66 * (1 + 0.06 * v[0]), v[1] * 0.42 * (1 - 0.1 * v[0]), v[2] * 0.4) for v in verts]
    half = [(p[0], p[1], max(p[2], -0.02) if p[2] < 0 else p[2]) for p in whole]
    kinds = [k.mesh(whole, faces, bare), k.mesh(half, faces, bare), k.mesh(whole, faces, red)]
    for px, py in places:
        h = z(px, py) if callable(z) else z
        kind = 2 if k.rng.uniform() < skin else int(k.rng.integers(2))
        tip = (between(-20, 20), between(-20, 20) + (180 if kind == 1 and k.rng.uniform() < 0.6 else 0))
        put(kinds[kind], px, py, h + 0.36, between(0, 360), tip, between(0.88, 1.12))


def anchovies(places, z, size=1.0):
    """Ikan bilis, fried stiff: a dark back, a silver side, a pinched tail."""
    back, side, belly = (np.array(linear(c)) for c in ("#4a2c12", "#b98f55", "#e0c696"))
    mat = material("#ffffff", rough=0.26, coat=0.6, coat_rough=0.12, paint=True, bump=("noise", 7.0, 0.02))
    seg, n = 16, 40
    t = np.linspace(0, 1, n)
    fat = np.interp(t, [0, 0.05, 0.2, 0.42, 0.72, 0.9, 0.95, 1], [0.06, 0.2, 0.31, 0.29, 0.17, 0.07, 0.1, 0.2])
    thin = np.interp(t, [0, 0.2, 0.42, 0.8, 0.92, 1], [0.04, 0.15, 0.14, 0.07, 0.03, 0.02])
    faces = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]
    faces += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    kinds = []
    for _ in range(5):
        bend, dip = between(-0.45, 0.45), between(-0.18, 0.28)
        verts, colours = [], []
        for i in range(n):
            for b in np.linspace(0, TAU, seg, endpoint=False):
                up = math.sin(b)
                across = math.cos(b)
                verts.append(((t[i] - 0.5) * 3.3, bend * math.sin(t[i] * math.pi) + fat[i] * across, dip * math.sin(t[i] * math.pi) + thin[i] * up))
                tone = back if across > 0.45 else side + (belly - side) * max(0.0, -across)
                colours.append(tone * (0.72 if t[i] < 0.13 else 1.0))
        kinds.append(k.mesh(verts, faces, mat, paint=colours))
    for index, (px, py) in enumerate(places):
        h = z(px, py) if callable(z) else z
        put(kinds[index % 5], px, py, h + 0.25 + 0.06 * (index % 4), between(0, 360), (between(-22, 22), between(-10, 10)), size * between(0.8, 1.1))


def tofu_puffs(places, z, size=1.35):
    """Golden cubes, cut to show the sponge."""
    mat = material("#c98a3c", rough=0.55, coat=0.15, vary=("#a8641f", 0.9), bump=[("cells", 5.0, 0.07), ("noise", 6.0, 0.04)])
    for px, py in places:
        h = z(px, py) if callable(z) else z
        verts, faces = k.sphere(5)
        o = k.rng.uniform(-30, 30, 3)
        cube = []
        for v in verts:
            p = np.sign(v) * np.abs(v) ** 0.42
            p = p / max(np.abs(p).max(), 1e-6) * (0.72 + 0.28 * np.abs(v).max())
            cube.append(p * size * (1 + 0.07 * k.fractal(v * 1.4 + o, 1.0)) * np.array([1, 1, 0.8]))
        put(k.mesh(cube, faces, mat), px, py, h + size * 0.55, between(0, 90), (between(-10, 10), between(-10, 10)))


@k.fixed
def banana_leaf(r=11.6, z=0.5, turn=20.0, colour="#3f7a2f", bed=None):
    """A round cut from the leaf: one rib, and the fine ribs that run off it."""
    n, rings = 200, 60
    pale, body, deep = (np.array(linear(c)) for c in ("#a9c97a", colour, "#2c5a26"))
    verts, colours = [(0, 0, 0)], [pale]
    o = k.rng.uniform(-40, 40, 3)
    for i in range(1, rings + 1):
        for a in np.linspace(0, TAU, n, endpoint=False):
            q = r * i / rings * (1 + 0.008 * math.sin(5 * a))
            px, py = q * math.cos(a), q * math.sin(a)
            rib = math.exp(-((py / 0.2) ** 2))
            fine = math.cos((px * 3.4 - abs(py) * 0.5) * TAU / 1.05)
            lie = (bed(px, py) + 0.12) if bed else 0.0
            verts.append((px, py, lie + 0.035 * fine * min(1, abs(py)) + 0.14 * rib + 0.1 * abs(k.fractal((px * 0.2 + o[0], py * 0.2 + o[1], 0), 1.0))))
            tone = body + (deep - body) * np.clip(0.45 + 0.8 * k.fractal((px * 0.25 + o[1], py * 0.12, 1), 1.0), 0, 1) * 0.7
            tone = tone * (1 + 0.1 * fine)
            colours.append(tone + (pale - tone) * rib * 0.85)
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for i in range(rings - 1):
        a, b = 1 + i * n, 1 + (i + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    return slab(put(k.mesh(verts, faces, material("#ffffff", rough=0.34, sss=0.06, coat=0.35, coat_rough=0.2, paint=True), paint=colours), 0, 0, 0 if bed else z, turn), 0.05)


# ---------------------------------------------------------------- shared shapes


def tone(a, b, t):
    """Between two colours, as light."""
    a, b = (np.array(linear(c)) if isinstance(c, str) else np.asarray(c) for c in (a, b))
    return a + (b - a) * min(1.0, max(0.0, t))


def _grid(rows, cols, wrap=False):
    last = cols if wrap else cols - 1
    return [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j) for i in range(rows - 1) for j in range(last)]


def _around(count, wide, tall, power=2.0, rough=0.0, seed=0.0):
    """An outline somewhere between an oval and a box."""
    out = []
    for a in np.linspace(0, TAU, count, endpoint=False):
        c, s = math.cos(a), math.sin(a)
        r = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        r *= 1 + rough * k.fractal((c * 1.3 + seed, s * 1.3 + seed, seed), 1.0)
        out.append((r * c * wide, r * s * tall))
    return out


def height(z, px, py):
    return z(px, py) if callable(z) else z


# ---------------------------------------------------------------- meat, sliced


def _cut(kind, w, h, seed):
    """How a slice is coloured, across itself. `t` is 1 at the edge."""
    n = lambda px, py, s, sx=1.0: k.fractal((px * sx + seed, py + seed, seed), s)
    if kind == "charsiu":
        def paint(px, py, t):
            meat = tone("#c98a72", "#a8553f", 0.5 + 0.9 * n(px, py, 1.4, 0.35))
            return tone(meat, "#7d160c", (t - 0.8) / 0.12) if t < 0.95 else tone("#7d160c", "#2c0905", 0.5 + n(px, py, 1.2))
    elif kind == "duck":
        def paint(px, py, t):
            v = py / h
            meat = tone("#b98468", "#93583f", 0.5 + 0.9 * n(px, py, 1.3, 0.35))
            if v > -0.2 + 0.05 * n(px, py, 1.0):
                return tone("#8a360e", "#4a1705", 0.36 + 0.9 * n(px, py, 0.9) + 0.5 * max(0.0, abs(px / w) - 0.34) / 0.16)
            return tone(meat, "#ecd2aa", (v + 0.34) / 0.1)
    elif kind == "chicken":
        def paint(px, py, t):
            v = py / h
            meat = tone("#f0e2cc", "#e0c9a8", 0.5 + 0.8 * n(px, py, 1.1, 0.4))
            return tone(meat, "#ddb25c", (v - 0.3) / 0.1)
    elif kind == "belly":
        def paint(px, py, t):
            v = py / h * 2 + 0.16 * n(px, py, 0.7)
            for edge, a, b in ((-0.62, "#9a5a3c", "#7d4329"), (-0.3, "#ecd9b9", "#e2c79c"), (0.12, "#a8674a", "#87492f"), (0.62, "#f0dfc2", "#e6cda4")):
                if v < edge:
                    return tone(a, b, 0.5 + n(px, py, 1.6))
            return tone("#b5742c", "#7a3d12", 0.5 + n(px, py, 1.6))
    elif kind == "strip":
        across = _cut("belly", h, w, seed)

        def paint(px, py, t):
            seared = 0.5 * max(0.0, k.fractal((px * 0.9 + seed, py * 0.5, 3), 1.0)) + 0.25 * max(0.0, t - 0.85) / 0.15
            return tone(across(py, px, t), "#6b3412", seared)
    elif kind == "chashu":
        def paint(px, py, t):
            r, a = math.hypot(px / w, py / h) * 2, math.atan2(py, px)
            swirl = math.sin(a * 1.0 + r * 6.2 + 2.2 * n(px, py, 0.6))
            meat = tone("#b98a6c", "#93624a", 0.5 + 0.9 * n(px, py, 1.6))
            fat = tone("#efdcc0", "#dfc39b", 0.5 + n(px, py, 1.2))
            much = max((swirl - 0.3) / 0.3, 1 - abs(r - 0.82) / 0.09 + 0.3 * n(px, py, 1.2))
            base = tone(meat, fat, much)
            return tone(base, "#5f2c12", (t - 0.86) / 0.1)
    else:
        def paint(px, py, t):
            meat = tone("#a9705c", "#7f4636", 0.5 + 1.1 * n(px, py, 1.0, 0.4))
            return tone(meat, "#e3c9ae", 1.5 * (n(px, py, 1.5, 0.3) - 0.28)) if t < 0.94 else tone(meat, "#6a3526", 0.6)
    return paint


def slices(kind, places, z, w=3.0, h=6.0, thick=0.42, lean=24, limp=0.16, rough=0.3, coat=0.6, power=2.8):
    """`places` are `(x, y, turn)`, each lying on the one before."""
    mat = material("#ffffff", rough=rough, sss=0.25, sss_scale=0.25, coat=coat, coat_rough=0.14, paint=True, bump=("noise", 3.4, 0.03))
    for index, (px, py, turn) in enumerate(places):
        seed = between(-40, 40)
        ww, hh = w * between(0.94, 1.06), h * between(0.94, 1.06)
        outline = _around(170, ww / 2, hh / 2, power, 0.09, seed)
        data = k.sheet(outline, mat, rings=40, lift=lambda x, y: limp * k.fractal((x * 0.5 + seed, y * 0.5, 0), 1.0) + 0.03 * k.fractal((x * 3 + seed, y * 0.8, 1), 1.0), paint=_cut(kind, ww, hh, seed))
        obj = slab(put(data, px, py, height(z, px, py) + thick * 0.6 + 0.07 * index, turn + between(-4, 4), (0, lean)), thick)
        bevel = obj.modifiers.new("b", "BEVEL")
        bevel.width, bevel.segments = thick * 0.22, 2


def fan(count, x, y, turn, step):
    """Places for slices laid in a row, each over the last."""
    a = math.radians(turn)
    return [(x + (i - (count - 1) / 2) * step * math.cos(a), y + (i - (count - 1) / 2) * step * math.sin(a), turn) for i in range(count)]


def _crumbs(top, inside, count, colours=("#d89a45", "#b8722a", "#e8b868")):
    """Breadcrumbs, standing off whatever has been fried in them."""
    kinds = [k.lump((0.17, 0.1, 0.06), material(c, rough=0.6, coat=0.1), rough=0.4, level=2) for c in colours]
    done = 0
    while done < count:
        p = inside()
        if p is None:
            continue
        put(kinds[done % len(kinds)], p[0], p[1], top(*p) + 0.03, between(0, 360), (between(-50, 50), between(-50, 50)), between(0.6, 1.4))
        done += 1


def cutlet(x, y, z, turn=0.0, w=9.6, l=6.4, cuts=7, gap=0.16, colour="#c98434", meat="#ecd8bd", crumbs=520):
    """Breaded, fried and cut across, the pieces pushed a little apart."""
    seed = between(-40, 40)
    a = math.radians(turn)
    c, s = math.cos(a), math.sin(a)
    crust = material("#ffffff", rough=0.52, coat=0.18, coat_rough=0.3, paint=True, bump=[("noise", 5.0, 0.07), ("cells", 7.0, 0.05)])
    outline = lambda u: l / 2 * (1 - abs(u) ** 2.6) ** 0.42 * (1 + 0.07 * k.fractal((u * 1.5 + seed, 0, 0), 1.0))
    high = lambda px, py: 1.25 + 0.16 * k.fractal((px * 0.8 + seed, py * 0.8, 0), 1.0) + 0.1 * k.fractal((px * 3 + seed, py * 3, 2), 1.0)
    spans = []
    for piece in range(cuts):
        u0, u1 = -0.985 + 1.97 * piece / cuts, -0.985 + 1.97 * (piece + 1) / cuts
        shift = (piece - (cuts - 1) / 2) * gap
        slip = between(-0.14, 0.14)
        rows, cols = 12, 46
        verts, colours = [], []
        for i in range(rows):
            u = u0 + (u1 - u0) * i / (rows - 1)
            for j in range(cols):
                v = math.sin((j / (cols - 1) - 0.5) * math.pi)
                px, py = u * w / 2, v * outline(u)
                side = max(0.0, (abs(v) - 0.9) / 0.1)
                verts.append((px + shift, py + slip, max(0.0, high(px, py) * (1 - 0.75 * side**2))))
                colours.append(tone(blend(colour, "#f0b95e", 0.45), blend(colour, "#5a2608", 0.5), 0.45 + 0.9 * k.fractal((px * 1.3 + seed, py * 1.3, 4), 1.0) + 0.3 * side))
        base = len(verts)
        for i in (0, rows - 1):
            for j in range(cols):
                verts.append((verts[i * cols + j][0], verts[i * cols + j][1], 0.0))
                colours.append(tone(meat, "#d9b98e", 0.3))
                verts.append((verts[i * cols + j][0], verts[i * cols + j][1], verts[i * cols + j][2] - 0.16))
                colours.append(tone(meat, "#d9b98e", 0.3))
        faces = _grid(rows, cols)
        for end in range(2):
            row = 0 if end == 0 else rows - 1
            for j in range(cols - 1):
                lo, hi = base + (end * cols + j) * 2, base + (end * cols + j) * 2 + 1
                faces.append((row * cols + j, hi, hi + 2, row * cols + j + 1))
                faces.append((hi, lo, lo + 2, hi + 2))
        put(k.mesh(verts, faces, crust, paint=colours), x, y, z, turn)
        spans.append((u0, u1, shift, slip))

    def spot():
        u0, u1, shift, slip = pick(spans)
        u, v = between(u0, u1), between(-0.97, 0.97)
        px, py = u * w / 2, v * outline(u)
        spot.z = z + high(px, py) * (1 - 0.75 * max(0.0, (abs(v) - 0.9) / 0.1) ** 2)
        qx, qy = px + shift, py + slip
        return (x + c * qx - s * qy, y + s * qx + c * qy)

    _crumbs(lambda *_: spot.z, spot, crumbs)


def nuggets(places, z, size=(1.9, 1.5, 1.2), colour="#c27a2c", crumb=36, dark="#7a3a0e"):
    """Battered and fried in pieces: karaage, popcorn chicken, fritters."""
    mat = material("#ffffff", rough=0.44, coat=0.28, coat_rough=0.25, paint=True, bump=[("noise", 4.5, 0.08), ("cells", 6.0, 0.05)])

    def paint(v, push):
        return tone(blend(colour, "#f4c878", 0.5), dark, 0.42 + 1.5 * push + 0.35 * k.fractal(v * 2.6 + 9, 1.0))

    kinds = [k.lump(size, mat, rough=0.42, scale=1.25, flat=0.5, paint=paint, level=5) for _ in range(min(7, max(1, len(places))))]
    for index, (px, py) in enumerate(places):
        put(kinds[index % len(kinds)], px, py, height(z, px, py) + size[2] * 0.55, between(0, 360), (between(-14, 14), between(-14, 14)), between(0.82, 1.16))


def skewer(x, y, z, turn=0.0, pieces=5, colour="#8a4614", char="#1f0d05", long=17.0, size=(1.5, 1.05, 0.72), glaze=0.75):
    """Threaded on bamboo and turned over charcoal."""
    a = math.radians(turn)
    d = np.array([math.cos(a), math.sin(a)])
    start, end = np.array([x, y]) - d * long * 0.42, np.array([x, y]) + d * long * 0.58
    stick = material("#cfa968", rough=0.6, vary=("#a87a3c", 1.4))
    put(k.tube([(*start, z + 0.75), (*((start + end) / 2), z + 0.75), (*end, z + 0.62)], [0.12, 0.12, 0.1], stick, 10))
    meat = material(colour, rough=0.3, coat=glaze, coat_rough=0.12, vary=(blend(colour, "#e09a3c", 0.5), 0.8), spots=(char, 1.15, 0.53, 0.64), bump=[("noise", 2.0, 0.07), ("noise", 9.0, 0.025)])
    for index in range(pieces):
        at = start + d * (0.9 + index * size[0] * 1.72)
        put(k.lump(size, meat, rough=0.2, scale=1.0, flat=0.6), at[0] + between(-0.1, 0.1), at[1] + between(-0.1, 0.1), z + size[2] * 0.85, turn + between(-14, 14), (between(-12, 12), 0))


def fish(x, y, z, turn=0.0, size=1.0, colour="#8a4d1c", dark="#3f1b07", slashes=3, crisp=1.0):
    """Whole, on its side, scored and fried hard."""
    long, rows, cols = 17.5, 120, 44
    seed = between(-40, 40)
    t = np.linspace(0, 1, rows)
    tall = np.interp(t, [0, 0.03, 0.1, 0.2, 0.34, 0.5, 0.68, 0.82, 0.9, 1.0], [0.05, 0.75, 1.65, 2.35, 2.75, 2.6, 1.85, 1.0, 0.66, 0.72])
    deep = np.interp(t, [0, 0.06, 0.2, 0.4, 0.7, 0.9, 1.0], [0.05, 0.6, 1.15, 1.25, 0.8, 0.32, 0.12])
    cuts = [0.4 + 0.145 * i for i in range(slashes)]
    verts, colours = [], []
    for i in range(rows):
        for b in np.linspace(0, TAU, cols, endpoint=False):
            px = (t[i] - 0.5) * long
            py = tall[i] * math.cos(b)
            up = math.sin(b)
            skin = k.fractal((px * 0.6 + seed, py * 0.6, 0), 1.0)
            fine = k.fractal((px * 3 + seed, py * 3, 1), 1.0)
            groove = 0.0
            if up > 0:
                for at in cuts:
                    lane = (px / long + 0.5) - at - 0.035 * py / 2.6
                    groove = max(groove, math.exp(-((lane / 0.0125) ** 2)) * (1 if abs(py) < tall[i] * 0.82 else 0))
            verts.append((px, py * (1 + 0.03 * skin), deep[i] * up * (1 + 0.08 * skin) + 0.05 * fine - 0.34 * groove))
            base = tone(blend(colour, "#e2a04c", 0.55), colour, 0.5 + 0.9 * skin + 0.3 * abs(math.cos(b)))
            base = tone(base, dark, 0.9 * max(0.0, abs(math.cos(b)) - 0.72) / 0.28 + 0.8 * max(0.0, fine) * crisp)
            base = tone(base, "#e7cfa6", groove * 0.85)
            colours.append(tone(base, dark, 0.55 if t[i] < 0.2 and abs(t[i] - 0.185) < 0.012 else 0.0))
    body = put(k.mesh(verts, _grid(rows, cols, True), material("#ffffff", rough=0.32, coat=0.5, coat_rough=0.18, paint=True, bump=[("cells", 5.5, 0.03), ("noise", 7.0, 0.03)]), paint=colours), x, y, z + 1.25 * size, turn, size=size)

    def fin(outline, at, angle, waves):
        rim = material("#ffffff", rough=0.4, coat=0.35, paint=True)
        data = k.sheet(outline, rim, rings=10, lift=lambda px, py: 0.1 * math.sin(math.atan2(py, px + 1e-6) * waves), paint=lambda px, py, q: tone(colour, dark, 0.35 + 0.65 * q + 0.35 * math.sin(math.atan2(py, px + 1e-6) * waves)))
        obj = slab(put(data, 0, 0, 0), 0.07)
        obj.matrix_world = body.matrix_world @ k.Matrix.Translation(at) @ k.Matrix.Rotation(math.radians(angle), 4, "Z")

    tail = [(0, -0.6), (1.6, -2.5), (3.1, -3.1), (2.5, -1.3), (2.1, 0), (2.5, 1.3), (3.1, 3.1), (1.6, 2.5), (0, 0.6), (-0.4, 0)]
    fin(k.curve_through([(*p, 0) for p in tail] + [(*tail[0], 0)], 60)[:-1, :2], (long / 2 - 0.35, 0, 0), 0, 26)
    back = [(-3.4, 0), (-2.2, 1.0), (0.2, 1.15), (2.6, 0.6), (3.6, 0), (0, -0.3)]
    fin(k.curve_through([(*p, 0) for p in back] + [(*back[0], 0)], 60)[:-1, :2], (0.2, 2.3, 0), 2, 34)
    fin(k.curve_through([(*(np.array(p) * (0.55, -0.7)), 0) for p in back] + [(*(np.array(back[0]) * (0.55, -0.7)), 0)], 60)[:-1, :2], (2.6, -1.75, 0), 8, 34)
    fin([(px * 1.15, py * 0.62) for px, py in _around(40, 1, 1)], (-3.9, -0.5, 1.12), -28, 24)
    for data, up in ((k.lump((0.33, 0.33, 0.16), material("#cdbd9c", rough=0.35, coat=0.4), rough=0.02, level=3), 0.92), (k.lump((0.17, 0.17, 0.12), material("#5a4a36", rough=0.3, coat=0.5), rough=0.02, level=3), 1.06)):
        eye = put(data, 0, 0, 0)
        eye.matrix_world = body.matrix_world @ k.Matrix.Translation((-long * 0.405, 0.5, up * 0.72))


# ---------------------------------------------------------------- vegetables


def greens(x, y, z, r=4.0, leaves=13, stalks=16, colour="#2c5a1e", stalk="#8fb35a", turn=0.0, squash=0.7, size=1.0):
    """Kangkung out of the wok: slack leaves, hollow stalks, everything shining."""
    a = math.radians(turn)
    c, s = math.cos(a), math.sin(a)
    pipe = material(stalk, rough=0.24, sss=0.3, sss_scale=0.15, coat=0.8, coat_rough=0.08, vary=(blend(stalk, "#3f6f24", 0.5), 0.8))
    for index in range(stalks):
        px, py = between(-0.7, 0.7) * r, between(-0.6, 0.6) * r * squash
        lie = turn + between(-28, 28)
        q = math.radians(lie)
        long = between(3.0, 6.0) * size
        sag = between(-0.8, 0.8) * size
        path = [(x + c * px - s * py + u * long * math.cos(q) - sag * math.sin(u * math.pi) * math.sin(q), y + s * px + c * py + u * long * math.sin(q) + sag * math.sin(u * math.pi) * math.cos(q), z + 0.35 + 0.075 * index + 0.2 * math.sin(u * 3 + index)) for u in np.linspace(-0.5, 0.5, 14)]
        put(k.tube(path, between(0.17, 0.27), pipe, 12))
    for index in range(leaves):
        px, py = between(-0.85, 0.7) * r, between(-0.8, 0.8) * r * squash
        leaf(between(4.0, 6.0) * size, between(1.5, 2.3) * size, pick([colour, blend(colour, "#4f8a2c", 0.45), blend(colour, "#0f2a0c", 0.35)]), x + c * px - s * py, y + s * px + c * py, z + 0.7 + 0.09 * index, turn + between(-70, 70) + (180 if k.rng.uniform() < 0.35 else 0), (between(-26, 26), between(-12, 10)), curl=between(-0.9, 0.5), fold=between(-0.4, 0.5), veins=7, wilt=0.42, rough=0.36, coat=0.45, quilt=0.35)


def lettuce(x, y, z, r=6.9, colour="#7fae3e"):
    """One leaf of it, frilled all the way round."""
    seed = between(-40, 40)
    frill = lambda a: 0.62 * math.sin(a * 15 + 2.2 * math.sin(a * 3 + seed)) + 0.38 * math.sin(a * 26 + seed)
    outline = []
    for a in np.linspace(0, TAU, 480, endpoint=False):
        q = r * (1 + 0.05 * k.fractal((math.cos(a) * 1.5 + seed, math.sin(a) * 1.5, 0), 1.0) + 0.02 * frill(a))
        outline.append((q * math.cos(a), q * math.sin(a)))
    lift = lambda px, py: 0.5 * max(0.0, (math.hypot(px, py) / r - 0.7) / 0.3) ** 1.3 * frill(math.atan2(py, px))
    paint = lambda px, py, t: tone(tone("#dfe6a4", colour, (t - 0.62) / 0.3), "#4f8a2c", max(0.0, 0.5 * frill(math.atan2(py, px))) * (t > 0.8))
    slab(put(k.sheet(outline, material("#ffffff", rough=0.38, sss=0.3, sss_scale=0.12, coat=0.35, paint=True), rings=30, lift=lift, paint=paint), x, y, z), 0.05)


def bokchoy(x, y, z, turn=0.0, size=1.0):
    """Half a small one: pale ribs gathered at the foot, dark leaves."""
    for index in range(5):
        side = index - 2
        angle = turn + side * 13 + between(-3, 3)
        q = math.radians(angle)
        n, cols = 40, 14
        t = np.linspace(0, 1, n)
        wide = np.interp(t, [0, 0.15, 0.5, 0.8, 1], [0.5, 0.95, 0.72, 0.42, 0.24]) * size
        verts, colours = [], []
        for i in range(n):
            for j in range(cols):
                v = 2 * j / (cols - 1) - 1
                verts.append((t[i] * 4.4 * size, v * wide[i], (0.5 * (1 - v * v) * (1 - 0.6 * t[i]) + 0.05 * math.cos(v * 11)) * size))
                colours.append(tone("#f1f3e2", "#b9d58a", t[i] * 0.95 + 0.12 * math.cos(v * 11)))
        put(k.mesh(verts, _grid(n, cols), material("#ffffff", rough=0.22, sss=0.35, sss_scale=0.2, coat=0.75, paint=True), paint=colours), x, y, z + 0.12 * (2 - abs(side)), angle)
        leaf(between(3.4, 4.2) * size, between(2.3, 2.9) * size, pick(["#2f6324", "#3a742b"]), x + 3.7 * size * math.cos(q), y + 3.7 * size * math.sin(q), z + 0.3 + 0.1 * (2 - abs(side)), angle, (between(-14, 14), between(-6, 8)), curl=between(-0.7, 0.3), fold=0.25, wilt=0.3, rough=0.34, coat=0.45, quilt=0.5)


def sprouts(places, z, size=1.0):
    """Bean sprouts."""
    stalk = material("#f2eede", rough=0.2, sss=0.6, sss_scale=0.15, coat=0.7)
    head = k.lump((0.3, 0.17, 0.16), material("#dcc56a", rough=0.35, coat=0.4), rough=0.08, level=3)
    paths = []
    for px, py in places:
        h = height(z, px, py)
        a, long, bend = between(0, TAU), between(2.0, 3.2) * size, between(-0.8, 0.8) * size
        t = np.linspace(0, 1, 10)
        path = np.column_stack([px + (t - 0.5) * long * math.cos(a) - bend * np.sin(t * math.pi) * math.sin(a), py + (t - 0.5) * long * math.sin(a) + bend * np.sin(t * math.pi) * math.cos(a), h + 0.2 + 0.25 * np.sin(t * math.pi) * between(-0.4, 1)])
        paths.append(path)
        put(head, *path[0], math.degrees(a) + 30, size=size)
    k.strands(paths, 0.115 * size, stalk)


def shreds(places, z, colour="#e2762a", length=2.4, r=0.09, turn=None, limp=0.35, rough=0.3, coat=0.5, spread=180):
    """Cut into matchsticks: carrot, cucumber, egg, ginger."""
    paths = []
    for px, py in places:
        h = height(z, px, py)
        a = math.radians(between(-spread / 2, spread / 2) + (turn or 0))
        long, bend = length * between(0.7, 1.15), limp * between(-1, 1)
        t = np.linspace(0, 1, 7)
        paths.append(np.column_stack([px + (t - 0.5) * long * math.cos(a) - bend * np.sin(t * math.pi) * math.sin(a), py + (t - 0.5) * long * math.sin(a) + bend * np.sin(t * math.pi) * math.cos(a), h + r + between(0, 0.35) + 0.12 * np.sin(t * 3 + px)]))
    k.strands(paths, r, material(colour, rough=rough, sss=0.3, sss_scale=0.12, coat=coat, vary=(blend(colour, "#ffffff", 0.22), 1.0)), res=2)


def shallots(places, z, colour="#9a5418"):
    """Sliced thin and fried until they are nearly too far gone."""
    kinds = []
    for index in range(9):
        r = between(0.32, 0.62)
        a = np.linspace(0, between(1.7, 4.6), 18)
        path = np.column_stack([r * np.cos(a), r * 0.8 * np.sin(a), 0.1 * np.sin(a * 2 + index)])
        kinds.append(k.tube(path, 0.075, material(pick([colour, blend(colour, "#e0a04a", 0.5), blend(colour, "#3a1604", 0.5)]), rough=0.36, coat=0.4), 7, flat=1.9))
    for index, (px, py) in enumerate(places):
        put(kinds[index % 9], px, py, height(z, px, py) + 0.16 + between(0, 0.25), between(0, 360), (between(-50, 50), between(-50, 50)), between(0.8, 1.2))


def onion(places, z, colour="#8a2f5c", r=1.3):
    """Rings and slivers of raw red onion."""
    for px, py in places:
        q = r * between(0.6, 1.0)
        a = np.linspace(0, TAU * (1 if k.rng.uniform() < 0.55 else between(0.35, 0.6)), 50)
        path = np.column_stack([q * np.cos(a), q * 0.9 * np.sin(a), 0.05 * np.sin(a * 3)])
        colours = [tone("#efe0e6", colour, 0.55 + 0.3 * math.sin(v * 2)) for v in a]
        put(k.tube(path, 0.12, material("#ffffff", rough=0.2, sss=0.5, sss_scale=0.15, coat=0.8, paint=True), 10, paint=colours, flat=1.5, caps=False), px, py, height(z, px, py) + 0.2, between(0, 360), (between(-12, 12), between(-12, 12)))


@k.whole
def tomato(x, y, z, turn=0.0, r=1.7, tip=(0, 0), colour="#c42a14"):
    """Cut across, wet, with its seeds."""
    n, rings = 130, 40
    lobes, o = 3 if r < 1.4 else 5, between(0, TAU)
    verts, colours = [(0, 0, 0.04)], [tone("#e8806a", colour, 0.3)]
    for i in range(1, rings + 1):
        top = i <= rings - 12
        t = i / (rings - 12) if top else 1.0
        for a in np.linspace(0, TAU, n, endpoint=False):
            slot = ((a - o) / TAU * lobes) % 1.0
            wall = math.exp(-((min(slot, 1 - slot) * t * 5.0) ** 2) * 4)
            pocket = top and 0.24 < t < 0.8 and wall < 0.4
            if top:
                verts.append((r * t * math.cos(a), r * t * math.sin(a), (-0.1 if pocket else 0.0) + 0.02 * k.fractal((t * 9, a * 6, r), 1.0)))
                colours.append(tone("#b4470f", "#8f1b08", 0.5 + k.fractal((t * 5, a * 4, 2), 1.0)) if pocket else tone("#dd5a3f", colour, 0.4 + 0.6 * t))
            else:
                fall = (i - (rings - 12)) / 12 * math.pi / 2
                verts.append((r * math.cos(fall) * math.cos(a), r * math.cos(fall) * math.sin(a), -r * 0.8 * math.sin(fall)))
                colours.append(tone(colour, "#8a1206", 0.35))
    faces = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)] + [tuple(v + 1 for v in f) for f in _grid(rings, n, True)]
    body = put(k.mesh(verts, faces, material("#ffffff", rough=0.12, sss=0.5, sss_scale=0.3, coat=0.95, paint=True), paint=colours), x, y, z + r * 0.72, turn, tip)
    seed = k.mesh(*k.sphere(2), material("#e8c987", rough=0.3, coat=0.7))
    for index in range(lobes * 5):
        a = o + (index // 5 + 0.5 + between(-0.26, 0.26)) * TAU / lobes
        q = r * between(0.34, 0.72)
        bean = put(seed, 0, 0, 0)
        bean.matrix_world = body.matrix_world @ k.Matrix.Translation((q * math.cos(a), q * math.sin(a), -0.03)) @ k.Matrix.Rotation(a, 4, "Z") @ k.Matrix.Diagonal((0.11, 0.075, 0.05, 1))


def beans(places, z, colour="#4a7c2c", length=3.2, r=0.3, turn=0.0, spread=40):
    """Long beans, cut into lengths."""
    mat = material(colour, rough=0.28, sss=0.2, sss_scale=0.15, coat=0.65, vary=(blend(colour, "#a8c86a", 0.5), 0.7), bump=("noise", 2.2, 0.04))
    for px, py in places:
        a = math.radians(turn + between(-spread, spread))
        long, bend = length * between(0.75, 1.15), between(-0.35, 0.35)
        path = [(px + u * long * math.cos(a) - bend * math.sin((u + 0.5) * math.pi) * math.sin(a), py + u * long * math.sin(a) + bend * math.sin((u + 0.5) * math.pi) * math.cos(a), height(z, px, py) + r + 0.1) for u in np.linspace(-0.5, 0.5, 12)]
        put(k.tube(path, r, mat, 14))


def dried_chillies(places, z, colour="#7c1206"):
    mat = material(colour, rough=0.22, coat=0.8, coat_rough=0.1, vary=("#3f0703", 1.0), bump=("noise", 2.2, 0.1))
    for px, py in places:
        t = np.linspace(0, 1, 18)
        long, bend = between(1.9, 3.1), between(-0.5, 0.5)
        r = np.interp(t, [0, 0.12, 0.45, 0.85, 1], [0.1, 0.34, 0.36, 0.16, 0.03])
        put(k.tube(np.column_stack([(t - 0.5) * long, bend * np.sin(t * math.pi), 0 * t]), r, mat, 12, flat=0.62), px, py, height(z, px, py) + 0.3, between(0, 360), (between(-14, 14), between(-14, 14)))


def mushrooms(places, z, colour="#a87f58", size=1.0):
    """Sliced top to bottom, so each one still has its outline."""
    half = [(0, -1.35), (0.34, -1.3), (0.33, -0.2), (0.6, -0.1), (1.35, -0.3), (1.5, 0.15), (1.1, 0.85), (0.4, 1.15), (0, 1.2)]
    whole = half + [(-px, py) for px, py in half[::-1][1:-1]]
    outline = k.curve_through([(*p, 0) for p in whole] + [(*whole[0], 0)], 90)[:-1, :2] * size
    for px, py in places:
        seed = between(-40, 40)
        data = k.sheet(outline, material("#ffffff", rough=0.3, sss=0.35, sss_scale=0.2, coat=0.6, paint=True), rings=12, lift=lambda x, y: 0.12 * k.fractal((x + seed, y, 0), 0.8), paint=lambda x, y, t: tone(tone("#e8d8bd", "#cfb68e", 0.5 + k.fractal((x * 2 + seed, y * 2, 0), 1.0)), blend(colour, "#4a2c14", 0.35), (t - 0.8) / 0.14 if y > -0.4 else (t - 0.9) / 0.1))
        slab(put(data, px, py, height(z, px, py) + 0.42, between(0, 360), (between(-7, 7), between(-7, 7)), between(0.85, 1.12)), 0.24)


# ---------------------------------------------------------------- cubes, cakes and dough


def cubes(places, z, size=1.15, colour="#f4ecd8", rough=0.28, coat=0.5, sss=0.5, second=None, soft=0.32, bump=None, tilt=7):
    """Tofu, paneer, jelly, ketupat: cut square, with corners that have given a little."""
    mat = material(colour, rough=rough, sss=sss, sss_scale=0.4, coat=coat, vary=(second, 0.8) if second else None, bump=bump)
    verts, faces = k.sphere(5)
    kinds = []
    for _ in range(5):
        o = k.rng.uniform(-30, 30, 3)
        out = []
        for v in verts:
            p = np.sign(v) * np.abs(v) ** soft
            p = p / max(np.abs(p).max(), 1e-6) * (0.8 + 0.2 * np.abs(v).max())
            out.append(p * size * (1 + 0.035 * k.fractal(v * 1.2 + o, 1.0)) * np.array([1, 1, 0.82]))
        kinds.append(k.mesh(out, faces, mat))
    for index, (px, py) in enumerate(places):
        put(kinds[index % 5], px, py, height(z, px, py) + size * 0.7, between(0, 90), (between(-tilt, tilt), between(-tilt, tilt)), between(0.9, 1.08))


def dumpling(x, y, z, r=2.5, pleats=17, turn=None, colour="#f2e9d6", twist=1.5, knot=True):
    """Pleated and turned shut at the top."""
    rows, cols = 66, pleats * 12
    turn = between(0, 360) if turn is None else turn
    verts = []
    for i in range(rows):
        t = i / (rows - 1)
        q = np.interp(t, [0, 0.16, 0.34, 0.55, 0.78, 0.9, 1], [0.7, 0.98, 1.0, 0.82, 0.42, 0.17, 0.0]) * r
        h = np.interp(t, [0, 0.16, 0.34, 0.55, 0.78, 0.9, 1], [0.0, 0.16, 0.46, 0.78, 0.98, 1.05, 1.0]) * r * 0.95
        fold = np.interp(t, [0, 0.3, 0.52, 0.86, 1], [0, 0.0, 0.05, 0.15, 0.0]) * r
        for a in np.linspace(0, TAU, cols, endpoint=False):
            wave = a * pleats + twist * t * 3.2 * math.pi
            saw = ((wave / TAU) % 1.0) ** 0.65
            bump = fold * (saw - 0.5) * 0.75
            slack = 0.035 * r * k.fractal((math.cos(a) + x, math.sin(a) + y, t * 2), 1.2) * (1 - t)
            verts.append(((q + bump + slack) * math.cos(a), (q + bump + slack) * math.sin(a), max(0.0, h + bump * 0.35)))
    put(k.mesh(verts, _grid(rows, cols, True), material(colour, rough=0.34, sss=0.6, sss_scale=0.5, coat=0.3, coat_rough=0.2, vary=(blend(colour, "#d8c49a", 0.45), 0.5))), x, y, z, turn)
    if knot:
        put(k.lump((0.34, 0.3, 0.3), material(colour, rough=0.4, sss=0.5), rough=0.25, scale=1.6, level=3), x, y, z + r * 0.98)


def siumai(x, y, z, r=1.95):
    """Open at the top: the wrapper stands up in a frill round the filling."""
    rows, cols = 26, 160
    seed = between(-40, 40)
    verts, colours = [], []
    for i in range(rows):
        t = i / (rows - 1)
        for a in np.linspace(0, TAU, cols, endpoint=False):
            frill = 0.17 * t**1.6 * math.sin(a * 13 + 2 * math.sin(a * 3 + seed)) + 0.08 * t * math.sin(a * 5 + seed)
            q = r * (0.9 + 0.12 * math.sin(t * math.pi) + 0.05 * t) + frill
            verts.append((q * math.cos(a), q * math.sin(a), 2.5 * t + 0.14 * t * math.sin(a * 7 + seed)))
            colours.append(tone("#ecca62", "#d99f2c", 0.35 + 0.8 * k.fractal((math.cos(a) * 2 + seed, math.sin(a) * 2, t), 1.0)))
    slab(put(k.mesh(verts, _grid(rows, cols, True), material("#ffffff", rough=0.36, sss=0.45, sss_scale=0.15, coat=0.35, paint=True), paint=colours), x, y, z), 0.08)
    put(k.lump((r * 0.98, r * 0.98, 1.0), material("#d3a888", rough=0.3, sss=0.4, sss_scale=0.3, coat=0.6, vary=("#b98466", 1.1), spots=("#f0dcc4", 2.0, 0.6, 0.68), bump=[("noise", 3.4, 0.14), ("cells", 3.0, 0.06)]), rough=0.16, scale=1.6), x, y, z + 1.95)
    roe = k.mesh(*k.sphere(3), material("#ee5a12", rough=0.08, sss=0.6, sss_scale=0.1, coat=1.0))
    for px, py in k.spread(15, 0.62):
        put(roe, x + px, y + py, z + 2.93 - 0.2 * math.hypot(px, py), size=0.145)


@k.fixed
def steamer(r=10.4, h=3.6, liner=True):
    """Bamboo, bound with a strip of itself. Returns the height of its floor."""
    k.rim(r, h)
    wood = material("#c99a58", rough=0.5, coat=0.12, vary=("#a87638", 0.5), stretch=(0.4, 0.4, 5.0), bump=("noise", 1.2, 0.03))
    inner = [(r - 0.75, 0.8), (r - 0.75, h - 0.12), (r - 0.66, h)]
    outer = [(r - 0.08, h), (r, h - 0.1), (r, 0.0)]
    put(k.lathe(np.array(inner + outer), wood, 220, wobble=0.0015))
    put(k.lathe(np.array([(r - 0.72, h * 0.62), (r - 0.4, h * 0.66), (r - 0.4, h * 0.95), (r - 0.72, h * 0.99)]), material("#b98a48", rough=0.5, coat=0.12, vary=("#94652c", 0.8)), 200))
    slat = material("#d2a868", rough=0.55, vary=("#b08444", 0.35), stretch=(0.25, 3.0, 1.0), bump=("noise", 1.5, 0.03))
    inside = r - 0.8
    for index in range(13):
        py = -inside + (index + 0.5) * 2 * inside / 13
        half = math.sqrt(max(0.0, inside**2 - py**2))
        n = 8
        verts = [(sx * half, py + w * math.cos(a) * 0.62, 0.7 + 0.16 * math.sin(a)) for sx in (-1, 1) for a in np.linspace(0, TAU, n, endpoint=False) for w in (1,)]
        put(k.mesh(verts, [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)], slat))
    if liner:
        seed = between(-40, 40)
        paper = material("#f3efe4", rough=0.75, sss=0.2, sss_scale=0.1, vary=("#e6dfcc", 0.6))
        put(k.sheet(_around(160, inside * 0.95, inside * 0.95), paper, rings=30, lift=lambda px, py: 0.95 + 0.1 * k.fractal((px * 0.3 + seed, py * 0.3, 0), 1.0) + max(0.0, math.hypot(px, py) - inside * 0.86) * 0.35), 0, 0, 0)
    return 1.05


# ---------------------------------------------------------------- noodles that are flat, and things rolled


def ribbons(r, h=1.6, z=0.42, colour="#efe4cc", wide=0.62, thin=0.085, count=120, x=0.0, y=0.0, squash=1.0, length=20, second=None, rough=0.24, coat=0.75):
    """Flat noodles, slithering over each other."""
    mat = material(colour, rough=rough, sss=0.35, sss_scale=0.15, coat=coat, coat_rough=0.1, vary=(second or blend(colour, "#8a4a14", 0.25), 0.4))
    for index in range(count):
        level = index / max(1, count - 1)
        q, a = r * math.sqrt(k.rng.uniform()) * 0.86, k.rng.uniform(0, TAU)
        p, head, bend = np.array([q * math.cos(a), q * math.sin(a)]), k.rng.uniform(0, TAU), 0.0
        spine = []
        for _ in range(length):
            spine.append(p.copy())
            bend = 0.8 * bend + k.rng.normal(0, 0.11)
            if math.hypot(*p) > 0.75 * r:
                head += 0.55 * math.sin(math.atan2(-p[1], -p[0]) - head)
            head += bend
            p = p + 0.42 * np.array([math.cos(head), math.sin(head)])
            if math.hypot(*p) > r:
                p *= r / math.hypot(*p)
        line = k.curve_through(np.column_stack([spine, np.zeros(length)]), 46)
        along = np.gradient(line, axis=0)
        side = np.column_stack([-along[:, 1], along[:, 0], np.zeros(len(line))])
        side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9
        t = np.linspace(0, 1, len(line))
        roll = 0.42 * np.sin(t * between(2, 6) + between(0, 6)) + between(-0.16, 0.16)
        dome = np.clip(1 - (np.hypot(line[:, 0], line[:, 1]) / (r * 1.03)) ** 2, 0, 1)
        lift = 0.12 + h * dome * (0.2 + 0.8 * level) + 0.14 * np.sin(t * 9 + index) - 0.3 * (np.exp(-t * 14) + np.exp(-(1 - t) * 14))
        verts = []
        for i in range(len(line)):
            for v in (-1, -0.5, 0, 0.5, 1):
                c, s = math.cos(roll[i]), math.sin(roll[i])
                verts.append((line[i, 0] + side[i, 0] * v * wide / 2 * c + x, (line[i, 1] + side[i, 1] * v * wide / 2 * c) * squash + y, z + lift[i] + v * wide / 2 * s * 0.8 + 0.02 * math.cos(v * 3)))
        slab(put(k.mesh(verts, _grid(len(line), 5), mat)), thin)
    put(k.lump((r * 0.8, r * 0.8 * squash, h * 0.42), material(blend(colour, "#4a2408", 0.55), rough=0.6), rough=0.05, flat=0.02), x, y, z)


def rolls(places, z, r=1.25, length=9.0, colour="#c5842e", dark="#7d3f0c", ends="#d9b06a", filling=None, blister=1.0, paint=None, coat=0.35, rough=0.4, sss=0.1):
    """Something wrapped: spring rolls, lumpia, sausages. `places` are `(x, y, turn)`."""
    for px, py, turn in places:
        seed = between(-40, 40)
        rows, cols = 90, 46
        verts, colours = [], []
        for i in range(rows):
            u = i / (rows - 1) * 2 - 1
            body = r * (1 - abs(u) ** 16 * 0.22)
            for a in np.linspace(0, TAU, cols, endpoint=False):
                big = k.fractal((u * length * 0.25 + seed, math.cos(a), math.sin(a)), 1.1)
                fine = k.fractal((u * length * 1.6 + seed, math.cos(a) * 3, math.sin(a) * 3), 1.0)
                q = body * (1 + 0.05 * big + 0.045 * blister * max(0.0, fine))
                verts.append((u * length / 2, q * math.cos(a), q * math.sin(a) * 0.94))
                if paint:
                    colours.append(paint(u, a, big, fine))
                else:
                    seam = math.exp(-(((a - 1.9 + 0.4 * u) / 0.07) ** 2))
                    colours.append(tone(tone(blend(colour, "#f0c070", 0.45), colour, 0.55 + 0.9 * big), dark, 0.75 * max(0.0, fine) * blister + 0.4 * seam))
        body = put(k.mesh(verts, _grid(rows, cols, True), material("#ffffff", rough=rough, coat=coat, coat_rough=0.18, sss=sss, sss_scale=0.25, paint=True, bump=[("cells", 5.0, 0.03 * blister), ("noise", 6.0, 0.03)]), paint=colours), px, py, height(z, px, py) + r * 0.96, turn)
        for side in (-1, 1):
            cap = put(k.lump((0.3, r * 0.86, r * 0.82), material(ends, rough=0.5, coat=0.2, vary=(filling or dark, 1.1), bump=("noise", 3.0, 0.1)), rough=0.12, level=4), 0, 0, 0)
            cap.matrix_world = body.matrix_world @ k.Matrix.Translation((side * (length / 2 - 0.18), 0, 0))


def summer_rolls(places, z, r=1.5, length=9.2):
    """Rice paper: prawn showing pink through one side of it and herbs through the other."""
    def paint(u, a, big, fine):
        base = tone("#f1ede2", "#e2dcc9", 0.5 + big)
        top = math.sin(a)
        if top > -0.1:
            across = math.cos(a)
            pink = math.exp(-(((across - 0.15) / 0.42) ** 2)) * (0.5 + 0.5 * math.cos((u * 2.6 + 0.2) * math.pi * 1.15)) ** 0.6
            band = 0.5 + 0.5 * math.cos(u * 34)
            base = tone(base, tone("#f0a27e", "#e0683a", band), 0.85 * pink)
            green = math.exp(-(((across + 0.62) / 0.2) ** 2)) * max(0.0, 0.6 + 1.4 * big)
            base = tone(base, "#6f9c4a", 0.8 * green)
        return base

    rolls(places, z, r, length, ends="#e6e0cf", filling="#7da35a", blister=0.15, paint=paint, coat=0.9, rough=0.16, sss=0.5)


def rice_cakes(places, z, r=0.82, length=5.2, colour="#d23a12", sauce="#a81f06"):
    """Tteok, turning over in their sauce."""
    mat = material(colour, rough=0.16, sss=0.35, sss_scale=0.3, coat=1.0, coat_rough=0.05, vary=(blend(colour, "#f08a4c", 0.55), 0.5), spots=(sauce, 0.9, 0.55, 0.7))
    for px, py, turn in places:
        t = np.linspace(0, 1, 40)
        q = r * (1 - np.abs(2 * t - 1) ** 14 * 0.45)
        bend = between(-0.3, 0.3)
        put(k.tube(np.column_stack([(t - 0.5) * length, bend * np.sin(t * math.pi), 0 * t]), q, mat, 28), px, py, height(z, px, py) + r, turn, (0, between(-5, 5)))


def gimbap(x, y, z, r=2.3, turn=0.0, tip=(0, 0), fillings=("#e6b422", "#d9621e", "#5f8a34", "#f0d06a", "#b98a6a")):
    """One slice of the roll, flat on the plate."""
    outer = np.linspace(0, TAU, 120)
    put(k.tube(np.column_stack([r * np.cos(outer), r * np.sin(outer), 0 * outer + 0.75]), 0.13, material("#16201a", rough=0.4, coat=0.4, bump=("noise", 6.0, 0.03)), 10, flat=6.0, caps=False), x, y, z, turn, tip)
    put(k.sheet(_around(80, r * 0.98, r * 0.98), material("#f3eee0", rough=0.5, sss=0.4), rings=6), x, y, z + 1.0, turn, tip)
    grain = _grain(material("#fbf8ee", rough=0.34, sss=0.5, sss_scale=0.15, coat=0.35), 0.34)
    a = math.radians(turn)
    for px, py in k.spread(150, r * 0.93, tries=3):
        if math.hypot(px, py) < r * 0.42 and k.rng.uniform() < 0.85:
            continue
        put(grain, x + px, y + py, z + 1.08 + between(0, 0.1), between(0, 360), (between(-30, 30), between(-30, 30)))
    for index, colour in enumerate(fillings):
        q, b = (0.0, 0.0) if index == 0 else (r * 0.42, a + (index - 1) * TAU / (len(fillings) - 1))
        verts, faces = k.sphere(4)
        box = []
        for v in verts:
            p = np.sign(v) * np.abs(v) ** 0.45
            box.append(p / max(np.abs(p).max(), 1e-6) * (0.55, 0.42, 0.62))
        put(k.mesh(box, faces, material(colour, rough=0.28, sss=0.35, sss_scale=0.15, coat=0.6, vary=(blend(colour, "#ffffff", 0.25), 1.2), bump=("noise", 3.0, 0.05))), x + q * math.cos(b), y + q * math.sin(b), z + 0.68, between(0, 180))


def nigiri(x, y, z, turn=0.0, colour="#ee7440", fat="#f9d9c2", long=7.4, wide=3.1):
    """Salmon over rice, with the grain of the fish running across it."""
    rice(long * 0.44, wide * 0.46, h=1.7, x=x, y=y, z=z, turn=turn, cover=2.6, stray=0.0)
    seed = between(-40, 40)

    def paint(px, py, t):
        wave = math.sin((px * 1.15 + abs(py) * 0.9 + 0.35 * k.fractal((px * 0.6 + seed, py, 0), 1.0)) * 3.4)
        return tone(tone(colour, blend(colour, "#c8400f", 0.4), 0.5 + k.fractal((px + seed, py, 1), 0.7)), fat, (wave - 0.72) / 0.22)

    outline = _around(150, long / 2, wide / 2, 3.4, 0.05, seed)
    data = k.sheet(outline, material("#ffffff", rough=0.14, sss=0.5, sss_scale=0.35, coat=0.9, coat_rough=0.06, paint=True), rings=36, lift=lambda px, py: 1.95 - 0.055 * px * px - 0.2 * py * py + 0.05 * k.fractal((px + seed, py, 2), 1.0), paint=paint)
    slab(put(data, x, y, z, turn), 0.34)


def bonito(places, z, colour="#c58a68"):
    """Shavings so thin that they move."""
    mat = material(colour, rough=0.5, sss=0.4, sss_scale=0.1, coat=0.1, vary=("#e8c4a4", 1.0), alpha=0.86)
    for px, py in places:
        seed = between(-40, 40)
        w, h = between(0.8, 1.7), between(0.35, 0.7)
        data = k.sheet(_around(40, w, h, 2.4, 0.3, seed), mat, rings=8, lift=lambda x, y: 0.55 * math.sin(x * 1.6 + seed) + 0.25 * k.fractal((x + seed, y, 0), 1.0))
        put(data, px, py, height(z, px, py) + between(0.3, 0.9), between(0, 360), (between(-34, 34), between(-34, 34)))


def drizzle(points, z, colour, r=0.17, second=None):
    """Sauce out of a bottle, in one go."""
    path = k.curve_through([(px, py, height(z, px, py) + r * 0.7) for px, py in points], len(points) * 14)
    ends = np.sqrt(np.clip(np.minimum(np.arange(len(path)), np.arange(len(path))[::-1]) / 9, 0.02, 1))
    size = [r * (1 + 0.25 * k.fractal((i * 0.12, r * 9, 0), 1.0)) * end for i, end in enumerate(ends)]
    put(k.tube(path, size, material(colour, rough=0.14, sss=0.25, sss_scale=0.15, coat=0.9, vary=(second, 1.0) if second else None), 14, flat=0.62))


# ---------------------------------------------------------------- bread


def flatbread(x, y, z, r=8.6, kind="roti", turn=0.0, squash=1.0, colour=None, cut=0, gap=0.3, flecks=None):
    """
    Off a griddle. Roti canai is one long sheet folded in on itself, so it keeps
    the swirl; naan is blown up by the oven and blisters.
    """
    colour = colour or {"roti": "#dfb06a", "naan": "#e6c48a", "pancake": "#d99a48", "crepe": "#d8963c", "chapati": "#d8b27a", "scallion": "#dca651"}[kind]
    n, rings = 300, 150
    o = k.rng.uniform(-40, 40, 3)
    verts, colours = [(0, 0, 0.6)], [np.array(linear(colour))]
    burnt = blend(colour, "#4a1c05", 0.75)
    for i in range(1, rings + 1):
        t = i / rings
        for j, a in enumerate(np.linspace(0, TAU, n, endpoint=False)):
            edge = 1 + 0.045 * k.fractal((math.cos(a) * 1.4 + o[0], math.sin(a) * 1.4 + o[1], 0), 1.0) + 0.012 * k.fractal((math.cos(a) * 7 + o[0], math.sin(a) * 7, 0), 1.0)
            px, py = r * t * edge * math.cos(a), r * t * edge * math.sin(a) * squash
            big = k.fractal((px * 0.28 + o[0], py * 0.28 + o[1], 0), 1.0)
            mid = k.fractal((px * 0.75 + o[1], py * 0.75 + o[2], 1), 1.0)
            fine = k.fractal((px * 2.6 + o[2], py * 2.6, 2), 1.0)
            drop = (1 - t**7)
            if kind == "roti":
                coil = ((a / TAU + t * 3.4 + 0.12 * big) % 1.0)
                step = 0.2 * (1 - coil) * (0.35 + 0.65 * t)
                zed = 0.34 * drop + step + 0.16 * mid + 0.06 * fine
                heat = 1.15 * (mid + 0.22) + 0.75 * fine + 0.42 * (1 - coil) - 0.3
            elif kind == "naan":
                blister = max(0.0, k.fractal((px * 0.42 + o[1], py * 0.42 + o[2], 1), 1.0, 2) - 0.02)
                zed = 0.6 * drop + 1.05 * blister + 0.05 * mid + 0.03 * fine
                heat = 2.3 * max(0.0, blister - 0.1) + 0.3 * fine - 0.05
            elif kind == "scallion":
                coil = (a / TAU + t * 4.6 + 0.1 * big) % 1.0
                zed = 0.42 * drop + 0.1 * (1 - coil) + 0.12 * mid + 0.05 * fine
                heat = 1.5 * mid + 0.7 * fine + 0.3 * (1 - coil) - 0.06 + (0.3 if t > 0.94 else 0)
            elif kind == "crepe":
                zed = 0.18 * drop + 0.05 * mid
                heat = 0.55 * mid + 0.3 * fine + 0.55 * max(0.0, t - 0.7) / 0.3
            else:
                zed = 0.5 * drop + 0.1 * mid + 0.05 * fine
                heat = 1.1 * mid + 0.4 * fine + (0.25 if t > 0.93 else 0)
            shade = tone(tone(blend(colour, "#fbe9c4", 0.45), colour, 0.55 + 0.8 * big + 0.5 * heat), burnt, max(0.0, heat - 0.2) * 1.05)
            if flecks:
                shade = tone(shade, flecks, (k.fractal((px * 1.9 + o[1], py * 1.9 + o[0], 5), 1.0, 2) - 0.34) / 0.06)
            if cut:
                middle = (j * cut // n + 0.5) * TAU / cut
                px, py = px + gap * math.cos(middle), py + gap * math.sin(middle) * squash
            verts.append((px, py, max(0.03, zed)))
            colours.append(shade)
    faces = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)] + [tuple(v + 1 for v in f) for f in _grid(rings, n, True)]
    if cut:
        slice_of = lambda v: (v - 1) % n * cut // n
        faces = [face for face in faces if 0 not in face and len({slice_of(v) for v in face}) == 1]
    put(k.mesh(verts, faces, material("#ffffff", rough=0.46, sss=0.12, sss_scale=0.3, coat=0.28 if kind in ("roti", "naan") else 0.15, coat_rough=0.3, paint=True, bump=("noise", 5.0, 0.04)), paint=colours), x, y, z, turn)


def dosa(x, y, z, turn=0.0, long=25.0, r=2.5, colour="#d08a30"):
    """Rolled up, crisp as paper, and longer than the plate."""

    def paint(u, a, big, fine):
        ring = 0.5 + 0.5 * math.sin(u * 46 + 3 * big + a * 0.7)
        return tone(tone(blend(colour, "#f6d08a", 0.6), colour, 0.35 + 0.35 * ring + 0.9 * big), "#7a370a", 0.55 * max(0.0, fine) + 0.35 * max(0.0, big))

    rolls([(x, y, turn)], z, r, long, ends="#b8782c", filling="#e0c070", blister=0.35, paint=paint, coat=0.3, rough=0.42)


def puffed(x, y, z, r=5.2, colour="#d18f3a", squash=0.9, turn=0.0):
    """Puri, bhature: a balloon of fried dough."""
    def paint(v, push):
        return tone(tone(blend(colour, "#f6d596", 0.55), colour, 0.5 + 1.6 * push), "#8a430c", 1.7 * max(0.0, k.fractal(v * 2.8 + 4, 1.0)) + 0.7 * max(0.0, 0.25 - v[2]))
    put(k.lump((r, r * squash, r * 0.48), material("#ffffff", rough=0.36, coat=0.4, coat_rough=0.2, paint=True, bump=[("cells", 1.6, 0.06), ("noise", 5.0, 0.03)]), rough=0.1, scale=0.9, flat=0.35, paint=paint, level=6), x, y, z + r * 0.18, turn)


def bun(x, y, z, r=4.6, colour="#c67c2e", crust=None, seeds=None, squash=1.0, turn=0.0, high=0.66):
    """A soft roll. `crust="sugar"` is the cracked top of a pineapple bun."""
    cells = k.rng.uniform(-1, 1, (150, 3))
    cells /= np.linalg.norm(cells, axis=1, keepdims=True)

    def crack(v):
        d = np.sort(np.linalg.norm(cells - v, axis=1))[:2]
        return math.exp(-(((d[1] - d[0]) / 0.045) ** 2))

    def paint(v, push):
        lit = tone(blend(colour, "#f2c070", 0.6), colour, 0.35 + 0.9 * max(0.0, v[2]) + 0.5 * push)
        if crust == "sugar" and v[2] > 0.05:
            lit = tone(tone("#e9b04a", "#d0852a", 0.5 + 1.2 * k.fractal(v * 1.6, 1.0)), "#f6e0a6", crack(v) * 0.9)
        return tone(lit, "#e9c68c", (0.12 - v[2]) / 0.2)

    data = k.lump((r, r * squash, r * high), material("#ffffff", rough=0.32 if not crust else 0.5, coat=0.55 if not crust else 0.15, coat_rough=0.2, sss=0.08, paint=True, bump=("noise", 5.0, 0.012)), rough=0.05, scale=0.8, flat=0.3, level=6, paint=paint)
    if crust == "sugar":
        for vert in data.vertices:
            v = np.array(vert.co) / np.array([r, r * squash, r * high])
            if v[2] > 0.05:
                vert.co *= 1.012 - 0.035 * crack(v / (np.linalg.norm(v) + 1e-9))
    put(data, x, y, z + r * high * 0.32, turn)
    if seeds:
        seed = k.mesh(*k.sphere(2), material(seeds, rough=0.4, coat=0.3))
        for px, py in k.spread(56, 0.72):
            put(seed, x + px * r, y + py * r * squash, z + r * high * (0.32 + math.sqrt(max(0.0, 1 - px * px - py * py))) + 0.02, between(0, 360), size=(0.19, 0.11, 0.06))


def loaf(x, y, z, turn=0.0, long=22.0, r=3.4, colour="#b8691e", gap=0.0):
    """A short baguette, slashed. `gap` opens it along one side for a filling."""
    seed = between(-40, 40)
    rows, cols = 150, 60
    verts, colours = [], []
    for i in range(rows):
        u = i / (rows - 1) * 2 - 1
        q = r * (1 - abs(u) ** 5) ** 0.5
        for a in np.linspace(0, TAU, cols, endpoint=False):
            cut = 0.0
            if math.sin(a) > 0.2:
                for c in (-0.56, -0.19, 0.18, 0.55):
                    lane = u - c + 0.16 * math.cos(a)
                    cut = max(cut, math.exp(-((lane / 0.045) ** 2)) * min(1.0, (math.sin(a) - 0.2) * 3))
            big = k.fractal((u * 4 + seed, math.cos(a), math.sin(a)), 1.0)
            fine = k.fractal((u * 24 + seed, math.cos(a) * 5, math.sin(a) * 5), 1.0)
            verts.append((u * long / 2, q * math.cos(a), q * math.sin(a) * 0.72 * (1 + 0.04 * big) - 0.34 * cut))
            colours.append(tone(tone(tone(blend(colour, "#eeb45e", 0.6), colour, 0.6 + 0.8 * big), "#5f2806", 0.8 * max(0.0, fine) + 0.35 * abs(u) ** 6), "#f3dcae", cut * 0.92))
    a = math.radians(turn)
    off = gap / 2
    put(k.mesh(verts, _grid(rows, cols, True), material("#ffffff", rough=0.42, coat=0.25, coat_rough=0.3, paint=True, bump=[("noise", 4.0, 0.05), ("cells", 6.0, 0.02)]), paint=colours), x - off * math.sin(a), y + off * math.cos(a), z + r * 0.7, turn, (-14 if gap else 0, 0))
    if gap:
        lower = [(vx, vy * 0.96, max(-0.72 * r, min(vz, -0.12 * r))) for vx, vy, vz in verts]
        put(k.mesh(lower, _grid(rows, cols, True), material("#ffffff", rough=0.55, sss=0.15, paint=True, bump=[("noise", 3.0, 0.1), ("cells", 3.0, 0.08)]), paint=[tone("#f6e6c4", "#e4c48c", 0.5 + k.fractal((vx * 0.8 + seed, vy, 0), 1.0)) if vz > -0.13 * r else tone(colour, "#7a3a0c", 0.3) for vx, vy, vz in lower]), x + off * math.sin(a), y - off * math.cos(a), z + r * 0.72, turn)


def slab_of(x, y, z, w, l, h, colour, crust=None, turn=0.0, rough=0.5, coat=0.1, layers=None, tip=(0, 0), soft=0.05, bump=("noise", 3.0, 0.05), vary=None):
    """A cut block: toast, cake, kuih. `layers` colour it from the bottom up."""
    verts, colours, faces = [], [], []
    seed = between(-40, 40)
    outline = _around(120, w / 2, l / 2, 9.0, 0.02, seed)
    levels = np.concatenate([[0], np.linspace(0.02, 0.96, 22), [1.0]])
    for level in levels:
        inset = 1 - soft * (1 if level in (0, 1) else 0)
        for px, py in outline:
            verts.append((px * inset, py * inset, level * h))
            if layers:
                colours.append(tone(layers[min(len(layers) - 1, int(level * len(layers)))], layers[min(len(layers) - 1, int(level * len(layers)))], 0))
            else:
                colours.append(np.array(linear(crust or colour)))
    faces += _grid(len(levels), 120, True)
    base = len(verts)
    rings = 26
    for ring in range(rings, 0, -1):
        t = ring / rings * (1 - soft)
        for px, py in outline:
            big = k.fractal((px * t * 0.4 + seed, py * t * 0.4, 0), 1.0)
            fine = k.fractal((px * t * 2.4 + seed, py * t * 2.4, 1), 1.0)
            verts.append((px * t, py * t, h + 0.03 * fine))
            top = layers[-1] if layers else colour
            shade = tone(blend(top, "#ffffff", 0.12), blend(top, "#3a1604", 0.3), 0.4 + 0.7 * big + 0.4 * fine)
            colours.append(tone(shade, crust, (t - 0.9) / 0.05) if crust else shade)
    faces += [tuple(v + base for v in f) for f in _grid(rings, 120, True)]
    faces.append(tuple(range(base + (rings - 1) * 120, base + rings * 120)))
    return put(k.mesh(verts, faces, material("#ffffff", rough=rough, coat=coat, sss=0.15, sss_scale=0.2, paint=True, bump=bump), paint=colours), x, y, z, turn, tip)


# ---------------------------------------------------------------- from a shell


def crab(x, y, z, turn=0.0, size=1.0, colour="#d2451a", dark="#8a1d06"):
    """Whole, in its shell."""
    root = k.Matrix.Translation((x, y, z)) @ k.Matrix.Rotation(math.radians(turn), 4, "Z") @ k.Matrix.Diagonal((size, size, size, 1))
    shell = material("#ffffff", rough=0.2, coat=0.9, coat_rough=0.08, paint=True, bump=[("cells", 2.2, 0.06), ("noise", 3.0, 0.05)])

    def paint(v, push):
        return tone(tone(blend(colour, "#f08a4a", 0.45), colour, 0.5 + 1.8 * push), dark, 0.9 * max(0.0, k.fractal(v * 3.2 + 3, 1.0)) + 0.4 * max(0.0, -v[1]))

    def part(data, at, angle=0.0, tip=0.0):
        obj = put(data, 0, 0, 0)
        obj.matrix_world = root @ k.Matrix.Translation(at) @ k.Matrix.Rotation(math.radians(angle), 4, "Z") @ k.Matrix.Rotation(math.radians(tip), 4, "Y")

    verts, faces = k.sphere(6)
    body, tones = [], []
    o = k.rng.uniform(-30, 30, 3)
    for v in verts:
        a = math.atan2(v[1], v[0])
        rim = 1 + 0.1 * abs(math.cos(a)) ** 6 + (0.035 * math.cos(a * 30) if v[1] > 0.05 else 0)
        push = 0.1 * k.fractal(v * 1.5 + o, 1.0)
        body.append((v[0] * 5.0 * rim, v[1] * (3.5 if v[1] > 0 else 2.9) * rim, v[2] * 1.7 * (1 + push) + 0.25 * math.exp(-((v[0] / 0.16) ** 2)) * max(0, v[2])))
        tones.append(paint(v, push))
    part(k.mesh(body, faces, shell, paint=tones), (0, 0, 1.7))
    for side in (-1, 1):
        for index in range(4):
            base = np.array([side * (3.7 - 0.45 * index), -0.6 - 0.95 * index, 1.35])
            a = math.radians((-8 - 21 * index) if side > 0 else (188 + 21 * index))
            out = np.array([math.cos(a), math.sin(a), 0])
            down = np.array([0.0, -1.0, 0.0])
            reach = 4.1 - 0.35 * index
            joints = [base, base + out * reach + (0, 0, 0.9), base + out * (reach + 2.2) + down * (1.7 + 0.2 * index) + (0, 0, 0.1), base + out * (reach + 2.7) + down * (4.1 - 0.3 * index) + (0, 0, -1.0)]
            path = k.curve_through(joints, 44)
            t = np.linspace(0, 1, 44)
            r = np.interp(t, [0, 0.12, 0.33, 0.37, 0.62, 0.67, 1], [0.5, 0.72, 0.5, 0.52, 0.36, 0.34, 0.06])
            part(k.tube(path, r, shell, 16, paint=[tone(colour, dark, 0.2 + 0.9 * abs(q - 0.5) ** 1.5 + 0.35 * k.fractal((q * 6, index, side), 1.0)) for q in t], flat=0.8), (0, 0, 0))
        arm = k.curve_through([(side * 3.4, 1.7, 1.5), (side * 6.2, 2.6, 1.9), (side * 6.7, 4.6, 1.7)], 30)
        part(k.tube(arm, np.interp(np.linspace(0, 1, 30), [0, 0.45, 0.5, 1], [0.7, 0.95, 0.75, 0.9]), shell, 20, paint=[tone(colour, dark, 0.35 + 0.5 * k.fractal((i * 0.2, side, 0), 1.0)) for i in range(30)]), (0, 0, 0))
        part(k.lump((1.55, 2.5, 1.25), shell, rough=0.12, scale=1.0, paint=paint, level=5), (side * 6.5, 6.7, 1.7), side * 12)
        for lean, wide in ((-1, 0.62), (1, 0.42)):
            pincer = k.curve_through([(side * 6.3 + lean * 0.75, 8.3, 1.7), (side * 6.2 + lean * 1.15, 9.9, 1.6), (side * 5.7 + lean * 0.25, 11.5, 1.4)], 26)
            part(k.tube(pincer, np.interp(np.linspace(0, 1, 26), [0, 0.4, 1], [wide * 1.25, wide, 0.07]), shell, 16, paint=[tone(colour, "#2e0d06", max(0.0, (i / 25 - 0.62) / 0.3)) for i in range(26)]), (0, 0, 0))
        part(k.lump((0.2, 0.32, 0.24), material("#1a100c", rough=0.1, coat=1.0), rough=0.03, level=3), (side * 0.95, 3.75, 1.9))


# ---------------------------------------------------------------- to drink


def froth(r, z, colour="#dcb583", second=None, bubbles=420, x=0.0, y=0.0, big=0.24):
    """Tea pulled from a height, or coffee with its crema still on."""
    liquid(r, z, colour, second or blend(colour, "#a86a34", 0.4), rough=0.4, ripple=0.07, scale=0.6, x=x, y=y)
    film = material(blend(colour, "#ffffff", 0.35), rough=0.12, coat=1.0, alpha=0.7)
    verts, faces = k.sphere(3)
    bubble = k.mesh(verts, faces, film)
    for _ in range(bubbles):
        q, a = r * 0.96 * (k.rng.uniform() ** 0.42), k.rng.uniform(0, TAU)
        size = min(big, 0.04 * math.exp(k.rng.exponential(0.6)))
        put(bubble, x + q * math.cos(a), y + q * math.sin(a), z + 0.05, size=(size, size, size * 0.55))


def tumbler(r=4.2, h=11.0, drink="#b8743a", second=None, foam=None, ice=0, fill=0.86, straw=None, alpha=1.0, pearls=0):
    """A glass, seen the way you see your own: from above."""
    k.rim(r, h)
    wall = 0.26
    glass = material("#f4faf8", rough=0.03, coat=1.0, alpha=0.34)
    put(k.lathe(np.array([(r * 0.74, 0.5), (r - wall, h - 0.25), (r - wall * 0.7, h), (r - 0.06, h), (r, h - 0.2), (r * 0.8, 0.0)]), glass, 180))
    put(k.lathe(np.array([(r - wall * 0.86, h - 0.02), (r - wall * 0.4, h + 0.07), (r - 0.04, h - 0.02)]), material("#ffffff", rough=0.05, coat=1.0, alpha=0.82), 180))
    level = h * fill
    wide = r * 0.74 + (r - wall - r * 0.74) * fill
    put(k.lathe(np.array([(0.01, 0.6), (r * 0.72, 0.6), (wide - 0.02, level)]), material(drink, rough=0.2, sss=0.2), 90))
    if foam:
        froth(wide, level, foam)
    else:
        spots = []
        for px, py in k.spread(ice, wide * 0.62):
            spots.append((px, py, 1.15))
        liquid(wide, level, drink, second, rough=0.04, ripple=0.05, around=spots, alpha=alpha)
        frozen = material("#f3f8f8", rough=0.04, coat=1.0, alpha=0.27, bump=("noise", 1.1, 0.07))
        core = material("#ffffff", rough=0.3, alpha=0.32)
        for px, py, _ in spots:
            verts, faces = k.sphere(5)
            block = [np.sign(v) * np.abs(v) ** 0.34 for v in verts]
            block = [p / max(np.abs(p).max(), 1e-6) * (0.84 + 0.16 * np.abs(v).max()) * 1.12 for p, v in zip(block, verts)]
            turn, tip = between(0, 90), (between(-24, 24), between(-24, 24))
            put(k.mesh(block, faces, frozen), px, py, level + 0.12, turn, tip)
            put(k.lump((0.62, 0.56, 0.5), core, rough=0.4, level=3), px, py, level + 0.1, turn, tip)
        if pearls:
            ball = k.mesh(*k.sphere(4), material("#1c0e08", rough=0.08, sss=0.2, sss_scale=0.1, coat=1.0))
            for px, py in k.spread(pearls, wide * 0.84):
                put(ball, px, py, level + between(-0.12, 0.14), size=0.46)
    if straw:
        a = between(0.5, 1.2)
        put(k.tube([(-1.6 * math.cos(a), -1.6 * math.sin(a), level - 1), (1.6 * math.cos(a), 1.6 * math.sin(a), h + 1), (r * 0.98 * math.cos(a), r * 0.98 * math.sin(a), h + 4.6)], 0.34, material(straw, rough=0.3, coat=0.5), 24, caps=False))
    return level, wide


def teacup(drink="#2a130a", second=None, foam=None, r=4.4, h=5.4, colour="white", band="#2f6f4a", saucer=8.2):
    """The kopitiam's thick cup, on its saucer."""
    put(k.lathe(np.vstack([_rounded([(0, 0.4), (saucer * 0.36, 0.42), (saucer * 0.44, 0.62), (saucer * 0.7, 0.9), (saucer * 0.95, 1.6), (saucer - 0.05, 1.72)], 60), _rounded([(saucer, 1.6), (saucer * 0.7, 0.6), (saucer * 0.5, 0.0)], 20)]), glaze(colour), 200))
    if band:
        _ring(saucer * 0.93, 0.26, lambda q: np.interp(q, [saucer * 0.7, saucer * 0.95, saucer], [0.9, 1.6, 1.72]) + 0.012, band)
    k.rim(saucer, 1.7)
    base = 0.5
    wall = 0.38
    inner = _rounded([(0, 0.7), (r * 0.5, 0.75), (r * 0.8, h * 0.4), (r - wall, h * 0.85), (r - wall * 0.7, h)], 50)
    outer = _rounded([(r - 0.05, h), (r, h - 0.15), (r * 0.92, h * 0.5), (r * 0.6, 0.6), (r * 0.52, 0)], 40)
    put(k.lathe(np.vstack([inner, outer]), glaze(colour), 200), 0, 0, base)
    handle = k.curve_through([(r * 0.86, -0.2, h * 0.86), (r + 1.6, -0.5, h * 0.92), (r + 2.1, -0.7, h * 0.6), (r + 1.0, -0.4, h * 0.3), (r * 0.8, -0.1, h * 0.28)], 40)
    put(k.tube(handle, 0.46, glaze(colour), 18, flat=0.8), 0, 0, base, 34)
    if band:
        _ring(r - 0.17, 0.22, lambda q: base + h + 0.014, band)
    level = base + h * 0.84
    wide = float(np.interp(h * 0.84, inner[:, 1], inner[:, 0]))
    if foam:
        froth(wide, level, foam, bubbles=90, big=0.2)
    else:
        liquid(wide, level, drink, second, rough=0.03, ripple=0.045)
        froth_ring = material(blend(drink, "#c98a4c", 0.6), rough=0.2, coat=1.0, alpha=0.75)
        dot = k.mesh(*k.sphere(2), froth_ring)
        for _ in range(90):
            a = between(0, TAU)
            q = wide - abs(k.rng.normal(0.1, 0.16))
            put(dot, q * math.cos(a), q * math.sin(a), level + 0.12, size=(between(0.05, 0.15),) * 2 + (0.05,))


# ---------------------------------------------------------------- sweet, frozen, and off a shelf


def snow(r, z, h=5.0, colour="#f4f9fb", x=0.0, y=0.0):
    """Shaved ice, heaped."""
    n, rings = 200, 90
    o = k.rng.uniform(-40, 40, 3)
    verts = [(0, 0, h)]
    for i in range(1, rings + 1):
        t = i / rings
        for a in np.linspace(0, TAU, n, endpoint=False):
            px, py = r * t * math.cos(a), r * t * math.sin(a)
            verts.append((px, py, h * (1 - t**2.0) + 0.55 * k.fractal((px * 0.5 + o[0], py * 0.5 + o[1], 0), 1.0) + 0.24 * k.fractal((px * 2.2 + o[1], py * 2.2, 1), 1.0)))
    faces = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)] + [tuple(v + 1 for v in f) for f in _grid(rings, n, True)]
    put(k.mesh(verts, faces, material(colour, rough=0.4, sss=0.7, sss_scale=0.6, coat=0.35, bump=[("noise", 6.0, 0.09), ("cells", 9.0, 0.05)])), x, y, z)
    shard = k.lump((0.16, 0.12, 0.07), material("#ffffff", rough=0.15, sss=0.4, coat=0.8), rough=0.5, level=2)
    top = lambda px, py: z + h * (1 - (min(1.0, math.hypot(px - x, py - y) / r)) ** 2.0) + 0.1
    for px, py in k.spread(420, r * 0.98, tries=2, x=x, y=y):
        put(shard, px, py, top(px, py) + between(-0.1, 0.35), between(0, 360), (between(-60, 60), between(-60, 60)), between(0.6, 1.7))
    return top


def syrup(z, r, colour, start, end, x=0.0, y=0.0, inner=0.08, alpha=0.8):
    """Poured over a side of the ice, and gone into it."""
    n, rings = 70, 40
    seed = between(-40, 40)
    verts = []
    for i in range(rings):
        t = inner + (1 - inner) * i / (rings - 1)
        for j in range(n):
            u = j / (n - 1)
            wander = 0.13 * k.fractal((t * 3 + seed, 0 if u < 0.5 else 9, 0), 1.0)
            a = math.radians(start + (end - start) * (u + wander * (abs(u - 0.5) * 2)))
            reach = t * (1 + 0.1 * k.fractal((u * 4 + seed, 1, 0), 1.0) * t)
            px, py = x + r * reach * math.cos(a), y + r * reach * math.sin(a)
            verts.append((px, py, height(z, px, py) + 0.24 + 0.14 * k.fractal((px * 1.2 + seed, py * 1.2, 0), 1.0)))
    put(k.mesh(verts, _grid(rings, n), material(colour, rough=0.12, sss=0.5, sss_scale=0.4, coat=0.9, alpha=alpha, vary=(blend(colour, "#ffffff", 0.35), 0.9), bump=("noise", 5.0, 0.08))))


def fruit(x, y, z, r=4.0, colour="#e8791a", second=None, squash=1.0, stem=True, pores=True, foliage=True, high=0.9):
    """One, whole."""
    def paint(v, push):
        return tone(tone(colour, second or blend(colour, "#7a2405", 0.35), 0.4 + 1.3 * k.fractal(v * 1.1 + 5, 1.0)), "#7a8a2c", max(0.0, (v[2] - 0.86) / 0.14) * 0.5)
    data = k.lump((r, r * squash, r * high), material("#ffffff", rough=0.32, sss=0.12, coat=0.4, coat_rough=0.2, paint=True, bump=("cells", 5.0, 0.035) if pores else ("noise", 2.0, 0.01)), rough=0.045, scale=0.9, paint=paint, level=6)
    for vert in data.vertices:
        q = math.hypot(vert.co.x, vert.co.y) / r
        if vert.co.z > 0 and q < 0.35:
            vert.co.z -= r * 0.13 * math.exp(-((q / 0.13) ** 2))
    whole = put(data, x, y, z + r * high)
    if stem:
        put(k.tube([(0, 0, 0), (0.15, 0.1, 0.8), (0.55, 0.3, 1.5)], [0.22, 0.15, 0.18], material("#5a3c1c", rough=0.7), 10), x, y, z + r * high * 1.78)
    if foliage:
        k.lay([leaf(r * 0.95, r * 0.42, "#3d7430", x + 0.3, y + 0.2, z + r * high * 1.9, 28, (0, -6), curl=-0.6, fold=0.4)], [whole], 0.08)
    return whole


def packet(w=15.0, l=20.0, colour="#c8331c", band="#f2e6cc", mark="#e2a33c"):
    """A foil bag, blown up a little, crimped at both ends."""
    rows, cols = 330, 250
    seed = between(-40, 40)
    verts, colours = [], []
    for i in range(rows):
        v = i / (rows - 1) * 2 - 1
        for j in range(cols):
            u = j / (cols - 1) * 2 - 1
            plump = max(0.0, 1 - abs(u) ** 3.2) ** 0.6 * max(0.0, 1 - (abs(v) / 0.88) ** 4.0) ** 0.7 if abs(v) < 0.88 else 0.0
            crease = 0.24 * k.fractal((u * 3 + seed, v * 4, 0), 1.0) * (1 - 0.6 * plump) + 0.16 * math.sin(u * 23 + 3 * k.fractal((u * 2 + seed, v, 1), 1.0)) * max(0.0, abs(v) - 0.55) * (abs(v) < 0.9)
            crimp = 0.07 * math.cos(v * 210) if abs(v) >= 0.9 else 0.0
            pull = 1 - 0.05 * plump
            verts.append((u * w / 2 * pull, v * l / 2, 0.35 + 2.5 * plump + crease + crimp))
            r = math.hypot(u * w / 2, (v + 0.02) * l / 2)
            base = colour
            if abs(v) > 0.885:
                base = blend(colour, "#000000", 0.2)
            if r < w * 0.31:
                base = band
            if r < w * 0.22:
                base = mark
            colours.append(np.array(linear(base)))
    put(k.mesh(verts, _grid(rows, cols), material("#ffffff", rough=0.26, metal=0.25, coat=0.7, coat_rough=0.12, paint=True), paint=colours))


def can(r=6.6, h=7.0, colour="#c8331c"):
    """A drink can's lid, which is all you see of one from up here."""
    k.rim(r, h)
    metal = material("#d6d8da", rough=0.24, metal=1.0, bump=("noise", 9.0, 0.004))
    put(k.lathe(np.array([(0, h - 0.7), (r * 0.7, h - 0.7), (r * 0.74, h - 0.85), (r * 0.8, h - 0.85), (r * 0.84, h - 0.1), (r * 0.88, h), (r * 0.92, h - 0.1), (r * 0.93, h - 0.5)]), metal, 200))
    put(k.lathe(np.array([(r * 0.93, h - 0.45), (r, h - 1.7), (r, 0)]), material(blend(colour, "#000000", 0.12), rough=0.3, coat=0.6), 200))
    # Scored, for the tab to push in.
    put(k.tube([(1.5 * math.cos(a), 1.2 * math.sin(a), 0) for a in np.linspace(0, TAU, 90)], 0.09, metal, 10, flat=0.7, caps=False), 0, r * 0.36, h - 0.7)
    tab = [(px, py) for px, py in _around(80, 1.05, 1.9, 2.6)]
    ring = k.curve_through([(*p, 0) for p in tab] + [(*tab[0], 0)], 90)
    put(k.tube(ring, 0.2, metal, 12, flat=0.6, caps=False), 0, -0.9, h - 0.4)
    put(k.lump((0.55, 0.55, 0.22), metal, rough=0.02, level=4), 0, 0.35, h - 0.45)


def lid(r=6.0, h=6.0, colour="#b8862c", body="#d9a441", ridges=60, top=None):
    """A jar or a bottle, from above: its cap."""
    k.rim(r * 1.14, h - 3.4)
    cap = material(colour, rough=0.32, coat=0.4, metal=0.0)
    seg = 360
    verts = []
    profile = [(0, h), (r * 0.8, h), (r * 0.9, h - 0.06), (r * 0.97, h - 0.35), (r, h - 0.8), (r, h - 2.4)]
    for q, zed in _rounded(profile, 30):
        for a in np.linspace(0, TAU, seg, endpoint=False):
            wave = 1 + (0.012 * math.cos(a * ridges) if q > r * 0.95 else 0)
            verts.append((q * wave * math.cos(a), q * wave * math.sin(a), zed))
    put(k.mesh(verts, _grid(30, seg, True), cap))
    if top:
        _ring(r * 0.62, 0.24, lambda q: h + 0.015, top)
    put(k.lathe(np.array([(r * 0.9, h - 2.2), (r * 1.12, h - 3.4), (r * 1.14, 0)]), material(body, rough=0.08, coat=1.0, sss=0.2), 200))


def carton(w=9.4, colour="#3f83b8", cap="#e9eef0"):
    """Gable top, from above."""
    side = material("#f6f4ee", rough=0.35, coat=0.4)
    tint = material(colour, rough=0.35, coat=0.4)
    a, b, h, top = w / 2, w / 2, 13.0, 16.4
    def quad(points, mat):
        put(k.mesh(points, [(0, 1, 2, 3)], mat, smooth=False))
    quad([(-a, -b, h), (a, -b, h), (a, -0.35, top), (-a, -0.35, top)], tint)
    quad([(-a, b, h), (-a, 0.35, top), (a, 0.35, top), (a, b, h)], side)
    quad([(-a, -b, 0), (a, -b, 0), (a, -b, h), (-a, -b, h)], tint)
    quad([(a, -b, 0), (a, b, 0), (a, b, h), (a, -b, h)], side)
    slab_of(0, 0, top - 0.6, w, 0.9, 1.9, "#f4f2ea", rough=0.35, coat=0.4, bump=("noise", 3.0, 0.004))
    for s in (-1, 1):
        put(k.mesh([(s * a, -b, h), (s * a, b, h), (s * a * 0.55, 0, top - 0.7)], [(0, 1, 2)], side, smooth=False))
    if cap:
        put(k.lathe(np.array([(0, 2.0), (1.25, 2.0), (1.45, 1.8), (1.5, 0)]), material(cap, rough=0.3, coat=0.5), 80), 0, -b * 0.55, h + 1.0, 0, (38, 0))


def bottle(x, y, z, turn=0.0, body="#3a190a", cap="#c8331c", label="#f2e6cc", mark="#c8331c", long=21.0, r=3.0, clear=False):
    """Lying down, label up."""
    a = math.radians(turn)
    spin = k.Matrix.Translation((x, y, z + r)) @ k.Matrix.Rotation(a, 4, "Z") @ k.Matrix.Rotation(math.radians(90), 4, "Y")
    half = long / 2
    skin = material(body, rough=0.05, coat=1.0, sss=0.1)
    profile = _rounded([(0.0, -half), (r * 0.86, -half + 0.05), (r, -half + 0.7), (r, half * 0.24), (r * 0.94, half * 0.42), (r * 0.52, half * 0.7), (r * 0.36, half * 0.82), (r * 0.36, half * 0.9)], 90)
    put(k.lathe(profile, skin, 160)).matrix_world = spin
    put(k.lathe(np.vstack([[(r * 0.46, half * 0.86)], [(r * 0.47, half * 0.88)], [(r * 0.47, half * 1.06)], [(r * 0.42, half * 1.09)], [(0, half * 1.09)]]), material(cap, rough=0.35, coat=0.4), 90)).matrix_world = spin
    put(k.lathe(np.array([(r + 0.03, -half * 0.72), (r + 0.04, -half * 0.7), (r + 0.04, half * 0.12), (r + 0.03, half * 0.14)]), material(label, rough=0.55, coat=0.1), 160)).matrix_world = spin
    # The label's one mark, wrapped round with it.
    n, rings = 60, 14
    verts = [(-half * 0.29, 0.0, r + 0.06)]
    for i in range(1, rings + 1):
        for b in np.linspace(0, TAU, n, endpoint=False):
            u, v = 1.75 * i / rings * math.cos(b), 1.75 * i / rings * math.sin(b)
            verts.append((-half * 0.29 + u, (r + 0.06) * math.sin(v / r), (r + 0.06) * math.cos(v / r)))
    faces = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)] + [tuple(v + 1 for v in g) for g in _grid(rings, n, True)]
    put(k.mesh(verts, faces, material(mark, rough=0.5, coat=0.1))).matrix_world = k.Matrix.Translation((x, y, z + r)) @ k.Matrix.Rotation(a, 4, "Z")


def box(x, y, z, w, l, h, colour, turn=0.0, soft=0.18, rough=0.4, coat=0.3):
    """A plain carton, its edges just rounded."""
    a, b = w / 2, l / 2
    verts = [(sx * a, sy * b, sz * h) for sz in (0, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = put(k.mesh(verts, faces, material(colour, rough=rough, coat=coat, bump=("noise", 1.0, 0.004)), smooth=False), x, y, z, turn)
    mod = obj.modifiers.new("b", "BEVEL")
    mod.width, mod.segments = soft, 3
    return obj


def bao(x, y, z, turn=0.0, size=1.0):
    """Steamed, folded, and standing open so you can see what is in it."""
    a = math.radians(turn)
    c, s = math.cos(a), math.sin(a)
    at = lambda px, py: (x + size * (c * px - s * py), y + size * (s * px + c * py))
    dough = material("#f8f0e0", rough=0.42, sss=0.5, sss_scale=0.5, coat=0.18, vary=("#f0e3cb", 0.4), bump=("noise", 1.0, 0.03), warm=False)
    t = np.linspace(0, 1, 60)
    for side in (-1, 1):
        path = np.column_stack([(t - 0.5) * 11.6, side * (0.5 + 1.75 * np.sin(t * math.pi) ** 0.7), 1.7 + 0.5 * np.sin(t * math.pi)]) * size
        wide = 1.28 * np.clip(np.sin(np.clip(t, 0.012, 0.988) * math.pi), 0, 1) ** 0.42 * size
        put(k.tube(path, wide, dough, 40, flat=1.25), x, y, z, turn)
    greens_ = [at(*p) for p in k.spread(26, 4.2, squash=0.22)]
    chunks(greens_, z + 2.0 * size, (0.62, 0.36, 0.2), "#6f7a2a", "#4a5418", rough=0.3, coat=0.6)
    for px in (-2.7, 0.0, 2.7):
        slices("belly", [(*at(px, 0.0), turn + 90 + between(-5, 5))], z + 2.3 * size, w=2.5 * size, h=2.9 * size, thick=0.7, lean=between(-10, 10), coat=0.95)
    chunks([at(*p) for p in k.spread(120, 4.3, squash=0.2, tries=2)], z + 3.0 * size, (0.24, 0.19, 0.15), "#d0a05c", "#9a6a2f", rough=0.6, coat=0.05)
    coriander(*at(-3.6, 0.3), z + 3.1 * size, size=0.85)
    coriander(*at(3.4, -0.2), z + 3.1 * size, size=0.8)
