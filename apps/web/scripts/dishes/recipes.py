"""
What is on the menu. `@dish(name, across)` draws one: `across` is the widest it
gets, in centimetres, and the camera stands back far enough to see that.
"""

import math

import numpy as np

import food as f
import kit as k
from kit import between

DISHES = {}


def dish(name, across):
    def keep(draw):
        DISHES[name] = (across, draw)
        return draw

    return keep


def ring(count, r, start=0.0, sweep=360.0, x=0.0, y=0.0):
    """Places round a circle, and which way each faces."""
    out = []
    for i in range(count):
        a = start + sweep * i / count
        out.append((x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a)), a))
    return out


def soft_corners(corners, step=0.2, passes=8):
    """An outline with straight sides, and its corners taken off."""
    path = []
    for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1]):
        count = max(1, round(math.hypot(bx - ax, by - ay) / step))
        path += [(ax + (bx - ax) * i / count, ay + (by - ay) * i / count) for i in range(count)]
    path = np.array(path)
    for _ in range(passes):
        path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    return [tuple(p) for p in path]


GREEN, BLUE, RED = "#2f6f66", "#2b5f8f", "#a8321c"
SAMBAL = ("#7d1808", "#4d0c04")


def on_plate(r=11.6, colour="white", band=None, leaf=False, **options):
    bed = f.plate(r, colour, band=[(0.955, 0.3, band), (0.895, 0.08, band)] if band else None, **options)
    if leaf:
        f.banana_leaf(r * 0.87, bed=bed, turn=between(-40, 40))
        return bed, 0.62
    return bed, 0.44


def soup(colour, second, r=9.6, h=7.2, glaze="white", band=None, inside=None, fill=0.77, around=(), oil=0, oil_colour="#c8420f", alpha=1.0, sss=0.15):
    z, wide = f.bowl(r, h, glaze, band=band, inside=[(0.9, inside, 0.16)] if inside else None, fill=fill)
    f.liquid(wide, z, colour, second, scale=0.4, around=around, alpha=alpha, sss=sss)
    if oil:
        f.oil(oil, wide * 0.97, z, colour=oil_colour)
    return z, wide


# ---------------------------------------------------------------- Malaysia and Singapore


@dish("nasi-lemak", 23.2)
def _():
    bed, w = on_plate(band=GREEN, leaf=True)
    f.rice(4.9, h=3.3, x=-0.5, y=1.2, z=w)
    for x, y, tip in ((-6.5, 2.7, (6, -8)), (-7.0, -0.5, (-6, -12)), (-5.9, -3.4, (-10, -4))):
        f.cucumber(x, y, w + 0.2, tip=tip)
    f.egg(5.5, 3.9, w, turn=35, tip=(4, -4), size=1.08)
    f.sauce(3.3, 2.5, *SAMBAL, x=5.0, y=-1.3, z=w, h=1.25, seeds="#c98444", turn=20)
    f.drumstick(-1.2, -5.6, w, turn=-12, size=1.04)
    f.peanuts(k.spread(17, 1.8, x=6.2, y=-5.3, squash=0.7), w)
    f.anchovies(k.spread(17, 2.6, x=0.6, y=7.2, squash=0.42), w)


@dish("nasi-lemak-rendang", 23.2)
def _():
    bed, w = on_plate(band=GREEN, leaf=True)
    f.rice(4.8, h=3.3, x=-1.4, y=1.6, z=w)
    for x, y in ((-7.6, 1.3), (-6.9, -2.2)):
        f.cucumber(x, y, w + 0.3, tip=(4, -4))
    f.egg(5.2, 4.8, w, turn=60, size=1.05)
    f.chunks(k.spread(9, 3.1, x=0.6, y=-4.8, squash=0.7), w, (1.75, 1.4, 1.2), "#4a1f0b", "#241006", crust=("#8a5a2c", 2.4, 0.6, 0.72))
    f.sauce(2.6, 2.0, *SAMBAL, x=6.4, y=-1.0, z=w, h=1.1, seeds="#c98444")
    f.peanuts(k.spread(11, 1.5, x=6.4, y=-4.9), w)
    f.anchovies(k.spread(12, 2.2, x=-1.5, y=7.5, squash=0.42), w)


@dish("chicken-rice", 23.6)
def _():
    bed, w = on_plate(11.8, "celadon")
    f.rice(4.6, h=3.2, x=-4.4, y=3.4, z=w, tones=("#f3e7c3", "#ecdcae"))
    for i in range(5):
        f.cucumber(-0.4 + i * 1.75, -4.6 + 0.25 * i, w + 0.1, r=1.65, tip=(0, 16))
    f.slices("chicken", f.fan(8, 2.6, -1.4, 6, 1.35), w + 0.5, w=2.5, h=6.4)
    f.saucer_bowl(5.6, 5.6, w, r=2.7, sauce="#b8260c")
    f.coriander(1.6, 1.7, w + 1.4, size=0.95, sprigs=4)


@dish("char-kuey-teow", 23.2)
def _():
    bed, w = on_plate(11.6, "blue")
    f.ribbons(9.3, 2.4, z=w, colour="#9a5522", second="#64300e", count=165)
    f.sprouts(k.spread(26, 7.4), lambda x, y: w + 2.2 * (1 - (math.hypot(x, y) / 9.8) ** 2))
    top = lambda x, y: w + 1.9 * (1 - (math.hypot(x, y) / 10) ** 2)
    f.beans(k.spread(17, 7.4), top, colour="#3f6f28", length=2.6, r=0.14, spread=180)
    for x, y, t in ((-3.8, 3.2, 30), (4.0, 3.6, -70), (2.2, -4.0, 160), (-5.0, -2.8, 230)):
        f.prawn(x, y, top(x, y), turn=t, size=1.12)
    f.slices("charsiu", [(4.8, -0.6, 20), (-0.6, 0.6, 70), (-1.2, 5.6, -20), (0.2, -6.0, 40)], top, w=1.5, h=2.5, thick=0.3, lean=8)
    f.chilli_rings(k.spread(7, 5.6), lambda x, y: top(x, y) + 0.5)


@dish("roti-canai", 24.4)
def _():
    bed, w = on_plate(12.2, "steel")
    f.flatbread(-0.8, 0.6, w, 8.6, "roti")
    z = f.saucer_bowl(6.6, -5.6, w, r=3.7, colour="steel", sauce="#b4641a")
    f.oil(60, 2.9, z, x=6.6, y=-5.6, biggest=0.28)
    f.coriander(6.2, -5.2, z + 0.1, size=0.7, sprigs=3)


@dish("nasi-kandar", 23.6)
def _():
    bed, w = on_plate(11.8, band=BLUE)
    f.rice(6.8, h=2.7, x=-0.8, y=1.0, z=w, tones=("#f3e4bd", "#e6cd92", "#f8f0d8"))
    f.sauce(6.4, 5.0, "#8c4a14", "#5e2a0a", x=-1.2, y=1.0, z=w + 1.75, h=1.0, lumpy=0.55, turn=30)
    f.sauce(3.0, 2.4, "#c98a1e", "#a8620f", x=2.6, y=3.6, z=w + 0.9, h=0.9, lumpy=0.5)
    f.drumstick(2.0, -5.0, w + 0.7, turn=8, size=1.25, colour="#a03c10", second="#5c1c06")
    f.beans([(-5.6, -2.9), (-6.4, -1.5), (-5.0, -4.2), (-6.9, -0.2)], w, colour="#4a7a2a", length=4.2, r=0.52, turn=-38, spread=8)
    f.egg(7.2, 1.6, w + 0.3, turn=100, size=1.12)
    f.shallots(k.spread(26, 2.6, x=-1.4, y=2.0), w + 2.5)


@dish("teh-tarik-ais", 9.4)
def _():
    f.tumbler(r=4.7, h=10, drink="#b06a34", second="#c98a52", ice=5, straw="#d8432a")


@dish("teh-tarik", 9.4)
def _():
    f.tumbler(r=4.7, h=9, foam="#d9b07c")


@dish("laksa", 19.6)
def _():
    spots = [(-3.9, 2.6, 2.2), (2.6, 3.2, 2.4), (4.6, 0.4, 2.2), (-2.6, -3.6, 1.5), (-4.9, -1.8, 1.5), (-0.2, -4.7, 1.5), (3.6, -3.7, 1.4)]
    z, r = soup("#b9480f", "#d4701f", band=BLUE, inside=BLUE, around=spots, oil=420)
    f.noodles(6.2, 2.1, z=z - 1.0, colour="#f0e2bd", thick=0.165, bundles=30, each=6, x=0.2, dip=1.0, heap=False)
    f.egg(-3.9, 2.8, z - 0.9, turn=150, tip=(-5, 6), size=1.05)
    f.prawn(2.7, 3.5, z - 0.05, turn=20, size=1.1)
    f.prawn(4.9, 0.2, z - 0.1, turn=-60, size=1.05)
    f.tofu_puffs([(-2.5, -3.8), (-5.0, -1.7), (0.1, -5.1)], z - 0.7)
    f.sauce(1.8, 1.5, "#6e1206", "#3f0803", x=3.6, y=-3.9, z=z, h=1.0, seeds="#c98444")
    f.coriander(0.2, 0.9, z + 1.1, turn=30, size=1.15)
    f.spring_onion(k.spread(18, 3.2, x=0.3, y=-1.6), z + 0.9)


@dish("curry-mee", 19.6)
def _():
    z, r = soup("#b8701a", "#d8962c", glaze="iron", around=[(-3.6, 3.0, 1.5), (-5.2, 0.4, 1.5), (3.4, 3.6, 2.2), (4.8, -2.2, 1.5)], oil=460, oil_colour="#c43a08")
    f.noodles(6.4, 2.2, z=z - 1.0, colour="#e8b840", thick=0.19, bundles=22, each=5, dip=1.0, heap=False)
    f.noodles(4.4, 1.6, z=z - 0.2, colour="#f3ecd8", thick=0.08, bundles=12, each=9, x=-1.0, y=-2.0, dip=0.8, heap=False)
    f.tofu_puffs([(-3.6, 3.2), (-5.4, 0.4)], z - 0.6)
    f.prawn(3.2, 3.8, z, turn=15, size=1.1)
    f.chunks([(4.8, -2.2), (3.4, -4.4), (5.6, 0.2)], z - 0.4, (1.7, 1.3, 1.0), "#a8601c", "#7a3a0c")
    f.beans([(-3.6, -4.6), (-4.8, -3.4), (-2.6, -5.4)], z + 0.1, length=3.4, r=0.26, turn=40, spread=14)
    f.sauce(1.6, 1.3, *SAMBAL, x=0.6, y=5.4, z=z, h=0.9, seeds="#c98444")
    f.basil(0.4, 0.8, z + 1.5, size=1.0)


@dish("satay", 24.4)
def _():
    bed, w = on_plate(12.2, "sand", leaf=True)
    for i in range(6):
        f.skewer(-1.4, 5.0 - i * 1.95, w, turn=-10 + between(-2, 2), pieces=5, long=15.5)
    z = f.saucer_bowl(3.6, -7.0, w, r=3.3, colour="iron", sauce="#a8622a", rough=0.2)
    f.peanuts(k.spread(8, 1.9, x=3.6, y=-7.0), z - 0.35, skin=0.0)
    f.onion([(7.6, -3.6), (8.2, -1.8), (7.0, -2.2)], w, r=1.1)
    f.cubes([(-5.0, -7.2), (-7.0, -5.6), (-2.7, -8.0)], w, 0.95, "#f1f0dc", second="#dfe3bd", rough=0.45, coat=0.2)


@dish("mee-goreng", 23.2)
def _():
    bed, w = on_plate(11.6, "yellow")
    f.noodles(8.2, 2.5, z=w, colour="#c9691c", second="#9c3f0c", thick=0.17, bundles=54, each=6, rough=0.22)
    top = lambda x, y: w + 2.0 * (1 - (math.hypot(x, y) / 9) ** 2)
    f.tofu_puffs([(-4.8, 1.8), (3.8, -3.6), (-1.6, -5.4)], top, 0.95)
    f.egg(-0.4, 0.6, top(0, 0) - 0.2, turn=20, size=1.0)
    f.tomato(-5.6, -1.6, top(-5.6, -1.6) - 0.3, r=1.35, tip=(6, -10))
    f.lime(7.0, -0.6, w + 0.2, r=1.7, tip=(4, 8))
    f.greens(-1.4, 5.3, top(-1.4, 5.3) + 0.3, r=1.7, leaves=5, stalks=5, turn=-8, size=0.84)
    f.prawn(3.8, 3.2, f.heap(w), turn=10, size=1.0)
    f.shallots(k.spread(30, 3.0, x=2.0, y=-1.0), lambda x, y: top(x, y) + 0.2)


@dish("prawn-noodles", 19.6)
def _():
    z, r = soup("#a8330c", "#c9561c", glaze="white", band=RED, inside=RED, around=[(-3.4, 3.4, 2.2), (0.6, 4.6, 2.2), (4.2, 2.6, 2.2)], oil=420, oil_colour="#b82a06")
    f.noodles(6.2, 2.0, z=z - 1.0, colour="#eac04a", thick=0.18, bundles=24, each=5, dip=1.0, heap=False)
    for x, y, t in ((-3.4, 3.4, 60), (0.6, 4.4, 10), (4.4, 2.2, -40)):
        f.prawn(x, y, z, turn=t, size=1.12)
    f.slices("belly", f.fan(4, -3.2, -3.0, 40, 1.2), z - 0.1, w=2.2, h=4.0, thick=0.3)
    f.egg(2.8, -4.6, z - 0.3, turn=-24)
    f.greens(6.0, -0.8, z - 0.1, r=1.6, leaves=4, stalks=5, turn=80, size=0.62)
    f.shallots(k.spread(34, 1.9, x=0.2, y=-0.4), z + 1.0)


@dish("bak-kut-teh", 21.6)
def _():
    level, r = f.pot(9.2, 6.4)
    f.liquid(r, level, "#4a1f08", "#6b3210", scale=0.4, around=[(-2.6, 2.4, 2.4), (2.8, 1.4, 2.4), (-0.8, -3.0, 2.4)])
    f.oil(260, r * 0.95, level, colour="#c98a2c", alpha=0.35)
    f.chunks([(-2.8, 2.6), (2.8, 1.6), (-0.6, -2.8), (-4.8, -1.4)], level - 0.9, (2.5, 1.7, 1.5), "#7a3f1c", "#4a2009", rough=0.3)
    for x, y, t in ((-2.6, 2.6, 40), (2.9, 1.7, -30)):
        a = math.radians(t)
        f.put(k.tube([(x - 2.1 * math.cos(a), y - 2.1 * math.sin(a), level + 0.7), (x - 3.4 * math.cos(a), y - 3.4 * math.sin(a), level + 0.9)], [0.62, 0.7], f.material("#e9dcc0", rough=0.45, vary=("#c9a878", 1.0)), 18))
    for x, y in ((4.4, -2.8), (3.0, -4.6), (-3.6, -4.6)):
        f.put(k.lump((0.85, 0.7, 0.62), f.material("#ecd9b0", rough=0.3, sss=0.5, coat=0.6), rough=0.1, level=4), x, y, level + 0.2)
    f.mushrooms([(6.6, -0.4), (0.9, 6.3)], level + 0.1, "#6a4426")
    f.coriander(0.4, 0.4, level + 1.0, size=0.95)


@dish("chilli-crab", 27.6)
def _():
    bed, w = on_plate(13.8, "white", band=BLUE)
    f.sauce(10.6, 8.8, "#a8420f", "#7a2606", z=w, h=0.8, lumpy=0.3, scale=0.7)
    f.sauce(8.0, 6.0, "#d98a2c", "#b5520f", z=w + 0.25, h=0.5, lumpy=0.6, scale=1.4, y=-1)
    f.crab(0, -1.9, w + 0.35, size=0.98, colour="#d9561f", dark="#9c2a08")
    f.sauce(2.6, 1.3, "#a8420f", "#7a2606", x=0.4, y=-3.4, z=w + 3.2, h=0.5, lumpy=0.7)
    f.spring_onion(k.spread(34, 6.2, y=-1.4), w + 1.4)
    f.coriander(-0.6, -5.0, w + 1.8, size=1.2)


@dish("kaya-toast", 27.0)
def _():
    for x, y, t in ((-7.2, 5.0, 7), (-6.8, -1.6, 3)):
        f.slab_of(x, y, 0.1, 9.8, 5.2, 0.7, "#b8742c", crust="#6a320c", turn=t, bump=("noise", 5.0, 0.06))
        f.slab_of(x + 0.2, y - 0.25, 0.78, 9.4, 4.9, 0.28, "#8a9a3a", turn=t, coat=0.7, rough=0.22, bump=("noise", 1.6, 0.12), vary=None)
        f.slab_of(x + 0.6, y - 0.75, 1.02, 7.2, 3.6, 0.4, "#f7e09a", turn=t + 2, coat=0.6, rough=0.25, bump=("noise", 2.0, 0.02))
        f.slab_of(x - 0.5, y + 0.75, 1.38, 9.7, 5.0, 0.7, "#c98a3c", crust="#74380e", turn=t - 2, bump=("noise", 5.0, 0.06), tip=(4, 0))
    dx, dy = 6.4, 5.4
    k.rim(13.4, 0)
    f.saucer_bowl(dx, dy, 0, r=5.2, colour="white", sauce="#f3ecd9", rough=0.12)
    for ex, ey in ((-1.3, 0.5), (1.5, -0.5)):
        f.put(k.lump((1.5, 1.42, 0.72), f.material("#f08c14", rough=0.1, sss=0.4, coat=1.0, vary=("#ffae34", 0.5)), rough=0.03), dx + ex, dy + ey, 1.15)
    f.sauce(1.5, 0.5, "#3a1706", "#200b02", x=dx + 0.3, y=dy + 1.6, z=1.05, h=0.12, turn=20)
    before = {o.name for o in k.bpy.data.objects}
    f.teacup(r=4.0, h=5.0, saucer=6.6)
    for obj in k.bpy.data.objects:
        if obj.name not in before:
            obj.matrix_world = k.Matrix.Translation((5.6, -6.6, 0)) @ obj.matrix_world


@dish("cendol", 18.4)
def _():
    z, r = f.bowl(9.2, 6.2, "white", band=GREEN, fill=0.7)
    f.liquid(r, z, "#eee4cb", "#d9b98a", scale=0.3)
    top = f.snow(5.4, z - 0.6, 3.6, y=0.8)
    f.syrup(top, 5.6, "#5a2206", 200, 330, y=0.8, inner=0.02)
    jelly = f.material("#4f9a34", rough=0.12, sss=0.5, sss_scale=0.2, coat=1.0, vary=("#3a7a26", 0.8))
    for x, y in k.spread(46, 6.4, y=-1.2):
        t = np.linspace(0, 1, 12)
        long, bend, a = between(1.8, 3.0), between(-0.6, 0.6), between(0, 6.28)
        px, py = (t - 0.5) * long, bend * np.sin(t * math.pi)
        zed = (top(x, y) if math.hypot(x, y - 0.8) < 5.2 else z) + 0.3
        f.put(k.tube(np.column_stack([px, py, 0 * t]), np.interp(t, [0, 0.12, 0.8, 1], [0.1, 0.27, 0.23, 0.05]), jelly, 12), x, y, zed, math.degrees(a))
    f.chunks(k.spread(26, 1.9, x=4.0, y=3.4), lambda x, y: top(x, y) + 0.1, (0.5, 0.36, 0.32), "#5a130a", "#3a0a05", rough=0.2, uneven=0.08)


# ---------------------------------------------------------------- Indonesia


@dish("nasi-goreng", 23.6)
def _():
    bed, w = on_plate(11.8, "sand")
    top = f.rice(7.2, h=3.0, x=-0.4, y=0.2, z=w, tones=("#b8702a", "#a55d1e", "#c98a3c", "#8f4a16"), cover=3.6)
    # Beside the egg: what is under it comes through.
    beside = lambda places: k.off(places, -0.6, 0.8, 4.9)
    f.beans(beside(k.spread(22, 6.4)), lambda x, y: top(x, y) - 0.1, colour="#4f8a34", length=1.0, r=0.2, spread=180)
    f.chilli_rings(beside(k.spread(16, 6.4)), lambda x, y: top(x, y))
    with f.over(top, 0.3):
        f.fried_egg(-0.6, 0.8, 0, r=4.0, turn=40)
    f.cucumber(8.1, 2.4, w + 0.3, tip=(4, 4))
    f.cucumber(7.8, -0.8, w + 0.5, tip=(-4, 4))
    f.tomato(6.2, -3.8, w + 0.2, r=1.5, tip=(-6, 8))
    f.shallots(beside(k.spread(60, 2.6, x=-1.8, y=-5.0)), lambda x, y: top(x, y))
    crackers = [(-7.4, 4.4, 30), (-5.0, 7.0, 80)]
    for x, y, t in crackers:
        f.put(k.sheet(f._around(80, 2.7, 2.1, 2.2, 0.16, x), f.material("#f1dcae", rough=0.45, sss=0.4, coat=0.2, vary=("#dcb878", 0.8), bump=[("cells", 2.6, 0.12)]), rings=14, lift=lambda px, py: 0.5 * math.sin(px * 1.2) * math.cos(py * 1.5) + 0.7), x, y, w + 0.8, t, (12, 8))


@dish("rendang", 19.0)
def _():
    z, r = f.bowl(9.4, 5.4, "iron", fill=0.55)
    f.liquid(r, z, "#3a1706", "#5a2a0c", scale=0.6, ripple=0.2)
    f.chunks(k.spread(15, 6.0), z + 0.1, (2.1, 1.7, 1.45), "#5c2a11", "#2f1507", crust=("#a8743a", 2.6, 0.54, 0.68), coat=0.7)
    f.chunks(k.spread(5, 3.4), z + 1.7, (1.9, 1.5, 1.3), "#602d12", "#331808", crust=("#a8743a", 2.6, 0.54, 0.68), coat=0.7)
    with f.atop():
        for x, y, t in ((1.0, 1.6, 40), (-1.6, -0.6, 200), (0.6, -2.6, -60)):
            f.leaf(4.0, 1.4, "#2f5f22", x, y, z + 3.0, t, (6, -6), curl=0.5, fold=0.4)
    heap = f.heap(z)
    f.chilli_rings(k.spread(7, 3.6), lambda x, y: heap(x, y) + 0.1)


@dish("sate-ayam", 24.4)
def _():
    bed, w = on_plate(12.2, "iron", leaf=True)
    for i in range(5):
        f.skewer(-1.2, 5.2 - i * 2.1, w, turn=6 + between(-2, 2), pieces=5, long=15.5, colour="#7a3a12")
    f.sauce(6.6, 3.2, "#8a4c1c", "#5c2c0c", x=-2.4, y=1.0, z=w + 1.0, h=0.9, lumpy=0.45, turn=70, scale=0.8)
    f.shallots(k.spread(40, 3.2, x=-2.2, y=1.2), w + 2.0)
    f.cubes(k.spread(7, 3.0, x=-1.6, y=-7.6, squash=0.5), w, 1.0, "#f1f0dc", second="#dfe3bd", rough=0.45, coat=0.2)
    f.lime(6.8, -5.4, w, r=1.6)
    f.sauce(1.6, 1.3, *SAMBAL, x=3.8, y=-7.0, z=w, h=0.8, seeds="#c98444")


@dish("gado-gado", 23.6)
def _():
    bed, w = on_plate(11.8, "celadon")
    f.greens(-4.4, 3.6, w, r=3.2, leaves=8, stalks=8, turn=30)
    f.beans(k.spread(10, 1.6, x=-6.6, y=-0.4), w, turn=70, spread=14)
    f.sprouts(k.spread(34, 2.8, x=3.6, y=5.2), w)
    f.tofu_puffs([(6.6, 1.0), (5.4, -1.6), (7.6, -1.0)], w, 1.15)
    f.cubes([(0.8, -6.8), (3.0, -6.4), (-1.5, -7.2)], w, 1.1, "#f1f0dc", second="#dfe3bd", rough=0.45, coat=0.2)
    f.egg(6.3, -4.9, w, turn=-40)
    for x, y in ((-4.2, -6.1), (-6.2, -5.0)):
        f.cucumber(x, y, w + 0.3, r=1.7, tip=(0, 12))
    f.sauce(5.2, 4.2, "#a8662c", "#7a4216", x=-0.2, y=0.2, z=w + 0.7, h=1.5, lumpy=0.4, scale=0.8)
    f.peanuts(k.spread(13, 2.8), w + 1.9, skin=0.1)
    f.shallots(k.spread(24, 2.4), w + 2.1)


@dish("soto-ayam", 19.2)
def _():
    z, r = soup("#c98f1c", "#dfae3c", glaze="white", band=GREEN, around=[(-3.6, 2.8, 2.2), (3.4, 3.0, 2.0)], oil=300, oil_colour="#d9901c", alpha=0.94)
    f.noodles(5.6, 1.8, z=z - 0.9, colour="#f3ecd6", thick=0.085, bundles=26, each=9, x=0.4, y=-0.6, dip=0.8, heap=False)
    f.shreds(k.spread(46, 2.1, x=3.6, y=2.4), z + 0.2, "#ead6b4", 2.6, 0.17, limp=0.5, rough=0.45, coat=0.25)
    f.egg(-4.2, 3.2, z - 0.6, turn=140)
    f.sprouts(k.spread(20, 2.0, x=-3.8, y=-2.8), z + 0.2)
    f.lime(4.6, -3.6, z - 0.5, r=1.6)
    f.shallots(k.spread(34, 1.8, x=0.8, y=-0.6), z + 1.0)
    f.coriander(-0.6, 1.6, z + 1.2, size=1.0)
    f.spring_onion(k.spread(16, 5.4), z + 0.2)


@dish("bakso", 19.2)
def _():
    z, r = soup("#a9762c", "#c2934a", glaze="blue", around=[(-2.8, 2.6, 2.0), (2.4, 3.0, 2.0), (3.8, -1.2, 2.0), (-0.6, -1.4, 2.0)], oil=220, oil_colour="#d9b04c", alpha=0.92)
    f.noodles(6.0, 1.5, z=z - 1.1, colour="#e8c04a", thick=0.17, bundles=16, each=5, y=-1.0, dip=0.9, heap=False)
    ball = f.material("#8d6a50", rough=0.35, sss=0.2, coat=0.5, vary=("#6f4f3a", 1.0), bump=[("noise", 4.0, 0.05), ("cells", 6.0, 0.03)])
    for x, y, s in ((-2.8, 2.6, 1.95), (2.2, 3.2, 1.9), (3.9, -1.2, 1.85), (-0.7, -1.4, 2.05), (-4.6, -1.8, 1.8)):
        f.put(k.lump((s, s, s * 0.96), ball, rough=0.05), x, y, z + 0.4)
    f.greens(1.6, -4.6, z, r=2.0, leaves=4, stalks=5)
    f.shallots(k.spread(26, 1.4, x=0.6, y=1.2), z + 1.0)
    f.spring_onion(k.spread(26, 5.8), z + 0.2)


@dish("ayam-penyet", 23.0)
def _():
    bed, w = on_plate(11.5, "clay", leaf=True)
    f.rice(4.0, h=2.8, x=-4.6, y=3.6, z=w)
    f.drumstick(1.8, -1.8, w, turn=24, size=1.42, colour="#a2541a", second="#5a240a", crisp=0.11)
    f.sauce(3.3, 2.7, "#a01c08", "#5c0d04", x=4.8, y=4.4, z=w, h=1.3, seeds="#e0a84c")
    for x, y in ((-6.6, -1.6), (-6.0, -4.4)):
        f.cucumber(x, y, w + 0.3, tip=(0, -8))
    f.leaf(5.6, 3.6, "#6f9f3c", -4.6, -6.8, w + 0.2, 14, (0, 0), curl=0.4, wilt=0.5, coat=0.15)
    f.tofu_puffs([(0.4, 7.4)], w, 1.2)


# ---------------------------------------------------------------- Thailand


@dish("pad-thai", 23.6)
def _():
    bed, w = on_plate(11.8, "white", band=BLUE)
    f.ribbons(8.6, 2.3, z=w, colour="#cf8a4a", second="#a85a22", wide=0.34, count=230, length=22)
    top = lambda x, y: w + 1.9 * (1 - (math.hypot(x, y) / 9.6) ** 2)
    for x, y, t in ((-3.6, 3.0, 40), (2.4, 4.2, -40), (-1.4, -3.6, 200)):
        f.prawn(x, y, top(x, y), turn=t, size=1.15)
    f.sprouts(k.spread(34, 2.5, x=6.6, y=-4.6), w + 0.1)
    f.lime(6.6, 3.6, w + 0.2, r=1.9, tip=(-4, 6))
    f.beans(k.spread(12, 6.0), top, colour="#4a7f2c", length=2.8, r=0.13, spread=180)
    f.chunks(k.spread(60, 1.7, x=-7.4, y=-4.4), w, (0.34, 0.28, 0.24), "#c08a4a", "#8a5a26", rough=0.5, coat=0.1)
    f.chunks(k.spread(46, 1.1, x=-4.0, y=-8.2), w, (0.17, 0.13, 0.08), "#a8200c", "#6a1206", rough=0.5, coat=0.1)
    f.cubes(k.spread(8, 5.0), lambda x, y: top(x, y) - 0.1, 0.6, "#d9a050", second="#b8742a", rough=0.5, coat=0.15)


@dish("tom-yum", 19.6)
def _():
    spots = [(-3.4, 3.2, 2.3), (3.0, 3.4, 2.3), (0.4, -3.6, 2.3)]
    z, r = soup("#c2440c", "#d9661c", glaze="steel", around=spots, oil=460, oil_colour="#a82006", alpha=0.95)
    for x, y, t in ((-3.4, 3.2, 50), (3.0, 3.4, -20), (0.6, -3.8, 170)):
        f.prawn(x, y, z, turn=t, size=1.25)
    f.mushrooms([(-5.4, -1.2), (5.4, -0.4), (-2.8, -4.8), (4.2, -4.2)], z + 0.1, "#c9a878", 1.1)
    f.tomato(-0.2, 6.7, z - 0.6, r=1.35)
    f.beans([(-0.4, 0.6), (1.0, -0.4)], z + 0.2, colour="#c9cf8a", length=4.6, r=0.42, turn=-35, spread=10)
    for x, y, t in ((5.0, 1.8, 60), (-7.6, -2.8, -48), (2.4, -6.4, -20)):
        f.leaf(3.2, 1.6, "#2f6524", x, y, z + 0.4, t, (4, 4), curl=0.2, fold=0.3, coat=0.7)
    f.chilli_rings(k.spread(12, 5.6), z + 0.1)
    f.coriander(-0.6, 0.6, z + 0.9, size=1.15)


@dish("papaya-salad", 23.0)
def _():
    bed, w = on_plate(11.5, "clay")
    f.noodles(7.8, 2.6, z=w, colour="#dfe3ac", second="#c4cf86", thick=0.12, bundles=70, each=5, length=16, loose=2.2, rough=0.2)
    top = lambda x, y: w + 2.2 * (1 - (math.hypot(x, y) / 8.8) ** 2)
    f.shreds(k.spread(46, 6.4), top, "#e07a26", 2.8, 0.1)
    for x, y in ((-3.6, 3.0), (3.8, 1.2), (-1.4, -4.2), (4.4, -3.8), (0.6, 5.2)):
        f.tomato(x, y, top(x, y) - 0.4, turn=between(0, 360), r=1.25, tip=(between(-20, 20), between(-20, 20)))
    f.beans(k.spread(11, 6.2), top, length=3.0, r=0.26, spread=180)
    f.peanuts(k.spread(22, 5.6), lambda x, y: top(x, y) + 0.2, skin=0.0)
    f.chilli_rings(k.spread(10, 5.4), lambda x, y: top(x, y) + 0.4)
    f.lime(7.4, -4.8, w + 0.2, r=1.8, tip=(4, 8))


@dish("green-curry", 19.4)
def _():
    spots = [(-3.2, 2.6, 1.8), (2.8, 3.2, 1.8), (3.6, -2.0, 1.8), (-2.8, -3.0, 1.8)]
    z, r = soup("#a3ad58", "#c3c77e", glaze="indigo", around=spots, oil=420, oil_colour="#6f8f22", sss=0.3)
    f.chunks([(-3.2, 2.6), (2.8, 3.2), (3.6, -2.0), (-2.8, -3.0), (0.2, 0.2)], z - 0.5, (1.9, 1.5, 1.2), "#e6d3ae", "#c9ad7c", rough=0.4, coat=0.5, uneven=0.2)
    egg = f.material("#a9c46a", rough=0.22, sss=0.3, coat=0.7, vary=("#e8edc8", 0.7), bump=("noise", 1.4, 0.03))
    for x, y, s in ((5.4, 1.0, 1.05), (-5.6, -0.4, 1.0), (0.8, -5.4, 1.05), (-0.8, 5.6, 0.95)):
        f.put(k.lump((s, s, s * 0.9), egg, rough=0.04), x, y, z + 0.1)
    f.basil(0.6, 1.4, z + 1.2, turn=20, size=1.15)
    f.basil(-3.6, 0.0, z + 0.7, turn=70, size=0.85)
    f.shreds([(1.8, -0.8), (2.4, -0.2), (-1.4, 3.8), (4.2, -4.0), (-4.4, 3.6)], z + 0.8, "#c8240f", 2.6, 0.2)


@dish("mango-sticky-rice", 23.2)
def _():
    bed, w = on_plate(11.6, "white", leaf=True)
    f.rice(4.3, 3.7, h=2.7, x=-4.0, y=0.6, z=w, tones=("#fbf7ea", "#f6efdc"), length=0.36, cover=4.0)
    f.sauce(3.1, 2.3, "#fdf8ec", "#f1e6cd", x=-4.0, y=0.9, z=w + 2.3, h=0.7, lumpy=0.4, rough=0.12)
    flesh = f.material("#f2a01c", rough=0.18, sss=0.6, sss_scale=0.6, coat=0.8, vary=("#f7b93c", 0.4), bump=("noise", 1.0, 0.04))
    for i in range(8):
        x = 0.8 + i * 1.18
        f.put(k.lump((0.78, 4.1 - 0.12 * abs(i - 3) ** 1.6, 1.0), flesh, rough=0.04, flat=0.5), x, 0.0 + 0.16 * i, w + 0.85 + 0.03 * i, -12, (0, 22))
    f.chunks(k.spread(26, 2.2, x=-4.0, y=0.9), w + 2.9, (0.2, 0.15, 0.13), "#e0b84c", "#c08a24", rough=0.5, coat=0.1)


@dish("basil-pork-rice", 23.4)
def _():
    bed, w = on_plate(11.7, "pink")
    mound = f.rice(5.2, h=3.2, x=-3.6, y=2.4, z=w)
    f.chunks(k.spread(80, 4.8, x=3.0, y=-1.8), lambda x, y: w + 0.9 * (1 - (math.hypot(x - 3, y + 1.8) / 5.2) ** 2), (0.85, 0.62, 0.5), "#7a4320", "#4a240e", rough=0.32, uneven=0.4)
    with f.atop():
        for x, y in k.spread(12, 4.2, x=3.0, y=-1.8):
            f.leaf(2.9, 1.5, "#2a5a1e", x, y, w + 1.5, between(0, 360), (between(-20, 20), between(-20, 20)), curl=between(-0.6, 0.6), wilt=0.4, coat=0.5)
    heap = f.heap(w)
    f.shreds(k.spread(12, 4.0, x=3.0, y=-1.8), heap, "#c8240f", 1.8, 0.2)
    f.beans(k.spread(9, 4.0, x=3.0, y=-1.8), heap, length=1.4, r=0.24, spread=180)
    with f.over(mound, 0.3):
        f.fried_egg(-4.0, 3.0, 0, r=3.9, turn=70, crisp=1.25)


@dish("beef-curry", 19.4)
def _():
    spots = [(-3.4, 2.4, 2.2), (2.6, 3.0, 2.2), (3.4, -2.6, 1.9), (-2.6, -3.4, 1.9)]
    z, r = soup("#8a4312", "#b0651e", glaze="sand", around=spots, oil=460, oil_colour="#b83a08")
    f.chunks([(-3.4, 2.4), (2.6, 3.0), (0.0, -0.2), (-5.4, -1.0)], z - 0.6, (2.3, 1.8, 1.4), "#6a3415", "#3d1a08")
    f.cubes([(3.4, -2.6), (-2.6, -3.6), (5.2, 0.6)], z - 0.6, 1.5, "#e0b45a", second="#c08a34", rough=0.4, soft=0.5, tilt=20)
    f.peanuts(k.spread(14, 4.8), z + 0.3)
    f.leaf(4.2, 1.4, "#5a6a34", 0.4, 4.6, z + 0.6, 200, (4, 0), curl=0.4, coat=0.3)
    f.coriander(0.8, 0.8, z + 1.1, size=1.0)


# ---------------------------------------------------------------- Vietnam


@dish("pho", 19.8)
def _():
    spots = [(-2.8, 3.0, 2.8), (4.6, 2.6, 1.6), (4.8, -2.4, 1.8)]
    z, r = soup("#a8691f", "#c2873a", r=9.8, glaze="white", band=BLUE, inside=BLUE, around=spots, oil=260, oil_colour="#d9a84c", alpha=0.86)
    f.ribbons(6.6, 1.7, z=z - 1.0, colour="#f6f0e0", second="#e8dcc0", wide=0.36, count=110, y=-0.8)
    f.slices("beef", [(-4.4, 3.4, 30), (-2.6, 4.4, 60), (-1.8, 2.2, 15), (-4.6, 0.8, -10), (0.4, 4.0, 80)], z + 0.2, w=3.4, h=4.8, thick=0.16, lean=9, limp=0.7, power=2.2)
    f.onion([(-0.6, -3.8), (2.2, -4.6), (0.6, -2.0)], z + 0.4, "#e8e4d0", 1.5)
    f.spring_onion(k.spread(46, 5.6, x=0.6, y=-1.0), z + 0.7)
    f.coriander(1.8, -0.8, z + 1.2, size=1.1)
    f.basil(5.0, 2.8, z + 0.3, turn=20, size=1.0, colour="#33702a")
    f.lime(5.0, -2.8, z - 0.5, r=1.7)
    f.chilli_rings([(3.4, 0.8), (2.6, 1.6), (4.0, 0.0), (2.0, 0.8)], z + 0.5)


@dish("banh-mi", 27.0)
def _():
    k.rim(13.5, 0)
    f.loaf(0, 1.6, 0.1, 14, long=24.0, r=3.7, colour="#b8661c", gap=3.4)
    a = math.radians(14)
    c, s = math.cos(a), math.sin(a)
    lane = lambda u, v: (u * c - v * s, 1.6 + u * s + v * c)
    spots = [lane(u, -1.1 + between(-0.5, 0.5)) for u in np.linspace(-9.6, 9.6, 15)]
    for x, y in spots:
        f.leaf(between(3.0, 4.2), between(2.0, 2.8), "#5f9a34", x, y - 0.6, 2.6, between(200, 340), (between(-20, 20), -4), curl=-0.4, wilt=0.5, coat=0.2)
    f.slices("charsiu", [(*lane(u, -1.5), 14 + between(-8, 8)) for u in np.linspace(-8.4, 8.4, 8)], 3.0, w=2.6, h=3.0, thick=0.26, lean=12)
    f.slices("chicken", [(*lane(u, -1.0), 14 + between(-8, 8)) for u in np.linspace(-7.4, 7.4, 6)], 3.2, w=2.2, h=2.6, thick=0.24, lean=12)
    f.shreds([lane(between(-9, 9), between(-2.0, -0.4)) for _ in range(90)], 3.7, "#e67a24", 2.8, 0.12, turn=14, spread=70)
    f.shreds([lane(between(-9, 9), between(-2.0, -0.4)) for _ in range(60)], 3.7, "#f3efe0", 2.8, 0.12, turn=14, spread=70)
    f.cucumber(*lane(-5.4, -1.9), 3.4, r=1.5, tip=(-18, 0))
    f.cucumber(*lane(3.6, -1.9), 3.4, r=1.5, tip=(-18, 0))
    for u in (-6.6, -1.6, 4.0, 8.2):
        f.coriander(*lane(u, -1.6), 4.2, turn=between(0, 90), size=0.95)
    f.chilli_rings([lane(between(-8, 8), between(-1.8, -0.8)) for _ in range(8)], 4.2)


@dish("grilled-pork-rice", 23.6)
def _():
    bed, w = on_plate(11.8, "blue")
    f.rice(4.9, h=2.9, x=-3.8, y=3.2, z=w, length=0.3)
    seed = 7.0

    def paint(px, py, t):
        heat = k.fractal((px * 0.6 + seed, py * 0.6, 0), 1.0)
        bars = math.exp(-((((px * 0.7 + py) % 1.9) - 0.95) / 0.24) ** 2)
        return f.tone(f.tone("#a85a24", "#6f3010", 0.5 + heat), "#1f0c05", 0.7 * bars + 0.7 * max(0.0, t - 0.86) / 0.14)

    chop = k.curve_through([(-5.0, 0.4, 0), (-3.6, 2.7, 0), (0.0, 3.1, 0), (3.8, 2.4, 0), (5.2, 0.4, 0), (3.8, -2.0, 0), (0.4, -2.7, 0), (-3.4, -2.2, 0), (-5.0, 0.4, 0)], 130)[:-1, :2]
    f.slab(f.put(k.sheet(chop, f.material("#ffffff", rough=0.3, coat=0.6, paint=True, bump=[("noise", 2.4, 0.1), ("noise", 8.0, 0.03)]), rings=40, lift=lambda x, y: 0.25 * k.fractal((x * 0.4, y * 0.4, 1), 1.0), paint=paint), 2.2, -3.4, w + 1.0, 14), 1.1)
    f.fried_egg(4.8, 4.0, w + 0.3, r=3.4, turn=10)
    f.shreds(k.spread(50, 1.9, x=-6.2, y=-4.0), w + 0.2, "#e67a24", 2.6, 0.12)
    f.shreds(k.spread(40, 1.9, x=-6.4, y=-4.2), w + 0.4, "#f3efe0", 2.6, 0.12)
    f.cucumber(-2.6, -7.4, w + 0.3, r=1.6, tip=(8, 0))
    f.cucumber(0.2, -8.0, w + 0.3, r=1.6, tip=(8, 0))
    f.spring_onion(k.spread(22, 2.4, x=2.2, y=-3.4), w + 1.7)


@dish("summer-rolls", 23.0)
def _():
    bed, w = on_plate(11.5, "stone")
    f.leaf(9.0, 6.4, "#6f9f3c", -8.4, 1.6, w, 6, (0, 0), curl=0.2, wilt=0.6, coat=0.15)
    f.summer_rolls([(-1.6, 4.6, 12), (-1.2, 1.0, 9), (-0.8, -2.6, 12)], w, r=1.62, length=11.0)
    z = f.saucer_bowl(5.0, -6.2, w, r=3.0, sauce="#8a4a1a", rough=0.2)
    f.peanuts(k.spread(5, 1.4, x=5.0, y=-6.2), z - 0.35, skin=0.0)
    f.chilli_rings([(4.4, -5.4), (5.8, -6.6)], z)
    f.coriander(-6.4, -6.0, w + 0.3, size=1.2)


@dish("fried-rolls", 23.0)
def _():
    bed, w = on_plate(11.5, "white", band=RED)
    f.leaf(9.4, 6.6, "#6f9f3c", -8.6, 2.0, w, 4, (0, 0), curl=0.2, wilt=0.6, coat=0.15)
    f.rolls([(-1.6, 5.2, 10), (-1.2, 2.6, 7), (-1.0, -0.1, 11), (-0.4, -2.8, 8)], w, r=1.18, length=10.4)
    f.saucer_bowl(5.2, -6.4, w, r=3.0, sauce="#b8461a")
    f.coriander(-6.0, -6.0, w + 0.3, size=1.2)


@dish("iced-coffee", 9.4)
def _():
    f.tumbler(r=4.7, h=10, drink="#4a240e", second="#8a5a30", ice=5, straw="#2f6f66")


# ---------------------------------------------------------------- Japan


@dish("ramen", 20.4)
def _():
    spots = [(-4.6, 2.2, 3.0), (3.6, 3.8, 2.2), (5.0, -1.8, 1.4)]
    z, r = soup("#d0a468", "#e3c595", r=10.1, h=7.4, glaze="iron", inside="#a8321c", around=spots, oil=380, oil_colour="#c98a34", sss=0.3)
    f.noodles(6.6, 1.9, z=z - 1.0, colour="#efd68c", thick=0.14, bundles=36, each=8, wave=0.05, dip=0.9, y=-1.2, heap=False)
    f.slices("chashu", [(-4.8, 3.4, 20), (-4.4, -0.8, -16)], z + 0.1, w=6.0, h=5.6, thick=0.4, lean=5, power=2.0)
    f.egg(2.9, 5.0, z - 0.7, turn=30, tea=True, size=1.08)
    f.put(k.sheet(f._around(80, 2.6, 3.6, 9, 0.02, 3), f.material("#17231c", rough=0.42, coat=0.35, bump=[("noise", 5.0, 0.05), ("cells", 7.0, 0.03)]), rings=12, lift=lambda x, y: 0.12 * k.fractal((x, y, 0), 0.8)), 6.0, -1.2, z + 1.7, -14, (6, -12))
    f.beans(k.spread(9, 1.6, x=-0.9, y=-5.6), z + 0.2, colour="#b8874a", length=3.6, r=0.34, turn=-30, spread=12)
    f.spring_onion(k.spread(54, 1.9, x=0.4, y=0.4), z + 1.1)


@dish("katsu-curry", 24.0)
def _():
    bed, w = on_plate(12.0, "indigo")
    f.rice(5.6, 7.2, h=2.7, x=-4.8, y=0.4, z=w)
    f.sauce(5.9, 7.0, "#7a3f12", "#5a2a0a", x=3.6, y=-0.2, z=w, h=1.0, lumpy=0.16, scale=0.6, rough=0.12)
    for x, y, s, c in ((5.8, 4.6, 1.1, "#d9641c"), (7.0, -2.8, 1.0, "#d9641c"), (3.8, -5.6, 1.2, "#dcb050"), (7.2, 0.9, 1.1, "#dcb050")):
        f.cubes([(x, y)], w + 0.2, s, c, rough=0.25, soft=0.5, tilt=26)
    f.cutlet(0.8, 0.6, w + 1.0, 76, w=11.4, l=5.8, cuts=7)
    f.shreds(k.spread(40, 1.3, x=-6.6, y=-7.0), w + 0.1, "#a81c2c", 1.6, 0.16, coat=0.8)


@dish("beef-bowl", 18.6)
def _():
    z, r = f.bowl(9.2, 7.4, "indigo", fill=0.62)
    f.rice(r * 0.94, stray=0, h=2.2, z=z - 0.4)
    f.slices("beef", [(x, y, between(0, 360)) for x, y in k.spread(26, 6.4)], lambda x, y: z + 1.5 * (1 - (math.hypot(x, y) / 9) ** 2), w=2.5, h=5.0, thick=0.16, lean=14, limp=1.1, power=2.2)
    f.onion(k.spread(11, 5.4), z + 2.0, "#e0c79a", 1.4)
    f.put(k.lump((1.6, 1.55, 1.1), f.material("#f08a10", rough=0.08, sss=0.45, sss_scale=0.4, coat=1.0, vary=("#ffad30", 0.5)), rough=0.02, flat=0.4), 0.8, 0.9, z + 3.3)
    f.shreds(k.spread(46, 1.4, x=-4.2, y=-3.8), z + 1.3, "#d83a4c", 1.8, 0.11, coat=0.8)
    f.spring_onion(k.spread(38, 2.0, x=3.2, y=-3.2), z + 1.9)


@dish("okonomiyaki", 22.0)
def _():
    k.rim(11.0, 1.2)
    f.put(k.lathe(np.vstack([f._rounded([(0, 0.7), (9.6, 0.7), (10.3, 0.9), (10.7, 1.3), (10.9, 1.35)], 50), f._rounded([(11.0, 1.2), (10.7, 0.5), (9.8, 0.0)], 20)]), f.glaze("clay"), 200))
    f.flatbread(0, 0, 0.7, 8.4, "pancake", colour="#c98a3c")
    f.sauce(7.4, 7.2, "#4a1c08", "#2c0f04", z=1.2, h=0.36, lumpy=0.12, scale=0.8, rough=0.1)
    zig = []
    for i in range(12):
        x = -6.4 + i * 12.8 / 11
        y = math.sqrt(max(0.1, 6.6**2 - x * x))
        zig += [(x, y if i % 2 else -y)]
    f.drizzle(zig, 1.5, "#fbf3dc", r=0.18)
    f.drizzle([(y * 0.98, x) for x, y in zig], 1.55, "#fbf3dc", r=0.18)
    f.chunks(k.spread(170, 6.6), 1.5, (0.13, 0.1, 0.05), "#3a7a2a", "#24541a", rough=0.7, coat=0.0)
    f.bonito(k.spread(30, 4.4), 1.5)


@dish("udon", 19.6)
def _():
    z, r = soup("#8a5a26", "#a8763a", glaze="sand", around=[(-3.6, 3.0, 2.4), (4.0, 2.6, 1.8)], oil=120, oil_colour="#d9b46a", alpha=0.86)
    f.noodles(6.8, 2.2, z=z - 1.1, colour="#f6efdc", thick=0.29, bundles=18, each=4, dip=0.9, heap=False, loose=0.8)
    f.egg(-3.9, 3.6, z - 0.3, turn=150, tea=True)
    f.nuggets([(4.2, 2.8), (5.2, 0.4), (2.6, 4.6)], z + 0.1, (1.6, 1.3, 1.0), "#d9a24a", dark="#a8641c")
    f.put(k.sheet(f._around(80, 1.9, 3.2, 9, 0.02, 3), f.material("#17231c", rough=0.42, coat=0.35, bump=[("noise", 5.0, 0.05)]), rings=12), -5.6, -2.2, z + 0.9, 24, (0, 18))
    f.spring_onion(k.spread(48, 2.3, x=0.6, y=-1.6), z + 1.2)
    f.chunks(k.spread(60, 1.4, x=1.4, y=-4.6), z + 0.8, (0.16, 0.12, 0.09), "#c23a14", "#8a1e08", rough=0.5, coat=0.1)


@dish("nigiri", 23.2)
def _():
    bed, w = on_plate(11.6, "iron")
    for x, y in ((-4.4, 4.4), (-4.0, 0.0), (-3.6, -4.4), (4.4, 3.0)):
        f.nigiri(x, y, w, turn=8, long=8.0, wide=3.5)
    f.sauce(1.5, 1.2, "#8fae4a", "#6f8f34", x=6.6, y=-2.2, z=w, h=1.0, rough=0.5, coat=0.05, scale=2.4)
    ginger = f.material("#eeb3a4", rough=0.2, sss=0.5, sss_scale=0.15, coat=0.8, vary=("#f6d8c8", 0.8))
    for x, y in k.spread(9, 1.4, x=3.8, y=-6.0):
        f.slab(f.put(k.sheet(f._around(50, 1.3, 0.8, 2.2, 0.25, x), ginger, rings=10, lift=lambda px, py: 0.4 * math.sin(px * 2.4) + 0.2 * py), x, y, w + between(0.2, 0.7), between(0, 360), (between(-30, 30), 0)), 0.06)


@dish("onigiri", 23.0)
def _():
    bed, w = on_plate(11.5, "celadon")
    grain = f._grain(f.material("#fbf8ee", rough=0.34, sss=0.5, sss_scale=0.18, coat=0.3), 0.36)
    # One stands on its base and one on its point, so their slopes run side by side.
    for cx, cy, turn in ((-3.0, -1.5, 0), (3.0, 1.9, 180)):
        a = math.radians(turn)
        inside = lambda px, py: max(-py - 3.0, 0.866 * px + 0.5 * py - 3.0, -0.866 * px + 0.5 * py - 3.0)
        f.put(k.lathe([(0.01, 2.3), (2.6, 2.3), (3.0, 1.2), (2.6, 0)], f.material("#f3eddc", rough=0.6, sss=0.3), 3), cx, cy, w, turn - 90)
        for _ in range(2600):
            px, py = between(-5.4, 5.4), between(-3.2, 6.2)
            d = inside(px, py)
            if d > 0.12:
                continue
            zed = 2.5 * min(1.0, (0.42 - d) / 0.9) ** 0.4
            f.put(grain, cx + math.cos(a) * px - math.sin(a) * py, cy + math.sin(a) * px + math.cos(a) * py, w + zed + between(-0.1, 0.08), between(0, 360), (between(-14, 14), between(-14, 14)))
        nori = f.material("#17231c", rough=0.45, coat=0.3, bump=[("noise", 5.0, 0.05), ("cells", 7.0, 0.03)])
        f.slab(f.put(k.sheet(f._around(80, 1.7, 2.1, 9, 0.02, 3), nori, rings=10), cx + 1.3 * math.sin(a), cy - 1.3 * math.cos(a), w + 2.72, turn), 0.06)
    f.put(k.lump((1.1, 1.05, 0.7), f.material("#a8203a", rough=0.2, sss=0.4, coat=0.8, vary=("#7a1226", 1.0), bump=("noise", 2.4, 0.12)), rough=0.12), 6.4, -4.6, w + 0.5)


# ---------------------------------------------------------------- Korea


@dish("bibimbap", 21.6)
def _():
    level, r = f.pot(9.4, 6.4, fill=0.72)
    f.rice(r * 0.94, stray=0, h=1.7, z=level - 0.6)
    top = lambda x, y: level + 1.0 * (1 - (math.hypot(x, y) / 9) ** 2)

    def wedge(at, count, spread=2.0, reach=4.9):
        a = math.radians(at)
        return k.spread(count, spread, x=reach * math.cos(a), y=reach * math.sin(a))

    f.shreds(wedge(100, 90), top, "#e8761c", 3.2, 0.13, turn=100, spread=50)
    f.greens(*wedge(38, 1, 0.1, 5.7)[0], level + 0.5, r=1.6, leaves=9, stalks=9, turn=128, colour="#27521c", stalk="#5f8a34", size=0.58)
    f.sprouts(wedge(-22, 36), top, 0.95)
    f.shreds(wedge(-82, 90), top, "#7aa84a", 3.0, 0.14, turn=-82, spread=50)
    f.shreds(wedge(-140, 80), top, "#6a4022", 2.8, 0.2, turn=-140, spread=60, limp=0.6)
    f.chunks(wedge(165, 34, 2.0), top, (0.9, 0.62, 0.42), "#6a351a", "#3d1a0a", rough=0.3)
    f.fried_egg(0, 0.1, f.peak(f.heap(level), 0, 0.1, 3.3), r=3.5, turn=20, crisp=0.6)
    f.sauce(1.7, 1.4, "#9c1808", "#6a0c04", x=3.2, y=-3.6, z=level + 1.4, h=0.9)
    f.chunks(k.spread(80, 5.2), lambda x, y: top(x, y) + 0.6, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("kimchi-stew", 21.6)
def _():
    level, r = f.pot(9.2, 6.4, fill=0.82)
    f.liquid(r, level, "#a82508", "#c9461a", scale=0.4, around=[(-2.8, 2.0, 2.0), (2.8, 1.6, 2.0), (0.2, -2.6, 2.0)])
    f.oil(420, r * 0.95, level, colour="#a01c04")
    for x, y, t in ((-3.0, 2.4, 20), (2.6, 2.0, -14), (0.0, -2.4, 6), (4.4, -2.0, 40)):
        f.slab_of(x, y, level - 0.35, 3.6, 2.7, 1.1, "#f6eedb", turn=t, coat=0.6, rough=0.26, soft=0.08, bump=("noise", 2.4, 0.03), tip=(4, 4))
    f.chunks([(-5.2, -1.6), (5.6, 1.4), (-0.4, 5.4)], level - 0.4, (1.5, 1.1, 0.8), "#a8603c", "#7a3c20")
    with f.atop(0.06):
        for x, y in k.spread(12, 5.0):
            f.leaf(between(2.8, 4.0), between(1.8, 2.6), "#c0401a", x, y, level + 0.3, between(0, 360), (between(-14, 14), between(-14, 14)), curl=between(-0.6, 0.6), wilt=0.6, second="#7a1606", coat=0.8, rough=0.2)
    heap = f.heap(level)
    f.spring_onion(k.spread(36, 5.0), lambda x, y: heap(x, y) + 0.1)
    f.chilli_rings(k.spread(6, 4.4), lambda x, y: heap(x, y) + 0.1)


@dish("rice-cakes", 22.8)
def _():
    bed, w = on_plate(11.4, "green")
    f.sauce(8.6, 8.2, "#b8260a", "#8a1404", z=w, h=1.1, lumpy=0.12, scale=0.6, rough=0.07)
    f.rice_cakes([(x, y, between(0, 180)) for x, y in k.spread(15, 5.8)], lambda x, y: w + 0.35, r=0.86, length=5.0)
    f.rice_cakes([(x, y, between(0, 180)) for x, y in k.spread(7, 3.2)], w + 1.7, r=0.86, length=5.0)
    cake = f.material("#c98a4a", rough=0.24, coat=0.8, sss=0.2, vary=("#b8501c", 0.8), bump=("noise", 3.0, 0.05))
    with f.atop(0.2):
        for x, y in k.apart(k.spread(6, 5.4), 3.4, clear=[(5.7, 5.0, 4.6)]):
            f.slab(f.put(k.sheet(f._around(60, 1.9, 1.5, 1.6, 0.06, x), cake, rings=10, lift=lambda px, py: 0.4 * math.sin(px * 1.3)), x, y, w + 1.9, between(0, 360), (between(-16, 16), between(-16, 16))), 0.3)
    f.egg(5.7, 5.0, w + 0.8, turn=40)
    heap = f.heap(w)
    f.spring_onion(k.spread(40, 6.0), lambda x, y: heap(x, y) + 0.1)
    f.chunks(k.spread(70, 6.4), heap, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("glass-noodles", 23.2)
def _():
    bed, w = on_plate(11.6, "stone")
    f.noodles(8.6, 2.5, z=w, colour="#7a5024", second="#543012", thick=0.15, bundles=56, each=6, rough=0.12, loose=1.2)
    top = lambda x, y: w + 2.1 * (1 - (math.hypot(x, y) / 9.6) ** 2)
    f.shreds(k.spread(50, 6.8), top, "#e8761c", 3.0, 0.14)
    f.shreds(k.spread(26, 6.6), top, "#c8240f", 2.6, 0.17)
    f.greens(0.4, 0.4, w + 1.7, r=5.0, leaves=9, stalks=8, colour="#27521c", stalk="#5f8a34")
    spots = k.apart(k.spread(13, 5.8), 2.9, 6.9)
    with f.atop(0.16):
        f.slices("beef", [(x, y, between(0, 360)) for x, y in spots[:8]], top, w=1.4, h=3.6, thick=0.2, lean=12, limp=0.7)
        f.mushrooms(spots[8:], lambda x, y: top(x, y) + 0.3, "#6a4022", 0.9)
    f.chunks(k.spread(90, 7.0), f.heap(w), (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("grilled-pork-belly", 23.6)
def _():
    k.rim(11.8, 1.6)
    f.put(k.lathe(np.vstack([f._rounded([(0, 0.6), (9.8, 0.7), (10.8, 1.1), (11.5, 1.6)], 50), f._rounded([(11.8, 1.5), (11.2, 0.6), (9.8, 0)], 20)]), f.glaze("clay"), 200))
    for i in range(17):
        x = -9.6 + i * 1.2
        half = math.sqrt(max(0.0, 9.9**2 - x * x))
        f.put(k.tube([(x, -half, 0.72), (x, half, 0.72)], 0.24, f.glaze("clay"), 10))
    f.slices("strip", [(-4.6, 4.6, 80), (-3.8, 1.6, 84), (-4.4, -1.6, 78), (-3.6, -4.8, 82), (4.8, 5.0, 96)], 0.9, w=2.5, h=9.2, thick=0.5, lean=0, limp=0.25, coat=0.85)
    f.greens(5.4, 0.0, 0.8, r=2.2, leaves=6, stalks=3, colour="#a83014", stalk="#d9b46a", turn=80, size=0.62)
    f.mushrooms([(3.2, -5.8), (5.6, -5.2)], 0.8, "#a87f58", 1.35)
    for x, y in ((0.6, 7.6), (2.0, 7.0), (1.0, 6.2), (7.8, 2.6)):
        f.put(k.lump((0.8, 0.62, 0.5), f.material("#e6c98a", rough=0.35, sss=0.4, coat=0.4, vary=("#b8823a", 1.0)), rough=0.1, level=4), x, y, 1.1)


@dish("gimbap", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=GREEN)
    for x, y, a in ring(7, 6.2, 12):
        f.gimbap(x, y, w, r=2.55, turn=a + between(-30, 30))
    f.gimbap(0, 0, w + 0.3, r=2.55, turn=20)
    f.chunks(k.spread(80, 8.0), lambda x, y: w + 1.15, (0.14, 0.085, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


# ---------------------------------------------------------------- the Philippines


@dish("adobo", 19.4)
def _():
    z, r = soup("#3f1a07", "#5f2c0e", glaze="celadon", fill=0.62, around=[(-2.6, 2.4, 2.4), (2.8, 1.8, 2.4), (0.0, -3.0, 2.4)], oil=320, oil_colour="#b8742c")
    f.chunks([(-3.2, 2.8), (2.8, 2.6), (-0.4, -0.2), (-3.6, -2.4), (2.8, -2.6), (0.0, 5.0)], z - 0.5, (2.5, 2.0, 1.6), "#8a4a1c", "#4a2009", rough=0.24, coat=0.9, uneven=0.2)
    with f.atop():
        for x, y, t in ((1.0, 3.4, 30), (-2.0, -4.2, 200), (4.6, 0.0, 100)):
            f.leaf(4.0, 1.7, "#5a6430", x, y, z + 1.3, t, (6, 0), curl=0.3, coat=0.3)
    heap = f.heap(z)
    for x, y in ((0.8, 0.8), (-1.2, 2.6), (3.6, -0.6), (-4.6, 0.6)):
        f.put(k.lump((0.75, 0.6, 0.5), f.material("#d9a85a", rough=0.3, sss=0.4, coat=0.7, vary=("#b0742c", 1.0)), rough=0.1, level=4), x, y, heap(x, y) + 0.2)
    f.chunks(k.spread(26, 4.6), heap, (0.17, 0.17, 0.15), "#1a100a", "#0a0604", rough=0.5, coat=0.2)


@dish("sour-soup", 19.6)
def _():
    spots = [(-4.8, 1.2, 2.2), (3.6, 3.6, 1.6), (1.8, -4.4, 2.2)]
    z, r = soup("#b39a58", "#cdb97c", glaze="white", band=GREEN, around=spots, oil=160, oil_colour="#d9c07a", alpha=0.8)
    f.chunks([(-5.0, 1.0), (1.8, -4.6), (-3.2, -4.6)], z - 0.8, (2.4, 1.8, 1.5), "#b08a68", "#7f5a40", rough=0.4, coat=0.5)
    f.tomato(4.6, 3.8, z - 0.7, r=1.6)
    f.tomato(6.0, 0.2, z - 0.7, r=1.45)
    f.beans([(-0.8, -1.6), (0.6, -1.0), (2.0, -1.5)], z + 0.2, length=3.8, r=0.27, turn=16, spread=16)
    f.greens(-0.4, 4.4, z, r=1.8, leaves=6, stalks=5, turn=4, size=0.8)
    f.chilli_rings([(2.4, 0.9), (-2.2, 0.6)], z + 0.3)
    f.beans([(5.2, -3.2)], z + 0.2, colour="#6f9a34", length=4.0, r=0.36, turn=50, spread=4)


@dish("crispy-pork", 23.2)
def _():
    bed, w = on_plate(11.6, "blue")
    f.slices("belly", f.fan(6, -1.0, 4.0, 5, 2.3), w + 0.3, w=2.5, h=5.4, thick=0.9, lean=16, coat=0.7)
    f.slices("belly", f.fan(5, -2.6, -2.2, 3, 2.3), w + 0.3, w=2.5, h=5.4, thick=0.9, lean=16, coat=0.7)
    z = f.saucer_bowl(6.7, -5.2, w, r=2.9, sauce="#3a1806")
    f.onion([(6.5, -5.0), (7.1, -5.6)], z + 0.05, r=0.7)
    f.chilli_rings([(5.9, -5.8)], z + 0.1)


@dish("pancit", 23.4)
def _():
    bed, w = on_plate(11.7, "orange")
    f.noodles(8.6, 2.4, z=w, colour="#d9a03a", second="#b8741c", thick=0.14, bundles=60, each=7, rough=0.22)
    top = lambda x, y: w + 2.0 * (1 - (math.hypot(x, y) / 9.6) ** 2)
    f.shreds(k.spread(46, 6.8), top, "#e8761c", 2.6, 0.15)
    f.greens(0.2, 0.6, w + 1.5, r=4.6, leaves=7, stalks=9)
    prawns = ((-3.6, 3.6, 20), (4.2, -2.8, 150))
    places = k.apart(k.spread(7, 5.8), 2.8, 7.0, clear=[(x, y, 3.6) for x, y, _ in prawns])
    with f.atop(0.22):
        f.slices("chicken", [(x, y, between(0, 360)) for x, y in places], top, w=1.4, h=2.8, thick=0.35, lean=8)
    heap = f.heap(w)
    for x, y, t in prawns:
        f.prawn(x, y, heap, turn=t, size=0.98)
    f.lime(7.2, 3.8, w + 0.4, r=1.3)
    f.lime(6.0, 5.6, w + 0.4, r=1.3)


@dish("sizzling-pork", 25.6)
def _():
    k.rim(12.8, 1.4)
    outer = f._around(200, 12.6, 9.6)
    board = f.material("#8a5a2c", rough=0.55, coat=0.15, vary=("#5f3a18", 0.4), stretch=(0.25, 2.4, 1), bump=("noise", 1.6, 0.03))
    f.put(k.sheet(outer, board, rings=20, lift=lambda x, y: 0.9 - max(0.0, (math.hypot(x / 12.6, y / 9.6) - 0.96)) * 14), 0, 0, 0)
    iron = f.glaze("clay")
    f.put(k.sheet(f._around(200, 11.0, 8.0), iron, rings=50, lift=lambda x, y: 1.1 + 1.0 * max(0.0, math.hypot(x / 11.0, y / 8.0) - 0.84) / 0.16), 0, 0, 0)
    w = 1.2
    f.chunks(k.spread(150, 7.6, squash=0.7), lambda x, y: w + 0.9 * max(0.0, 1 - (x / 9) ** 2 - (y / 6) ** 2), (0.8, 0.62, 0.5), "#a8662c", "#6a3410", rough=0.32, uneven=0.4, crust=("#e6c48a", 1.6, 0.6, 0.7))
    with f.over(lambda x, y: w + 1.0 + 0.9 * max(0.0, 1 - (x / 9) ** 2 - (y / 6) ** 2)):
        f.fried_egg(-0.4, 0.4, 0, r=3.1, turn=30, crisp=0.7)
    f.onion(k.spread(9, 6.6, squash=0.6), lambda x, y: w + 1.2, "#8a2f5c", 0.8)
    f.chilli_rings(k.spread(14, 6.8, squash=0.6), lambda x, y: w + 1.4)
    f.spring_onion(k.spread(30, 6.8, squash=0.6), lambda x, y: w + 1.3)
    f.lime(8.4, -3.2, w + 0.2, r=1.4)


@dish("halo-halo", 17.6)
def _():
    z, r = f.bowl(8.8, 7.0, "white", band="#c23a6a", fill=0.72)
    f.liquid(r, z, "#efe3d6", "#d9c4b8", scale=0.4)
    top = f.snow(r * 0.86, z - 0.4, 3.0)
    f.chunks(k.spread(20, 1.7, x=-4.0, y=3.4), lambda x, y: top(x, y), (0.55, 0.4, 0.34), "#5a130a", "#3a0a05", rough=0.2, uneven=0.08)
    f.chunks(k.spread(18, 1.6, x=-5.0, y=-1.6), lambda x, y: top(x, y), (0.5, 0.42, 0.36), "#f0dca0", "#d9b86a", rough=0.25, uneven=0.1, coat=0.7)
    f.cubes(k.apart(k.spread(8, 1.7, x=-1.4, y=-5.2), 1.3), lambda x, y: top(x, y), 0.58, "#c8203c", second="#8a1024", rough=0.08, coat=1.0, tilt=30)
    f.cubes(k.apart(k.spread(8, 1.7, x=3.8, y=-4.0), 1.3), lambda x, y: top(x, y), 0.58, "#4f9a3c", second="#2f7024", rough=0.08, coat=1.0, tilt=30)
    f.shreds(k.spread(30, 1.6, x=5.2, y=0.6), lambda x, y: top(x, y), "#e9a62c", 2.0, 0.16, coat=0.8)
    ube = f.material("#5f3a86", rough=0.45, sss=0.5, sss_scale=0.4, coat=0.25, vary=("#7a529c", 0.7), bump=("noise", 3.0, 0.08))
    f.put(k.lump((2.5, 2.4, 2.1), ube, rough=0.07, scale=1.4), 1.6, 2.6, z + 3.2)
    f.slab_of(-0.8, 5.6, z + 1.7, 3.0, 1.9, 1.0, "#d98a24", turn=20, coat=1.0, rough=0.12, tip=(20, 0), bump=("noise", 2.0, 0.01))


# ---------------------------------------------------------------- China


@dish("dan-dan-noodles", 18.4)
def _():
    z, r = soup("#9c2408", "#c2521c", r=9.2, h=6.6, glaze="white", band=RED, inside=RED, fill=0.62, oil=460, oil_colour="#a01c04")
    f.noodles(6.8, 2.4, z=z - 0.7, colour="#efd9a0", thick=0.13, bundles=44, each=8, heap=True)
    top = lambda x, y: z + 1.4 * (1 - (math.hypot(x, y) / 8) ** 2)
    f.chunks(k.spread(90, 3.4), lambda x, y: top(x, y) + 0.3, (0.55, 0.42, 0.34), "#6a3214", "#3d1a08", rough=0.35, uneven=0.4)
    f.peanuts(k.spread(16, 3.6), lambda x, y: top(x, y) + 0.8, skin=0.2)
    f.bokchoy(1.2, -5.2, z + 0.7, 24, 0.8)
    f.spring_onion(k.spread(40, 4.2), lambda x, y: top(x, y) + 0.9)
    f.chunks(k.spread(50, 4.6), lambda x, y: top(x, y) + 0.8, (0.14, 0.12, 0.05), "#b01c08", "#7a1004", rough=0.4, coat=0.3)


@dish("mapo-tofu", 19.4)
def _():
    z, r = soup("#8a1e06", "#b8400f", glaze="iron", fill=0.66, oil=520, oil_colour="#a81c04")
    f.cubes(k.apart(k.spread(25, 6.2), 2.5, 7.0), z - 0.5, 1.2, "#f6ecd6", second="#ecd2a8", rough=0.2, coat=0.8, tilt=16)
    f.chunks(k.spread(90, 6.4), z + 0.5, (0.5, 0.38, 0.3), "#5f2a10", "#381606", rough=0.35, uneven=0.4)
    f.spring_onion(k.spread(60, 5.8), z + 1.1)
    f.chunks(k.spread(80, 5.6), z + 1.2, (0.12, 0.12, 0.1), "#4a2a18", "#2a140a", rough=0.6, coat=0.05)


@dish("kung-pao-chicken", 23.0)
def _():
    bed, w = on_plate(11.5, "white", band=BLUE)
    f.sauce(8.0, 7.6, "#6a2a0c", "#4a1a06", z=w, h=0.6, lumpy=0.2, scale=0.7, rough=0.08)
    f.nuggets(k.spread(27, 6.2), lambda x, y: w + 0.9 * (1 - (math.hypot(x, y) / 8) ** 2), (1.35, 1.1, 0.95), "#9a4a16", crumb=0, dark="#5a240a")
    f.peanuts(k.spread(36, 6.4), lambda x, y: w + 1.7 * (1 - (math.hypot(x, y) / 9) ** 2), skin=0.15)
    f.dried_chillies(k.spread(13, 6.2), lambda x, y: w + 1.7 * (1 - (math.hypot(x, y) / 9) ** 2) + 0.3)
    f.beans(k.spread(24, 6.4), lambda x, y: w + 1.6 * (1 - (math.hypot(x, y) / 9) ** 2), colour="#7fae4a", length=1.1, r=0.34, spread=180)


@dish("soup-dumplings", 21.0)
def _():
    w = f.steamer()
    for x, y, _ in ring(6, 5.7, 20):
        f.dumpling(x, y, w, r=2.62)
    f.dumpling(0, 0, w, r=2.62)


@dish("zhajiang-noodles", 19.4)
def _():
    z, r = f.bowl(9.6, 6.8, "indigo", fill=0.6)
    f.noodles(r * 0.94, 2.2, z=z - 0.6, colour="#f0dfb0", thick=0.18, bundles=50, each=6)
    top = lambda x, y: z + 1.4 * (1 - (math.hypot(x, y) / 9) ** 2)
    f.sauce(3.5, 3.2, "#2f1206", "#1c0a03", x=0.2, y=0.4, z=z + 1.2, h=1.2, lumpy=0.25, rough=0.12)
    f.chunks(k.spread(34, 2.6, x=0.2, y=0.4), z + 2.0, (0.6, 0.48, 0.4), "#4a200c", "#2a1006", rough=0.25)
    f.shreds(k.spread(80, 1.9, x=-4.8, y=3.0), top, "#8fbb5a", 3.2, 0.14, turn=120, spread=40)
    f.shreds(k.spread(70, 1.9, x=4.8, y=3.0), top, "#e8761c", 3.0, 0.13, turn=60, spread=40)
    f.sprouts(k.spread(20, 1.8, x=4.4, y=-3.8), top, 0.9)
    f.shreds(k.spread(60, 1.9, x=-4.2, y=-3.8), top, "#f0c84a", 3.0, 0.16, turn=-130, spread=40)
    f.spring_onion(k.spread(26, 1.8, x=0.2, y=0.2), z + 2.6)


@dish("roast-pork", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=RED)
    f.slices("charsiu", f.fan(9, -0.6, 1.4, 4, 1.5), w + 0.2, w=2.7, h=6.8)
    f.bokchoy(-8.2, -4.4, w + 0.1, -2, 0.88)
    f.bokchoy(-3.0, -6.9, w + 0.1, 2, 0.84)
    f.saucer_bowl(7.0, -5.0, w, r=2.6, sauce="#5f200a")


@dish("roast-duck", 23.6)
def _():
    bed, w = on_plate(11.8, "celadon")
    f.slices("duck", f.fan(9, -0.4, 2.2, 2, 1.55), w + 0.2, w=2.8, h=6.6)
    f.slices("duck", f.fan(6, -2.4, -4.2, -6, 1.5), w + 0.2, w=2.6, h=5.2)
    f.saucer_bowl(6.2, -5.4, w, r=2.8, sauce="#9c3a10")
    for x, y in ((-8.0, -5.8), (-7.6, 6.2)):
        f.coriander(x * 0.9, y * 0.9, w + 0.2, size=1.1)


@dish("stir-fried-pork", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=GREEN)
    top = lambda x, y: w + 1.9 * (1 - (math.hypot(x, y) / 9) ** 2)
    f.sauce(7.6, 7.0, "#6a240a", "#441404", z=w, h=0.7, lumpy=0.2, scale=0.7, rough=0.08)
    f.slices("belly", [(x, y, between(0, 360)) for x, y in k.spread(19, 5.8)], top, w=3.0, h=3.9, thick=0.26, lean=12, limp=0.7, coat=1.0)
    f.beans(k.spread(34, 6.6), lambda x, y: top(x, y) + 0.5, colour="#4a8a34", length=2.6, r=0.3, spread=180)
    f.shreds(k.spread(24, 6.2), lambda x, y: top(x, y) + 0.6, "#c8240f", 2.4, 0.26)


@dish("chilli-chicken", 23.6)
def _():
    bed, w = on_plate(11.8, "stone")
    top = lambda x, y: w + 1.6 * (1 - (math.hypot(x, y) / 9.4) ** 2)
    f.dried_chillies(k.spread(60, 7.4), top)
    f.nuggets(k.spread(24, 6.6), lambda x, y: top(x, y) + 0.4, (1.25, 1.05, 0.9), "#a8561c", crumb=0, dark="#5f260a")
    f.dried_chillies(k.spread(22, 6.4), lambda x, y: top(x, y) + 1.2)
    f.chunks(k.spread(80, 6.8), lambda x, y: top(x, y) + 1.0, (0.16, 0.16, 0.13), "#6a3018", "#3a180a", rough=0.6, coat=0.05)
    f.spring_onion(k.spread(26, 6.4), lambda x, y: top(x, y) + 1.4)


@dish("braised-pork", 21.4)
def _():
    z, r = f.bowl(10.4, 5.2, "white", band=BLUE, fill=0.55)
    f.liquid(r, z, "#4a1a06", "#6f3010", scale=0.4, around=[(0, 0.4, 5.4)])
    f.put(k.lump((5.6, 5.0, 3.0), f.material("#8a3f16", rough=0.14, sss=0.25, sss_scale=0.4, coat=1.0, vary=("#5a2008", 0.4), bump=[("noise", 0.8, 0.14), ("noise", 5.0, 0.03)]), rough=0.1, scale=1.0, flat=0.3, level=6), 0, 0.6, z + 0.6)
    f.put(k.tube([(0.6, 4.4, z + 2.0), (1.2, 7.4, z + 2.2)], [1.25, 1.35], f.material("#e6d3ac", rough=0.45, vary=("#c9a574", 1.0)), 26))
    f.bokchoy(-7.4, -3.6, z + 0.2, 18, 0.95)
    f.bokchoy(-0.4, -6.2, z + 0.2, 6, 0.85)
    f.spring_onion(k.spread(22, 3.4), z + 3.6)


# ---------------------------------------------------------------- Hong Kong and Taiwan


@dish("roast-duck-rice", 23.4)
def _():
    bed, w = on_plate(11.7, "white", band=RED)
    f.rice(6.4, h=2.6, x=-1.2, y=2.0, z=w)
    f.slices("duck", f.fan(8, 0.2, -2.4, 4, 1.5), w + 2.3, w=2.7, h=6.2)
    f.bokchoy(-6.0, -7.7, w + 0.1, 3, 0.8)
    f.saucer_bowl(6.8, 4.6, w, r=2.4, sauce="#9c3a10")


@dish("char-siu-rice", 23.4)
def _():
    bed, w = on_plate(11.7, "yellow")
    f.rice(6.4, h=2.6, x=-1.2, y=2.0, z=w)
    f.slices("charsiu", f.fan(8, 0.2, -2.4, 4, 1.5), w + 2.3, w=2.7, h=6.2)
    f.bokchoy(-6.0, -7.7, w + 0.1, 3, 0.8)
    f.egg(6.6, 4.2, w + 0.3, turn=40)


@dish("milk-tea", 16.4)
def _():
    f.teacup(drink="#b0703a", second="#c48a54", band="#a8321c")


@dish("coffee", 16.4)
def _():
    f.teacup()


@dish("tea", 16.4)
def _():
    f.teacup(drink="#a8480c", second="#c0661c", band="#2b5f8f")


@dish("pineapple-bun", 14.6)
def _():
    k.rim(7.3, 2.0)
    f.bun(0, 0, 0, 7.0, crust="sugar", high=0.55)


@dish("siu-mai", 21.0)
def _():
    w = f.steamer()
    for x, y, _ in ring(6, 5.4, 50):
        f.siumai(x, y, w, 2.1)
    f.siumai(0, 0, w, 2.1)


@dish("rice-rolls", 23.0)
def _():
    bed, w = on_plate(11.5, "white", band=GREEN)
    sheet_ = lambda u, a, big, fine: f.tone("#f6f1e6", "#e6dcc6", 0.5 + big)
    f.rolls([(0, 3.6, 4), (0.2, 0.2, 2), (0, -3.2, 5)], w, r=1.75, length=13.0, ends="#efe7d6", filling="#c98a6a", blister=0.05, paint=sheet_, coat=1.0, rough=0.08, sss=0.7)
    f.sauce(6.8, 5.8, "#3a1606", "#240c03", z=w + 0.02, h=0.35, lumpy=0.25, rough=0.05)
    f.drizzle([(-6, 3.2), (-2, 4.4), (2, 2.6), (6, 4.0), (5.4, 0.4), (1, -0.6), (-3, 0.8), (-6, -0.6), (-5, -3.4), (0, -2.6), (5.6, -3.8)], w + 3.1, "#4a1c08", r=0.24)
    f.chunks(k.spread(70, 5.6), w + 3.2, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)
    f.spring_onion(k.spread(26, 5.0), w + 3.2)


@dish("clay-pot-rice", 21.6)
def _():
    level, r = f.pot(9.4, 6.4, fill=0.76)
    f.rice(r * 0.94, stray=0, h=1.5, z=level - 0.5, tones=("#f3e4bd", "#e9d29a", "#f8f0d8"))
    f.slices("charsiu", [(x, y, 30 + between(-8, 8)) for x, y in ((-4.8, 3.6), (-3.6, 2.6), (-2.4, 1.8), (-1.2, 0.9))], level + 0.9, w=1.8, h=4.6, thick=0.4, lean=12)
    f.chunks([(3.0, 3.2), (4.8, 1.4), (2.4, 0.6), (4.2, -1.0)], level + 0.7, (1.7, 1.4, 1.1), "#a8622c", "#6a3410")
    f.mushrooms([(-5.4, -1.4), (-3.4, -4.2)], level + 0.9, "#5a3a20", 1.25)
    f.bokchoy(-0.6, -4.8, level + 0.8, 4, 0.84)
    f.drizzle([(-5, 5), (-1, 3), (2, 5), (5, 3.4), (1, 1), (-4, 0), (0, -2), (5, -3)], level + 1.3, "#2a0f04", r=0.13)
    f.spring_onion(k.spread(24, 5.0), level + 1.6)


@dish("egg-tart", 17.6)
def _():
    k.rim(8.8, 1.8)
    for cx, cy in ((-4.2, 1.6), (4.4, -1.8)):
        r = 4.1
        frill = lambda q, z: [(q * (1 + 0.045 * math.cos(a * 22)) * math.cos(a), q * (1 + 0.045 * math.cos(a * 22)) * math.sin(a), z + 0.07 * math.cos(a * 11)) for a in np.linspace(0, k.TAU, 220, endpoint=False)]
        rows = [frill(q, z) for q, z in ((r * 0.72, 0), (r * 0.98, 1.9), (r, 2.15), (r * 0.93, 2.2), (r * 0.88, 1.8))]
        verts = [v for row in rows for v in row]
        f.put(k.mesh(verts, f._grid(5, 220, True), f.material("#cf9242", rough=0.5, coat=0.2, vary=("#a8621c", 0.8), bump=("noise", 4.0, 0.06))), cx, cy, 0)
        f.liquid(r * 0.9, 1.78, "#f0ac22", "#f6c044", rough=0.1, ripple=0.08, scale=0.4, x=cx, y=cy, sss=0.4)
        for x, y in k.spread(6, r * 0.62, x=cx, y=cy):
            f.sauce(between(0.5, 1.1), between(0.35, 0.8), "#8a4210", "#5a2406", x=x, y=y, z=1.84, h=0.05, lumpy=0.4, turn=between(0, 180), rough=0.2)


@dish("french-toast", 22.6)
def _():
    bed, w = on_plate(11.3, "pink")
    f.slab_of(0, 0.4, w, 11.0, 10.2, 2.5, "#c9852c", crust="#a8601a", turn=8, soft=0.09, rough=0.36, coat=0.35, bump=[("noise", 2.0, 0.14), ("cells", 3.0, 0.05)])
    f.slab_of(0.3, 0.8, w + 2.5, 3.0, 2.6, 1.0, "#f9e29a", turn=20, coat=0.8, rough=0.16, bump=("noise", 1.0, 0.03))
    f.sauce(4.6, 3.6, "#c97a14", "#a85a0a", x=0.2, y=0.2, z=w + 2.5, h=0.25, lumpy=0.5, rough=0.03, turn=30)


@dish("beef-noodles", 20.0)
def _():
    spots = [(-3.4, 2.8, 2.3), (0.4, 4.6, 2.2), (-5.2, -0.4, 2.0)]
    z, r = soup("#4f1f08", "#7a3510", r=9.9, h=7.4, glaze="stone", around=spots, oil=460, oil_colour="#b0430f")
    f.noodles(6.4, 2.0, z=z - 1.0, colour="#efdcae", thick=0.2, bundles=24, each=5, x=1.2, y=-1.0, dip=1.0, heap=False)
    f.chunks([(-3.6, 3.0), (0.4, 4.8), (-5.4, -0.6), (3.6, 3.6)], z - 0.4, (2.3, 1.9, 1.5), "#6f3415", "#3f1a08", rough=0.26, coat=0.8)
    f.bokchoy(0.6, -5.6, z + 0.1, 22, 0.9)
    f.chunks(k.spread(40, 1.5, x=-3.2, y=-4.4), z + 0.4, (0.5, 0.36, 0.24), "#8a8a34", "#5f6a24", rough=0.3, coat=0.6)
    f.spring_onion(k.spread(40, 3.4, x=0.6, y=0.4), z + 1.0)
    f.coriander(1.4, 1.2, z + 1.2, size=1.05)


@dish("pork-rice-bowl", 18.0)
def _():
    z, r = f.bowl(8.9, 7.0, "white", band=RED, inside=RED, fill=0.62)
    f.rice(r * 0.94, stray=0, h=2.0, z=z - 0.4)
    f.sauce(4.8, 4.4, "#4a1c08", "#2f1004", x=-1.0, y=0.8, z=z + 1.1, h=0.9, lumpy=0.35, rough=0.06)
    f.chunks(k.spread(70, 4.0, x=-1.0, y=0.8), z + 1.6, (0.75, 0.6, 0.55), "#7a3a16", "#4a1f0a", rough=0.18, coat=1.0, crust=("#e0b886", 1.5, 0.6, 0.68))
    f.egg(4.5, 2.8, z + 1.2, turn=60, tea=True, size=1.0)
    for x, y, t in ((3.6, -3.4, 20), (4.6, -2.4, 40)):
        f.put(k.sheet([(2.0 * math.cos(a), 2.0 * math.sin(a)) for a in np.linspace(0, math.pi, 40)] + [(-1.9, -0.05), (1.9, -0.05)], f.material("#edb920", rough=0.2, sss=0.5, coat=0.8), rings=8), x, y, z + 1.7, t, (6, 0))
    f.coriander(-1.0, 1.0, z + 2.8, size=0.9)


@dish("bubble-tea", 10.0)
def _():
    f.tumbler(r=5.0, h=12, drink="#b98052", second="#cf9f74", ice=3, straw="#c23a6a", pearls=26)


@dish("folded-bun", 21.6)
def _():
    bed, w = on_plate(10.8, "indigo")
    f.bao(-0.4, 3.0, w, turn=8, size=1.06)
    f.bao(0.6, -3.2, w, turn=2, size=1.06)


@dish("fried-chicken-bites", 22.4)
def _():
    bed, w = on_plate(11.2, "white", band=GREEN)
    f.nuggets(k.spread(27, 6.4), lambda x, y: w + 1.5 * (1 - (math.hypot(x, y) / 8.6) ** 2), (1.8, 1.45, 1.2), "#b86c22")
    with f.atop():
        for x, y in k.spread(12, 6.2):
            f.leaf(2.6, 1.4, "#24481a", x, y, w + 3.0, between(0, 360), (between(-20, 20), between(-20, 20)), curl=between(-0.8, 0.8), wilt=0.5, coat=0.6)
    f.chunks(k.spread(120, 6.6), f.heap(w), (0.09, 0.08, 0.05), "#7a2a10", "#3a1206", rough=0.7, coat=0.0)


@dish("fried-chicken", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=RED)
    f.drumstick(-2.8, 3.8, w, turn=24, size=1.35, colour="#a8581a", second="#6a2c0a", crisp=0.13)
    f.drumstick(-1.6, -3.6, w, turn=-16, size=1.35, colour="#a04f16", second="#642808", crisp=0.13)
    f.drumstick(4.6, 0.6, w + 0.9, turn=70, size=1.25, colour="#ac5e1e", second="#6a2c0a", crisp=0.13)
    f.lime(-8.0, -1.6, w + 0.5, r=1.7)


@dish("grilled-chicken", 23.6)
def _():
    bed, w = on_plate(11.8, "sand", leaf=True)
    f.drumstick(-2.0, 2.8, w, turn=14, size=1.6, colour="#a8480f", second="#3f1505", crisp=0.05)
    f.drumstick(1.2, -4.0, w, turn=-10, size=1.5, colour="#a0420c", second="#3a1204", crisp=0.05)
    f.lime(7.6, 0.6, w + 0.2, r=1.7)
    f.saucer_bowl(-6.4, -5.2, w, r=2.3, sauce="#5a2408")


@dish("scallion-pancake", 22.0)
def _():
    bed, w = on_plate(11.0, "indigo")
    f.flatbread(0, 0, w, 7.9, "scallion", cut=6, gap=0.34, flecks="#5f8a2c", turn=42)
    cuts = [math.radians(42 + 60 * i) for i in range(3)]
    seeds = [(x, y) for x, y in k.spread(84, 6.6) if min(abs(x * math.sin(a) - y * math.cos(a)) for a in cuts) > 0.4]
    f.chunks(seeds, w + 0.7, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("omelette", 23.0)
def _():
    bed, w = on_plate(11.5, "blue")
    seed = 3.0

    def paint(px, py, t):
        n = k.fractal((px * 0.5 + seed, py * 0.5, 0), 1.0)
        return f.tone(f.tone("#f0b832", "#d98f1c", 0.5 + n), "#8a4a10", 0.9 * max(0.0, k.fractal((px * 1.2 + seed, py * 1.2, 2), 1.0)) + 0.4 * max(0.0, t - 0.8) / 0.2)

    f.put(k.sheet(f._around(160, 8.2, 6.4, 2.1, 0.12, 2), f.material("#ffffff", rough=0.34, sss=0.25, coat=0.45, paint=True, bump=[("noise", 2.2, 0.14), ("cells", 3.0, 0.04)]), rings=50, lift=lambda x, y: 1.1 * max(0.0, 1 - (x / 8.6) ** 2 - (y / 6.8) ** 2) ** 0.5 + 0.35 * k.fractal((x * 0.5, y * 0.5, 0), 1.0), paint=paint), 0, 0, w + 0.2, 10)
    f.drizzle([(-6, 2), (-3, -2), (-0.6, 2.6), (2, -2.4), (4.6, 2), (6, -1)], w + 1.4, "#a82a0c", r=0.26)
    f.coriander(0.4, 0.6, w + 1.8, size=1.1)


@dish("pineapple-cake", 18.0)
def _():
    k.rim(9.0, 2)
    for x, y, t in ((-4.0, 2.6, 8), (3.8, 2.0, -6), (-0.4, -4.0, 3)):
        f.slab_of(x, y, 0, 6.6, 5.2, 2.2, "#e0ae5a", crust="#c98a34", turn=t, soft=0.08, rough=0.5, bump=("noise", 3.0, 0.03))


# ---------------------------------------------------------------- India, Pakistan, Sri Lanka, Myanmar


@dish("butter-chicken", 19.0)
def _():
    spots = [(-3.0, 2.4, 2.0), (2.6, 2.8, 2.0), (3.0, -2.4, 2.0), (-2.8, -2.8, 2.0)]
    z, r = soup("#c9500f", "#dd7426", r=9.3, h=6.0, glaze="steel", around=spots, oil=260, oil_colour="#b83408", sss=0.25)
    f.chunks([(-3.0, 2.4), (2.6, 2.8), (3.2, -2.4), (-2.8, -2.8), (0.2, 0.2), (5.4, 0.4)], z - 0.55, (2.1, 1.7, 1.35), "#b84a12", "#7a2406", rough=0.24, coat=0.8, uneven=0.25)
    swirl = [((0.6 + 0.42 * i) * math.cos(i * 0.52) * 1.25, (0.6 + 0.42 * i) * math.sin(i * 0.52) * 1.1) for i in range(14)]
    f.drizzle(swirl, z + 0.55, "#fbf0dc", r=0.17)
    f.coriander(-0.4, 0.6, z + 1.2, size=1.1)


@dish("biryani", 23.6)
def _():
    bed, w = on_plate(11.8, "steel")
    top = f.rice(8.0, h=2.9, z=w, tones=("#f6e9c4", "#eeb441", "#fbf4e2", "#e6912a", "#f8efd6"), length=0.56, cover=3.8)
    f.drumstick(-1.0, 0.6, w + 1.9, turn=24, size=1.3, colour="#a0440f", second="#4a1a06", crisp=0.05)
    f.chunks([(1.8, -4.4), (-4.6, -3.0)], lambda x, y: top(x, y) - 0.7, (1.9, 1.5, 1.2), "#8a3a10", "#4a1a06")
    f.egg(4.9, -0.6, w + 1.7, turn=70, size=1.1)
    f.shallots(k.off(k.spread(70, 5.6), 4.9, -0.6, 3.5), lambda x, y: top(x, y) + 0.1)
    f.basil(-4.2, 3.6, w + 2.4, turn=30, size=0.9, colour="#4a8a34")
    f.coriander(3.8, 4.0, w + 2.0, size=1.0)


@dish("dosa", 28.0)
def _():
    bed, w = on_plate(13.6, "steel")
    f.dosa(-0.4, 1.6, w + 0.4, 16, 26.0, 2.5)
    for x, y, c, rough in ((-5.4, -6.4, "#f3eddc", 0.4), (0.8, -7.4, "#a8300f", 0.25), (6.6, -5.0, "#b87420", 0.08)):
        f.saucer_bowl(x, y, w, r=2.9, colour="steel", sauce=c, rough=rough)
    f.leaf(1.6, 0.6, "#2f5f22", -5.6, -6.2, w + 1.1, 40)
    f.leaf(1.6, 0.6, "#2f5f22", 6.4, -4.8, w + 1.1, 160)


@dish("puri-set", 26.0)
def _():
    bed, w = on_plate(13.0, "steel")
    f.puffed(-5.4, 3.6, w, 5.3, turn=30)
    f.puffed(5.3, 4.4, w, 4.9, turn=120)
    z = f.saucer_bowl(-3.6, -6.0, w, r=4.1, colour="steel", sauce="#8a3f12", rough=0.12)
    f.chunks(k.spread(26, 2.9, x=-3.6, y=-6.0), z - 0.35, (0.72, 0.64, 0.58), "#c08a42", "#8a5a20", rough=0.25, uneven=0.08, coat=0.8)
    f.coriander(-3.4, -5.6, z + 0.4, size=0.8)
    f.onion([(5.2, -5.4), (6.8, -4.4), (6.4, -6.6), (4.4, -7.0)], w, r=1.4)
    f.lime(8.6, -2.6, w + 0.3, r=1.4)


@dish("paneer-curry", 19.0)
def _():
    spots = [(-3.2, 2.6, 1.5), (2.8, 3.0, 1.5), (3.6, -2.2, 1.5), (-2.8, -3.0, 1.5), (0, 0, 1.5)]
    z, r = soup("#c2480c", "#d96a1e", r=9.3, h=6.0, glaze="clay", around=spots, oil=260, oil_colour="#b83408", sss=0.25)
    f.cubes([(-3.2, 2.6), (2.8, 3.0), (3.8, -2.2), (-2.8, -3.0), (0.2, 0.0), (-5.6, -0.4), (0.4, 5.6), (5.8, 0.8), (0.8, -5.4)], z - 0.5, 1.4, "#f7efdc", second="#efdcb4", rough=0.4, coat=0.35, tilt=16)
    f.drizzle([((0.7 + 0.42 * i) * math.cos(i * 0.52 + 1), (0.7 + 0.42 * i) * math.sin(i * 0.52 + 1)) for i in range(13)], z + 0.2, "#fbf0dc", r=0.15)
    f.coriander(1.4, 1.2, z + 1.3, size=1.1)


@dish("lentil-curry", 19.0)
def _():
    z, r = soup("#c98a1a", "#dba53a", r=9.3, h=6.0, glaze="steel", oil=200, oil_colour="#b85a0c", sss=0.25)
    f.chunks(k.spread(210, r * 0.92, tries=3), z - 0.16, (0.42, 0.42, 0.22), "#dda73a", "#c08420", rough=0.3, uneven=0.08, coat=0.8)
    f.dried_chillies([(-1.8, 1.4), (1.4, -0.6), (0.6, 2.6)], z + 0.3)
    for x, y, t in ((2.4, 1.8, 40), (-2.6, -1.4, 200), (-0.4, 0.4, 120), (1.0, -2.8, -40)):
        f.leaf(1.9, 0.75, "#2f5a22", x, y, z + 0.6, t, (6, 0), curl=0.3, coat=0.6)
    f.chunks(k.spread(70, 3.6), z + 0.3, (0.11, 0.1, 0.09), "#1f130c", "#0f0906", rough=0.4, coat=0.4)
    f.coriander(3.2, -2.6, z + 0.6, size=0.9)


@dish("egg-hopper", 17.6)
def _():
    _hopper(egg=True)


@dish("hopper", 17.6)
def _():
    _hopper(egg=False)


def _hopper(egg):
    r = 8.8
    k.rim(r, 4.0)
    n, rings = 300, 120
    o = k.rng.uniform(-40, 40, 3)
    verts, colours = [(0, 0, 0.5)], [f.tone("#faf3e2", "#f3e6c8", 0.3)]
    for i in range(1, rings + 1):
        t = i / rings
        for a in np.linspace(0, k.TAU, n, endpoint=False):
            lace = k.fractal((math.cos(a) * 9 + o[0], math.sin(a) * 9 + o[1], t * 7), 1.0)
            edge = 1 + 0.05 * k.fractal((math.cos(a) * 2 + o[0], math.sin(a) * 2, 0), 1.0) + 0.03 * lace * (t > 0.9)
            q = r * t * edge
            verts.append((q * math.cos(a), q * math.sin(a), 0.5 + 3.5 * t**3.2 + 0.08 * lace * t))
            brown = max(0.0, (t - 0.5) / 0.5) ** 1.5 + 0.5 * lace * t
            colours.append(f.tone(f.tone("#faf3e2", "#d99a44", brown * 1.5), "#7f3f0f", max(0.0, brown - 0.72) * 2.2))
    faces = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)] + [tuple(v + 1 for v in g) for g in f._grid(rings, n, True)]
    f.slab(f.put(k.mesh(verts, faces, f.material("#ffffff", rough=0.4, sss=0.3, sss_scale=0.3, coat=0.25, paint=True, bump=[("cells", 3.4, 0.07), ("noise", 5.0, 0.03)]), paint=colours), 0, 0, 0), 0.12)
    if egg:
        f.fried_egg(0, 0, 0.7, r=4.4, crisp=0.25)
        f.chunks(k.spread(60, 3.6), 1.1, (0.08, 0.07, 0.05), "#2a1a10", "#140c06", rough=0.7, coat=0.0)


@dish("rice-and-curry", 25.0)
def _():
    bed, w = on_plate(12.5, "white", leaf=True)
    f.rice(5.0, h=2.9, x=0, y=0.6, z=w, tones=("#e9cdb0", "#dcb892", "#f0dcc4"))
    places = ring(6, 7.4, 90)
    f.sauce(2.7, 2.3, "#c98a1a", "#a8660c", x=places[0][0], y=places[0][1], z=w, h=0.9)
    f.chunks(k.spread(9, 2.0, x=places[1][0], y=places[1][1]), w, (1.2, 1.0, 0.9), "#7a3210", "#451806")
    f.greens(places[2][0], places[2][1], w, r=2.0, leaves=6, stalks=5)
    f.chunks(k.spread(70, 1.9, x=places[3][0], y=places[3][1]), lambda x, y: w + 0.4, (0.4, 0.3, 0.2), "#e07a34", "#c0501c", rough=0.6, coat=0.1)
    f.sauce(2.6, 2.2, "#8a1c0a", "#5a0f04", x=places[4][0], y=places[4][1], z=w, h=1.0, seeds="#d98a4a")
    f.beans(k.spread(10, 1.8, x=places[5][0], y=places[5][1]), w, length=2.6, r=0.27, turn=30, spread=50)
    f.put(k.sheet(f._around(100, 3.6, 3.4, 2, 0.05, 4), f.material("#e6b45a", rough=0.45, coat=0.25, vary=("#c98a30", 0.7), bump=[("cells", 1.7, 0.16)]), rings=20, lift=lambda x, y: 0.5 * math.sin(x * 0.9) * math.cos(y * 1.1)), 1.6, 3.0, w + 3.2, 0, (10, 10))


@dish("chopped-roti", 23.4)
def _():
    bed, w = on_plate(11.7, "sand")
    top = lambda x, y: w + 2.0 * (1 - (math.hypot(x, y) / 9.4) ** 2)
    strip = [f.material(c, rough=0.42, coat=0.35, sss=0.15, vary=("#8a4c18", 0.9), bump=("noise", 4.0, 0.05)) for c in ("#dcae62", "#cf9a4a", "#e6c07a")]
    f.put(k.lump((7.6, 7.6, 1.3), strip[1], rough=0.05, flat=0.02), 0, 0, w)
    for x, y in k.spread(230, 7.6, tries=2):
        f.slab(f.put(k.sheet(f._around(24, between(0.8, 1.5), between(0.3, 0.5), 7), k.pick(strip), rings=5, lift=lambda px, py: 0.12 * math.sin(px * 2.6)), x, y, top(x, y) + between(0, 0.4), between(0, 360), (between(-28, 28), between(-24, 24))), 0.16)
    f.shreds(k.spread(50, 6.8), lambda x, y: top(x, y) + 0.3, "#e8761c", 2.0, 0.13)
    f.beans(k.spread(26, 6.8), lambda x, y: top(x, y) + 0.3, length=1.2, r=0.2, spread=180)
    f.chunks(k.spread(26, 6.0), lambda x, y: top(x, y) + 0.2, (0.85, 0.7, 0.55), "#a8622c", "#6a3410", rough=0.35)
    f.chunks(k.spread(30, 6.4), lambda x, y: top(x, y) + 0.3, (0.6, 0.5, 0.3), "#f3c84a", "#dda32c", rough=0.4, coat=0.3)
    f.chilli_rings(k.spread(9, 6.0), lambda x, y: top(x, y) + 0.5)


@dish("coconut-sambol", 15.4)
def _():
    z, r = f.bowl(7.6, 4.6, "iron", fill=0.6)
    f.chunks(k.spread(620, r * 0.9, tries=1), lambda x, y: z - 0.6 + 1.5 * (1 - (math.hypot(x, y) / r) ** 2), (0.42, 0.13, 0.08), "#e8793a", "#c8421a", rough=0.6, coat=0.1, uneven=0.3, crust=("#fbe6cc", 1.6, 0.52, 0.6))
    f.chilli_rings(k.spread(6, 4.0), z + 1.0)
    f.lime(1.6, 0.8, z + 0.6, r=1.3, tip=(10, 10))
    f.leaf(2.2, 0.8, "#2f5a22", -2.4, 1.0, z + 1.3, 30)


@dish("minced-kebab", 23.4)
def _():
    bed, w = on_plate(11.7, "white", band=GREEN)
    crust = lambda v, push: f.tone("#7a3f18", "#3f1a08", 0.5 + 1.6 * push + 0.5 * k.fractal(v * 3 + 2, 1.0))
    for x, y, r_ in ((-4.5, 3.8, 4.4), (3.9, -0.4, 4.5)):
        f.put(k.lump((r_, r_ * 0.94, 1.15), f.material("#ffffff", rough=0.42, coat=0.45, coat_rough=0.2, paint=True, bump=[("noise", 2.4, 0.16), ("cells", 3.0, 0.08)]), rough=0.1, scale=1.6, flat=0.4, level=6, paint=crust), x, y, w + 0.6)
    f.tomato(-6.4, -3.8, w, r=1.7)
    f.tomato(-3.6, -6.2, w, r=1.7)
    f.onion([(6.4, 5.6), (5.0, 6.6), (7.4, 4.0)], w + 0.2, r=1.5)
    f.lime(6.8, -6.0, w + 0.2, r=1.6)
    f.saucer_bowl(1.6, -7.8, w, r=2.3, sauce="#5f8a34", rough=0.3)


@dish("seekh-kebab", 24.0)
def _():
    bed, w = on_plate(12.0, "steel")
    char = lambda u, a, big, fine: f.tone(f.tone("#9a5424", "#6a3010", 0.5 + big), "#1f0d05", 1.2 * max(0.0, fine) + 0.5 * max(0.0, big))
    f.rolls([(-0.6, 4.2, 8), (-0.2, 0.8, 5), (0.0, -2.6, 9)], w, r=1.25, length=15.5, ends="#7a4020", filling="#4a2008", blister=1.0, paint=char, coat=0.55)
    f.onion([(-7.6, -6.0), (-6.0, -7.0), (-7.0, -5.0)], w, r=1.4)
    f.lime(7.4, -5.4, w + 0.2, r=1.6)
    f.coriander(-2.2, -7.2, w + 0.4, size=1.05)
    f.saucer_bowl(3.6, -7.4, w, r=2.2, colour="steel", sauce="#6f9a44", rough=0.3)


@dish("naan", 23.6)
def _():
    bed, w = on_plate(11.8, "iron")
    f.flatbread(-1.0, 2.2, w, 8.6, "naan", turn=24, squash=0.66)
    f.flatbread(0.8, -1.8, w + 0.9, 8.8, "naan", turn=8, squash=0.66)
    f.chunks(k.spread(60, 6.4, x=0.8, y=-1.6, squash=0.7), w + 2.0, (0.2, 0.12, 0.06), "#3a7a2a", "#24541a", rough=0.6, coat=0.05)
    f.chunks(k.spread(40, 6.4, x=0.8, y=-1.6, squash=0.7), w + 2.0, (0.16, 0.08, 0.05), "#1c120c", "#0c0705", rough=0.5, coat=0.1)


@dish("samosa", 23.2)
def _():
    bed, w = on_plate(11.6, "blue")
    seed = 5.0

    def paint(px, py, t):
        n = k.fractal((px * 0.7 + seed, py * 0.7, 0), 1.0)
        return f.tone(f.tone("#dba455", "#b8701f", 0.5 + n), "#7a3a0c", 0.8 * max(0.0, k.fractal((px * 2 + seed, py * 2, 1), 1.0)) + 0.35 * max(0.0, t - 0.88) / 0.12)

    for cx, cy, turn in ((-4.6, 3.0, 10), (4.0, 3.8, 200), (0.0, -3.4, -14)):
        corners = [(0, 4.9), (-4.6, -2.9), (4.6, -2.9)]
        path = []
        for i in range(3):
            a, b = np.array(corners[i]), np.array(corners[(i + 1) % 3])
            path += [tuple(a + (b - a) * t) for t in np.linspace(0.07, 0.93, 34)]
        f.put(k.sheet(path, f.material("#ffffff", rough=0.4, coat=0.4, coat_rough=0.2, paint=True, bump=[("cells", 2.4, 0.09), ("noise", 5.0, 0.04)]), rings=40, lift=lambda x, y: 2.7 * max(0.0, 1 - (max(-y - 2.7, 0.866 * x + 0.5 * y - 2.5, -0.866 * x + 0.5 * y - 2.5) + 2.6) / 2.6) ** 0.55 if max(-y - 2.7, 0.866 * x + 0.5 * y - 2.5, -0.866 * x + 0.5 * y - 2.5) > -2.6 else 2.7, paint=paint), cx, cy, w, turn)
    f.saucer_bowl(6.6, -5.0, w, r=2.6, sauce="#4f7a2c", rough=0.3)
    f.coriander(-7.0, -4.8, w + 0.2, size=1.1)


@dish("fish-noodles", 19.4)
def _():
    z, r = soup("#b0762a", "#cb9848", glaze="celadon", around=[(-3.6, 2.8, 2.2), (3.8, 2.8, 1.6)], oil=260, oil_colour="#c98a1c", sss=0.3)
    f.noodles(6.2, 1.9, z=z - 1.0, colour="#f7f1e2", thick=0.11, bundles=32, each=8, dip=1.0, heap=False, y=-0.6)
    f.egg(-3.8, 3.0, z - 0.8, turn=150)
    f.nuggets([(4.0, 3.0), (5.0, 0.6)], z, (1.5, 1.2, 0.7), "#d9a044", dark="#a8641c")
    f.lime(4.6, -3.6, z - 0.4, r=1.5)
    f.shallots(k.spread(30, 1.8, x=0.4, y=0.6), z + 1.0)
    f.coriander(-1.6, -2.4, z + 1.0, size=1.1)
    f.chunks(k.spread(40, 2.4), z + 1.0, (0.13, 0.11, 0.05), "#a8200c", "#6a1206", rough=0.5, coat=0.1)


@dish("clear-noodles", 19.4)
def _():
    z, r = soup("#b08a44", "#caa868", glaze="white", band=BLUE, inside=BLUE, around=[(-3.8, 2.8, 1.8), (-0.6, 4.6, 1.8), (4.2, 2.4, 2.0)], oil=180, oil_colour="#d9bc70", alpha=0.84)
    f.ribbons(6.4, 1.7, z=z - 1.0, colour="#f7f1e2", second="#e9dec4", wide=0.5, count=80, y=-0.8)
    ball = f.material("#ecdcc0", rough=0.35, sss=0.5, sss_scale=0.4, coat=0.5, vary=("#dcc49c", 0.8), bump=("noise", 3.0, 0.03))
    for x, y in ((-3.9, 2.9), (-0.8, 4.8), (-5.4, 0.0)):
        f.put(k.lump((1.55, 1.5, 1.45), ball, rough=0.04), x, y, z + 0.2)
    f.slices("chicken", f.fan(4, 3.6, 2.6, -40, 1.1), z, w=1.8, h=4.0, thick=0.4)
    f.bokchoy(0.2, -5.0, z + 0.1, 14, 0.88)
    f.shallots(k.spread(22, 1.5, x=-0.2, y=0.4), z + 0.9)
    f.spring_onion(k.spread(40, 4.6), z + 0.7)


@dish("dry-noodles", 21.6)
def _():
    z, r = f.bowl(10.6, 5.4, "sand", fill=0.5)
    f.noodles(8.0, 2.5, z=z - 0.2, colour="#eccb74", second="#cf9a3c", thick=0.16, bundles=56, each=7, rough=0.2)
    top = lambda x, y: z + 1.9 * (1 - (math.hypot(x, y) / 9.4) ** 2)
    f.slices("charsiu", f.fan(5, -3.6, 3.4, 40, 1.2), lambda x, y: top(x, y) + 0.1, w=2.2, h=4.4)
    f.chunks(k.spread(56, 2.4, x=2.4, y=1.0), lambda x, y: top(x, y) + 0.2, (0.6, 0.45, 0.36), "#6a3214", "#3d1a08", rough=0.35, uneven=0.4)
    with f.over(top, 0.45):
        f.bokchoy(-2.4, -4.9, 0, 6, 0.9)
    f.shallots(k.spread(40, 2.0, x=1.0, y=2.4), lambda x, y: top(x, y) + 0.5)
    f.spring_onion(k.spread(46, 5.0), lambda x, y: top(x, y) + 0.3)


@dish("wonton-noodles", 21.6)
def _():
    z, r = f.bowl(10.6, 5.4, "white", band=RED, inside=RED, fill=0.5)
    f.noodles(8.0, 2.4, z=z - 0.2, colour="#e6bc52", second="#c48a26", thick=0.1, bundles=70, each=9, wave=0.06, rough=0.2)
    top = lambda x, y: z + 1.8 * (1 - (math.hypot(x, y) / 9.4) ** 2)
    f.slices("charsiu", f.fan(6, -2.6, 3.0, 24, 1.3), lambda x, y: top(x, y) + 0.1, w=2.3, h=4.8)
    for x, y in ((3.8, -2.4), (1.0, -4.8), (5.6, 0.8)):
        f.dumpling(x, y, top(x, y) - 0.4, r=1.75, pleats=9, colour="#f0dfb4", twist=0.6, knot=False)
    with f.over(top, 0.45):
        f.bokchoy(-6.6, -3.2, 0, 0, 0.84)
    f.spring_onion(k.spread(30, 4.4), lambda x, y: top(x, y) + 0.4)


# ---------------------------------------------------------------- plain food


@dish("rice", 17.6)
def _():
    z, r = f.bowl(8.8, 7.0, "white", band=BLUE, inside=BLUE, fill=0.7)
    f.rice(r * 0.94, stray=0, h=2.8, z=z - 0.5)


@dish("mixed-rice", 23.6)
def _():
    bed, w = on_plate(11.8, "green")
    f.rice(5.0, h=3.0, x=-0.4, y=3.2, z=w)
    f.greens(-5.6, -3.0, w, r=1.8, leaves=9, stalks=7, turn=60, size=0.9)
    f.chunks(k.spread(7, 2.5, x=1.2, y=-5.4), w, (1.7, 1.35, 1.1), "#8a3a12", "#4f1c06", coat=0.8)
    f.egg(6.4, 2.0, w + 0.2, turn=70, size=1.05)
    f.tofu_puffs([(5.4, -3.4), (7.0, -1.6)], w + 0.1, 1.15)
    f.shallots(k.spread(24, 1.8, x=-0.4, y=3.4), w + 3.1)


@dish("congee", 18.8)
def _():
    z, r = soup("#f0e6d0", "#e6d7b6", r=9.2, h=6.6, glaze="blue", around=[(-3.0, 2.4, 2.2)], sss=0.5)
    f.rice(1, h=0.1, z=z - 2)
    grain = f._grain(f.material("#fbf5e6", rough=0.35, sss=0.6, coat=0.4), 0.3)
    for x, y in k.spread(230, r * 0.94, tries=1):
        f.put(grain, x, y, z + 0.02, between(0, 360), (0, between(-10, 10)))
    f.egg(-3.0, 2.6, z - 0.9, turn=30, yolk="#4a5a34", tea=True)
    f.rolls([(3.4, 3.0, 40), (4.6, 1.4, 48)], z - 0.4, r=1.0, length=5.4, colour="#cf9240")
    f.shreds(k.spread(40, 1.6, x=0.6, y=-2.4), z + 0.3, "#d9b066", 1.8, 0.09)
    f.spring_onion(k.spread(34, 3.6, y=-0.8), z + 0.4)


@dish("fried-egg", 21.6)
def _():
    bed, w = on_plate(10.8, "indigo")
    f.fried_egg(-3.7, 2.8, w, r=4.15, turn=20, crisp=1.15)
    f.fried_egg(3.8, -3.0, w, r=4.05, turn=130, crisp=1.15)


@dish("boiled-egg", 20.4)
def _():
    bed, w = on_plate(10.2, "celadon")
    for x, y, a in ring(3, 4.1, 30):
        f.egg(x, y, w, turn=a + 180, size=1.4)


@dish("half-boiled-eggs", 14.0)
def _():
    k.rim(7.0, 3.0)
    f.saucer_bowl(0, 0, 0, r=7.0, colour="white", sauce="#f3ecd9", rough=0.1)
    for x, y in ((-1.9, 0.7), (2.0, -0.6)):
        f.put(k.lump((2.0, 1.9, 0.95), f.material("#f08c14", rough=0.1, sss=0.4, coat=1.0, vary=("#ffae34", 0.5)), rough=0.03), x, y, 1.3)
    f.sauce(2.4, 0.7, "#3a1706", "#200b02", x=0.6, y=2.4, z=1.08, h=0.12, turn=14)
    f.chunks(k.spread(60, 4.4), 1.4, (0.08, 0.07, 0.05), "#2a1a10", "#140c06", rough=0.7, coat=0.0)


@dish("greens", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=GREEN)
    f.greens(0.4, 0.4, w, r=6.4, leaves=26, stalks=30, turn=16, squash=0.72)
    f.chilli_rings(k.spread(12, 5.0, squash=0.7), w + 2.6)
    for x, y in k.spread(16, 5.0, squash=0.7):
        f.put(k.lump((0.42, 0.32, 0.18), f.material("#ecd6a4", rough=0.35, sss=0.3, coat=0.5, vary=("#c9964c", 1.0)), rough=0.2, level=3), x, y, w + 2.6, between(0, 360))


@dish("tofu", 22.0)
def _():
    bed, w = on_plate(11.0, "stone")
    for x, y, t in ((-3.4, 2.2, 4), (3.2, 2.6, -6), (-2.8, -4.0, 8), (3.8, -3.6, 2)):
        f.slab_of(x, y, w, 5.4, 4.6, 2.3, "#f8f1df", turn=t, soft=0.05, rough=0.24, coat=0.6, bump=("noise", 1.6, 0.02))
    f.sauce(6.4, 5.4, "#4a1f08", "#2f1204", z=w + 0.02, h=0.3, lumpy=0.3, rough=0.05)
    f.spring_onion(k.spread(46, 4.6), w + 2.4)


@dish("fried-tofu", 22.4)
def _():
    bed, w = on_plate(11.2, "white", band=RED)
    f.tofu_puffs(k.apart(k.spread(13, 6.4, x=-0.8, y=1.0), 3.4, 8.2, [(5.8, -6.0, 4.9), (-6.4, -5.2, 3.6)]), w, 1.5)
    f.saucer_bowl(5.8, -6.0, w, r=2.8, sauce="#a82a0c")
    f.coriander(-6.4, -5.2, w + 0.4, size=1.1)


@dish("grilled-fish", 26.0)
def _():
    bed, w = on_plate(13.0, "white", leaf=True, band=GREEN)
    f.fish(-0.2, 1.0, w, turn=14, size=1.12)
    f.lime(6.4, -5.6, w, r=1.8)
    f.sauce(3.0, 2.2, *SAMBAL, x=-3.6, y=-6.2, z=w, h=1.1, seeds="#c98444")
    f.shallots(k.spread(16, 2.0, x=1.2, y=1.6), w + 2.6)


@dish("salmon", 23.4)
def _():
    bed, w = on_plate(11.7, "stone")
    seed = 11.0

    def paint(px, py, t):
        wave = math.sin((px * 1.0 + abs(py) * 0.55 + 0.4 * k.fractal((px * 0.5 + seed, py, 0), 1.0)) * 3.0)
        base = f.tone("#ea7a48", "#d95a2a", 0.5 + k.fractal((px * 0.5 + seed, py * 0.5, 1), 1.0))
        return f.tone(f.tone(base, "#f8cdb0", (wave - 0.7) / 0.25), "#a8501c", 0.7 * max(0.0, k.fractal((px * 0.6, py * 0.6 + seed, 2), 1.0)) + 0.5 * max(0.0, t - 0.88) / 0.12)

    f.slab(f.put(k.sheet(f._around(160, 6.8, 3.3, 3.0, 0.07, 2), f.material("#ffffff", rough=0.24, sss=0.4, sss_scale=0.3, coat=0.7, paint=True, bump=("noise", 1.6, 0.06)), rings=60, lift=lambda x, y: 1.5 - 0.08 * y * y, paint=paint), -0.4, 1.2, w + 0.6, 12), 1.5)
    f.lime(6.6, -4.2, w + 0.2, r=1.7, colour="#d9c234", rind="#d9b41c")
    f.beans(k.spread(9, 1.9, x=-2.0, y=-5.4), w, length=5.0, r=0.32, turn=10, spread=10)
    f.coriander(-0.6, 1.6, w + 2.2, size=1.0)


@dish("prawns", 23.4)
def _():
    bed, w = on_plate(11.7, "indigo")
    for x, y, a in ring(6, 6.2, 8, 330):
        f.prawn(x, y, w, turn=a + 100, size=1.04)
    f.prawn(-0.6, 0.2, w + 0.1, turn=60, size=1.12)
    f.lime(8.2, -3.0, w + 0.4, r=1.6)
    f.coriander(1.4, -1.9, w + 0.4, size=0.75, sprigs=4)


@dish("chilli-prawns", 22.6)
def _():
    bed, w = on_plate(11.3, "white", band=GREEN)
    f.sauce(8.2, 7.6, "#a01c08", "#6a0d04", z=w, h=1.0, lumpy=0.2, scale=0.8, seeds="#d98a4a", rough=0.1)
    for x, y, a in ring(6, 5.4, 20):
        f.prawn(x, y, w + 0.6, turn=a + 100, size=0.98, colour="#dc4a1c")
    f.prawn(-0.5, 0.1, w + 0.8, turn=60, size=1.0, colour="#dc4a1c")
    f.onion([(4.4, 2.6), (-3.4, -4.0), (-2.6, 4.2)], w + 1.2, r=0.8)
    f.coriander(1.4, -1.9, w + 1.2, size=0.75, sprigs=4)


@dish("steak", 24.0)
def _():
    bed, w = on_plate(12.0, "iron")
    seed = 4.0

    def paint(px, py, t):
        heat = k.fractal((px * 0.5 + seed, py * 0.5, 0), 1.0)
        bars = math.exp(-((((px * 0.75 + py) % 2.3) - 1.15) / 0.26) ** 2)
        return f.tone(f.tone("#7a3a1c", "#4a1e0c", 0.5 + heat), "#180a05", 0.85 * bars + 0.6 * max(0.0, t - 0.88) / 0.12)

    shape_ = k.curve_through([(-6.2, 0.6, 0), (-4.4, 3.8, 0), (0.4, 4.3, 0), (4.8, 3.2, 0), (6.4, 0.2, 0), (4.6, -3.0, 0), (0.0, -3.9, 0), (-4.6, -3.0, 0), (-6.2, 0.6, 0)], 160)[:-1, :2]
    f.slab(f.put(k.sheet(shape_, f.material("#ffffff", rough=0.28, coat=0.65, paint=True, bump=[("noise", 2.2, 0.12), ("noise", 8.0, 0.03)]), rings=60, lift=lambda x, y: 0.3 * k.fractal((x * 0.3, y * 0.3, 1), 1.0), paint=paint), -1.6, 1.4, w + 1.4, 12), 1.7)
    f.cubes([(5.6, -4.8), (7.2, -3.0), (3.4, -6.4)], w, 1.25, "#e0b45a", second="#b8802a", rough=0.45, soft=0.5, tilt=20)
    f.beans(k.spread(8, 1.8, x=-3.8, y=-6.0), w, length=4.8, r=0.3, turn=14, spread=12)


@dish("sausages", 22.8)
def _():
    bed, w = on_plate(11.4, "yellow")
    skin = lambda u, a, big, fine: f.tone(f.tone("#a8421c", "#7a240c", 0.5 + big), "#3a0f05", 1.0 * max(0.0, big - 0.12) + 0.3 * max(0.0, fine))
    f.rolls([(-0.4, 3.8, 10), (0, 0.4, 6), (0.2, -3.0, 11)], w, r=1.42, length=12.5, ends="#8a3214", filling="#5a1c08", blister=0.2, paint=skin, coat=0.9, rough=0.18)


@dish("meatballs", 20.4)
def _():
    z, r = f.bowl(9.8, 5.0, "stone", fill=0.5)
    f.liquid(r, z, "#5a2a0e", "#7a3e18", scale=0.5)
    ball = f.material("#7a4a2c", rough=0.3, sss=0.15, coat=0.7, vary=("#5a321a", 1.0), bump=[("noise", 3.0, 0.1), ("cells", 4.0, 0.05)])
    for x, y in k.apart(k.spread(11, 5.8), 4.0, 6.3):
        s = between(1.75, 2.05)
        f.put(k.lump((s, s, s * 0.95), ball, rough=0.07), x, y, z + 0.8)
    f.spring_onion(k.spread(30, 5.4), z + 2.8)


@dish("herb-salad", 23.0)
def _():
    bed, w = on_plate(11.5, "sand")
    top = lambda x, y: w + 1.8 * (1 - (math.hypot(x, y) / 9.4) ** 2)
    f.noodles(6.4, 1.5, z=w, colour="#f3ecd8", thick=0.09, bundles=26, each=8)
    f.sprouts(k.spread(40, 6.8), top)
    for x, y in k.spread(34, 7.0):
        f.leaf(between(2.6, 4.4), between(1.4, 2.2), k.pick(["#3f7a2c", "#5a9a3a", "#2f6322"]), x, y, top(x, y) + 0.3, between(0, 360), (between(-20, 20), between(-20, 20)), curl=between(-0.6, 0.6), wilt=0.35, coat=0.35)
    f.shreds(k.spread(50, 6.6), lambda x, y: top(x, y) + 0.6, "#e8761c", 2.6, 0.12)
    f.onion(k.spread(9, 6.2), lambda x, y: top(x, y) + 0.8, r=1.1)
    f.chilli_rings(k.spread(12, 6.4), lambda x, y: top(x, y) + 1.0)
    f.lime(7.8, -4.4, w + 0.4, r=1.6)


@dish("fruit-salad", 22.6)
def _():
    bed, w = on_plate(11.3, "celadon")
    top = lambda x, y: w + 1.2 * (1 - (math.hypot(x, y) / 9) ** 2)
    f.sauce(7.8, 7.2, "#3f1706", "#250b03", z=w, h=0.7, lumpy=0.2, scale=0.7, rough=0.07)
    spots = k.apart(k.spread(32, 6.4), 2.25, 7.3)
    for i, (colour, second) in enumerate((("#edc23a", "#d99f1c"), ("#c8d98a", "#9fbb52"), ("#f3ecd4", "#dcd0a4"))):
        f.cubes(spots[i:27:3], top, 1.05, colour, second=second, rough=0.18, coat=0.8, sss=0.6, tilt=24, soft=0.42)
    f.tofu_puffs(spots[27:], top, 1.0)
    f.sauce(4.0, 3.4, "#4a1c08", "#2c0e04", x=0.4, y=0.6, z=w + 0.7, h=0.6, lumpy=0.5, rough=0.06)
    f.chunks(k.spread(260, 6.6, tries=1), lambda x, y: top(x, y) + 1.1, (0.24, 0.18, 0.15), "#c89652", "#94632a", rough=0.6, coat=0.05)


# ---------------------------------------------------------------- bread and sweet things


@dish("bread", 20.0)
def _():
    k.rim(10.0, 3)
    for i, (x, y, t) in enumerate(((-2.6, 2.4, 8), (0.0, 0.0, 2), (2.8, -2.4, -6))):
        f.slab_of(x, y, i * 1.0, 10.2, 9.8, 1.3, "#f0dcb0", crust="#a8601c", turn=t, soft=0.03, rough=0.62, coat=0.02, bump=[("cells", 3.4, 0.09), ("noise", 5.0, 0.05)])


@dish("bun", 13.6)
def _():
    k.rim(6.8, 2)
    f.bun(0, 0, 0, 6.4, high=0.6)


@dish("burger", 14.0)
def _():
    k.rim(7.0, 3)
    f.lettuce(0, 0, 1.0, 6.9)
    crust = lambda v, push: f.tone("#6f3a18", "#33180a", 0.5 + 1.6 * push + 0.5 * k.fractal(v * 3 + 2, 1.0))
    f.put(k.lump((6.35, 6.3, 0.8), f.material("#ffffff", rough=0.45, coat=0.4, coat_rough=0.2, paint=True, bump=[("noise", 2.4, 0.14), ("cells", 3.0, 0.07)]), rough=0.05, scale=1.6, paint=crust), 0, 0, 1.9)
    cheese = f.material("#f0ac22", rough=0.3, sss=0.4, coat=0.4)
    f.slab(f.put(k.sheet(f._around(200, 5.35, 5.35, 11), cheese, rings=30, lift=lambda x, y: -1.1 * max(0.0, math.hypot(x, y) - 6.1)), 0, 0, 2.9, 24), 0.26)
    f.bun(0, 0, 2.4, 6.0, seeds="#f3e2b0", high=0.62)


@dish("pancakes", 21.6)
def _():
    bed, w = on_plate(10.8, "white", band=BLUE)
    for i in range(3):
        f.flatbread(between(-0.4, 0.4), between(-0.4, 0.4), w + 0.55 * i, 7.0, "pancake", turn=60 * i, colour="#cf9040")
    f.sauce(5.2, 4.4, "#b8640c", "#8f4606", z=w + 2.0, h=0.3, lumpy=0.5, rough=0.03)
    f.slab_of(0.2, 0.4, w + 2.1, 2.6, 2.4, 0.9, "#f9e29a", turn=20, coat=0.8, rough=0.16, bump=("noise", 1.0, 0.03))


@dish("pizza", 24.0)
def _():
    k.rim(12.0, 1.4)
    f.flatbread(0, 0, 0, 11.6, "naan", colour="#d9a552")
    with f.atop(0.08):
        f.sauce(9.8, 9.8, "#c23a10", "#8f2206", z=0.5, h=0.5, lumpy=0.06, scale=1.2)
        f.sauce(9.2, 9.2, "#f3dc9a", "#e6b85a", z=0.7, h=0.6, lumpy=0.22, scale=1.6, rough=0.2)
    with f.atop(0.14):
        f.slices("charsiu", [(x, y, between(0, 360)) for x, y in k.spread(13, 7.4)], 1.2, w=2.5, h=2.5, thick=0.2, lean=0, power=2.0)
    with f.atop():
        for x, y in k.spread(7, 7.0):
            f.leaf(2.8, 1.6, "#2f6a24", x, y, 1.7, between(0, 360), curl=0.4, fold=0.4)


@dish("biscuits", 19.6)
def _():
    k.rim(9.8, 1.4)
    chip = f.material("#3a1a0c", rough=0.3, coat=0.5)
    for x, y in ((-4.6, 3.8), (4.4, 4.2), (0.2, -1.2), (-5.0, -5.0), (5.4, -4.2)):
        paint = lambda v, push: f.tone("#d9a050", "#a8662a", 0.5 + 1.6 * push + 0.6 * max(0.0, math.hypot(v[0], v[1]) - 0.7))
        f.put(k.lump((3.9, 3.8, 0.9), f.material("#ffffff", rough=0.6, coat=0.05, paint=True, bump=[("cells", 2.0, 0.12), ("noise", 5.0, 0.06)]), rough=0.07, scale=1.4, flat=0.3, paint=paint, level=6), x, y, 0.4, between(0, 360))
        for cx, cy in k.spread(9, 2.9, x=x, y=y):
            f.put(k.lump((0.5, 0.44, 0.36), chip, rough=0.2, level=3), cx, cy, 1.24 - 0.02 * ((cx - x) ** 2 + (cy - y) ** 2))


@dish("chocolate", 19.0)
def _():
    k.rim(9.5, 1.4)
    dark = f.material("#4a2110", rough=0.24, coat=0.5, coat_rough=0.15, sss=0.05)
    for i in range(4):
        for j in range(3):
            if i == 3 and j == 2:
                continue
            x, y = -5.4 + i * 3.6, -3.2 + j * 3.2
            n = [(1.76, 1.56, 0.0), (1.76, 1.56, 0.55), (1.36, 1.18, 1.05), (1.2, 1.02, 1.05)]
            verts = [(sx * a, sy * b, z) for a, b, z in n for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            faces = [(4 * r_ + c, 4 * r_ + (c + 1) % 4, 4 * r_ + 4 + (c + 1) % 4, 4 * r_ + 4 + c) for r_ in range(3) for c in range(4)] + [(12, 13, 14, 15)]
            obj = f.put(k.mesh(verts, faces, dark, smooth=False), x, y, 0, 8)
            obj.matrix_world = k.Matrix.Rotation(math.radians(8), 4, "Z") @ k.Matrix.Translation((x, y, 0))
            mod = obj.modifiers.new("b", "BEVEL")
            mod.width, mod.segments = 0.12, 3
    # One bar: the squares are only its top, and the floor does not show between them.
    for x0, x1, y0, y1 in ((-7.1, 7.1, -4.7, 1.6), (-7.1, 3.5, 1.5, 4.7)):
        corners = [(x, y, z) for z in (0, 0.4) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        f.put(k.mesh(corners, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], dark, smooth=False), turn=8)


@dish("cake", 18.6)
def _():
    bed, w = on_plate(9.3, "pink")
    wedge = [(-5.6, 0)] + [(-5.6 + 11.4 * math.cos(math.radians(a)), 11.4 * math.sin(math.radians(a))) for a in np.linspace(-19, 19, 24)]
    wedge = soft_corners(wedge)
    cream = f.material("#fbf3e4", rough=0.38, sss=0.5, sss_scale=0.4, coat=0.25, bump=("noise", 1.2, 0.05))
    data = k.sheet([(x + 0.6, y) for x, y in wedge], cream, rings=12)
    f.slab(f.put(data, 0, 0, w + 4.4), 0.7)
    f.slab(f.put(data, 0, 0, w + 2.2), 3.6)
    berry = f.material("#c21f1a", rough=0.18, sss=0.35, sss_scale=0.2, coat=0.9, vary=("#8f0f10", 0.9), bump=("cells", 4.4, 0.06))
    for x, y in ((3.4, 1.6), (3.0, -1.4), (0.6, 0.1)):
        f.put(k.lump((1.15, 1.0, 1.0), berry, rough=0.05), x, y, w + 5.6, between(0, 360))
    f.basil(4.6, 0.2, w + 5.4, size=0.6)


@dish("layer-cake", 20.4)
def _():
    bed, w = on_plate(10.2, "white", leaf=True)
    stripes = ["#d9486a", "#f8ece0", "#4f9a56", "#f8ece0", "#d9486a", "#f8ece0", "#4f9a56", "#f8ece0", "#d9486a"]
    for x, y, t in ((-3.4, 2.4, 12), (3.2, 2.8, -10), (0.0, -3.2, 4)):
        f.slab_of(x, y, w, 5.2, 4.4, 2.8, "#d9486a", turn=t, layers=stripes, soft=0.03, rough=0.18, coat=0.8, bump=("noise", 1.4, 0.01), tip=(-16, 6))


@dish("green-cake", 20.4)
def _():
    bed, w = on_plate(10.2, "white", leaf=True)
    for x, y, t in ((-3.4, 2.4, 12), (3.2, 2.8, -10), (0.0, -3.2, 4)):
        f.slab_of(x, y, w, 5.2, 4.4, 2.8, "#5f9a3a", turn=t, layers=["#f3ecdc", "#f3ecdc", "#f3ecdc", "#6fa844", "#5f9a3a"], soft=0.03, rough=0.18, coat=0.8, bump=("noise", 1.4, 0.01), tip=(-16, 6))


@dish("coconut-balls", 19.6)
def _():
    bed, w = on_plate(9.8, "iron", leaf=True)
    dough = f.material("#4f8a34", rough=0.4, sss=0.4, sss_scale=0.4, coat=0.3)
    flake = k.lump((0.28, 0.06, 0.05), f.material("#fbf6ea", rough=0.5, sss=0.4), rough=0.1, level=2)
    for x, y, _ in ring(6, 4.7, 10) + [(0, 0, 0)]:
        s = between(1.85, 2.05)
        f.put(k.lump((s, s, s * 0.9), dough, rough=0.04), x, y, w + s * 0.85)
        for _ in range(130):
            u, b = between(0, 1), between(0, 6.283)
            q = s * math.sqrt(1 - u * u) * 1.02
            f.put(flake, x + q * math.cos(b), y + q * math.sin(b), w + s * 0.85 + s * 0.9 * u, between(0, 360), (between(-40, 40), between(-60, 60)))


@dish("doughnut", 14.4)
def _():
    k.rim(7.2, 3)
    ringed = lambda big, small, z0, squash, wob=0.0: [((big + small * math.cos(b) * (1 + wob * math.sin(a * 7))) * math.cos(a), (big + small * math.cos(b) * (1 + wob * math.sin(a * 7))) * math.sin(a), z0 + small * squash * math.sin(b)) for b in np.linspace(0, k.TAU, 48, endpoint=False) for a in np.linspace(0, k.TAU, 220, endpoint=False)]
    faces = [(i * 220 + j, i * 220 + (j + 1) % 220, ((i + 1) % 48) * 220 + (j + 1) % 220, ((i + 1) % 48) * 220 + j) for i in range(48) for j in range(220)]
    f.put(k.mesh(ringed(4.4, 2.5, 2.0, 0.85), faces, f.material("#c98434", rough=0.42, coat=0.2, sss=0.1, vary=("#a8621c", 0.7), bump=("noise", 4.0, 0.03))))
    f.put(k.mesh(ringed(4.4, 2.34, 2.42, 0.86, 0.05), faces, f.material("#ee9ab0", rough=0.12, sss=0.35, coat=0.9)))
    for _ in range(90):
        a, q = between(0, 6.283), 4.4 + between(-1.9, 1.9)
        z = 2.45 + 2.0 * math.sqrt(max(0.0, 1 - ((q - 4.4) / 2.34) ** 2))
        f.put(k.tube([(-0.32, 0, 0), (0.32, 0, 0)], 0.09, f.material(k.pick(["#f3c83a", "#fbf6ea", "#5fa85a", "#4a8fc0", "#d9486a"]), rough=0.3, coat=0.5), 8), q * math.cos(a), q * math.sin(a), z, between(0, 360))


@dish("ice-cream", 15.0)
def _():
    z, r = f.bowl(7.5, 4.6, "white", band="#c23a6a", fill=0.5)
    for x, y, c, v in ((-2.4, 1.6, "#f3e4c0", "#e6d09a"), (2.6, 1.4, "#e88aa0", "#d9708a"), (0.2, -2.6, "#6a3a20", "#4f2712")):
        f.put(k.lump((3.0, 3.0, 2.7), f.material(c, rough=0.45, sss=0.5, sss_scale=0.4, coat=0.2, vary=(v, 0.6), bump=[("noise", 1.6, 0.14), ("cells", 3.0, 0.07)]), rough=0.05), x, y, z + 1.0)
    f.rolls([(4.2, 4.2, 48)], z + 1.8, r=0.5, length=7.0, colour="#c98a3c")
    f.basil(-0.6, 0.4, z + 3.6, size=0.6)


@dish("yogurt", 15.6)
def _():
    z, r = f.bowl(7.8, 5.0, "blue", fill=0.68)
    f.sauce(r, r, "#faf6ec", "#efe8d6", z=z - 0.5, h=0.9, lumpy=0.02, scale=0.6, rough=0.2, coat=0.6)
    blue = f.material("#34406a", rough=0.35, coat=0.25, sss=0.1, vary=("#5a6a94", 0.9))
    red = f.material("#c21f1a", rough=0.18, sss=0.35, sss_scale=0.2, coat=0.9, vary=("#8f0f10", 0.9), bump=("cells", 4.4, 0.06))
    for x, y in k.spread(9, 2.4, x=-2.2, y=1.6):
        f.put(k.lump((0.78, 0.78, 0.72), blue, rough=0.03, level=4), x, y, z + 0.9)
    for x, y in k.spread(5, 2.0, x=2.2, y=-0.8):
        f.put(k.lump((1.1, 0.95, 0.9), red, rough=0.05), x, y, z + 0.9, between(0, 360))
    f.chunks(k.spread(60, 2.0, x=-0.4, y=-3.2), z + 0.5, (0.42, 0.3, 0.2), "#c8924a", "#8f5c24", rough=0.55, coat=0.1)
    with f.atop():
        f.basil(0.4, 1.0, z + 1.4, size=0.6)


@dish("jelly", 18.4)
def _():
    bed, w = on_plate(9.2, "white", band="#c23a6a")
    heaps = (("#d92a3c", "#a8101f", -3.2, 2.2), ("#4f9a3c", "#2f7024", 3.4, 2.4), ("#e9a01c", "#c97a0c", 0.0, -3.4))
    spots = k.apart([spot for _, _, x, y in heaps for spot in k.spread(5, 2.3, x=x, y=y)], 2.5, 6.6)
    for i, (colour, second, _, _) in enumerate(heaps):
        f.cubes(spots[i * 5 : i * 5 + 5], w, 1.05, colour, second=second, rough=0.06, coat=1.0, sss=0.8, tilt=5, soft=0.26)


@dish("coconut-pudding", 18.0)
def _():
    z, r = soup("#f0e4d6", "#e0ccb8", r=9.0, h=6.0, glaze="indigo", sss=0.5)
    spots = k.apart(k.spread(23, 6.2), 2.3, 6.8)
    for i, (colour, second) in enumerate((("#e08a2c", "#c96a14"), ("#7a55a0", "#5a3a80"), ("#ecd9a0", "#d9bd70"))):
        f.cubes(spots[i::3], z - 0.5, 0.95, colour, second=second, rough=0.25, coat=0.7, sss=0.5, tilt=9, soft=0.4)
    pearl = k.mesh(*k.sphere(3), f.material("#f8f2ea", rough=0.08, sss=0.8, sss_scale=0.2, coat=1.0, alpha=0.75))
    for x, y in k.spread(170, r * 0.9, tries=1):
        f.put(pearl, x, y, z + 0.06, size=0.2)


# ---------------------------------------------------------------- fruit and vegetables


@dish("orange", 11.0)
def _():
    k.rim(5.5, 5)
    f.fruit(0, 0, 0, 4.7)


@dish("apple", 11.0)
def _():
    k.rim(5.5, 5)
    f.fruit(0, 0, 0, 4.7, colour="#b81f18", second="#7a0f0e", pores=False)


@dish("green-fruit", 11.0)
def _():
    k.rim(5.5, 5)
    f.fruit(0, 0, 0, 4.7, colour="#8fb03a", second="#5f8a24", pores=False)


@dish("purple-fruit", 13.0)
def _():
    k.rim(6.5, 3)
    for x, y in ((-2.8, 1.9), (2.8, 2.1), (0.0, -2.9)):
        f.fruit(x, y, 0, 2.7, colour="#4a2350", second="#2a1030", pores=False, foliage=False)


@dish("banana", 20.0)
def _():
    k.rim(10.0, 3)
    s = np.linspace(0, 1, 90)
    peel = f.material("#ffffff", rough=0.36, sss=0.15, coat=0.3, paint=True, spots=("#5a3a16", 1.3, 0.7, 0.76))
    wide = np.interp(s, [0, 0.07, 0.16, 0.34, 0.62, 0.86, 0.95, 1], [0.42, 0.46, 1.0, 1.55, 1.6, 1.15, 0.52, 0.4])
    # One hand: every finger the same, each a little further round the stalk.
    for i in range(5):
        way = np.radians(-104 + 15 * i + 74 * s)
        path = np.column_stack([np.cumsum(np.cos(way)), np.cumsum(np.sin(way)), 0 * s]) * 15.6 / len(s) + (-5.9, 4.6, 1.6 + 0.62 * i)
        tint = [f.tone(f.tone(f.tone("#ecc02c", "#d9a01c", 0.5 + k.fractal((q * 4, i, 0), 1.0)), "#8f9a34", (0.13 - q) / 0.1), "#3f2a12", (q - 0.955) / 0.03) for q in s]
        f.put(k.tube(path, wide, peel, 7, paint=tint))
    f.put(k.lump((1.15, 0.95, 1.7), f.material("#7f8a34", rough=0.5, vary=("#5a4a20", 1.2)), rough=0.14), -5.9, 4.9, 2.6, 20)


@dish("mango", 16.0)
def _():
    k.rim(8.0, 2)
    skin = f.material("#e6a02c", rough=0.36, coat=0.35, vary=("#c8501c", 0.25), bump=("noise", 3.0, 0.01))
    for x, y, t in ((-3.2, 1.6, 20), (3.4, -1.4, 12)):
        a = math.radians(t)
        f.put(k.lump((3.3, 5.2, 1.8), skin, rough=0.02, flat=0.6), x, y, 1.0, t)
        for u in np.arange(-2.4, 2.5, 1.2):
            for v in np.arange(-4.2, 4.3, 1.2):
                if (u / 3.1) ** 2 + (v / 4.9) ** 2 < 0.92:
                    lift = 1.6 * (1 - (u / 3.4) ** 2 - (v / 5.4) ** 2)
                    f.cubes([(x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a))], 1.2 + lift, 0.6, "#f2a418", second="#f7bd44", rough=0.16, coat=0.8, sss=0.6, tilt=8, soft=0.3)


@dish("papaya", 18.0)
def _():
    k.rim(9.0, 3)
    seed_ = f.material("#17120e", rough=0.12, coat=1.0)
    ball = k.mesh(*k.sphere(3), seed_)
    for x, y, t in ((-3.4, 0.8, 14), (4.2, -0.6, 8)):
        a = math.radians(t)
        egg_ = lambda b: (3.7 * math.cos(b) * (1 - 0.16 * math.sin(b)), 7.0 * math.sin(b))
        outline = [egg_(b) for b in np.linspace(0, k.TAU, 160, endpoint=False)]
        paint = lambda px, py, q: f.tone(f.tone("#ee7a2c", "#e0601c", 0.5 + k.fractal((px * 0.4, py * 0.4, 1), 1.0)), "#d9a02c", max(0.0, (q - 0.9) / 0.08))
        f.slab(f.put(k.sheet(outline, f.material("#ffffff", rough=0.18, sss=0.5, sss_scale=0.4, coat=0.7, paint=True), rings=50, lift=lambda px, py: 2.2 - 1.7 * math.exp(-(((px / 1.6) ** 2 + ((py + 0.2) / 4.0) ** 2) ** 2)), paint=paint), x, y, 0.4, t), 0.3)
        for u, v in k.spread(74, 1.0, tries=2):
            px, py = u * 1.35, v * 3.4 - 0.2
            f.put(ball, x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a), 1.35 + between(0, 0.4), size=(0.3, 0.27, 0.27))


@dish("watermelon", 20.0)
def _():
    k.rim(10.0, 2)
    # Two and one, points up. The rind is a round about the point.
    wedge = soft_corners([(0, 0)] + [(8.4 * math.cos(math.radians(a)), 8.4 * math.sin(math.radians(a))) for a in np.linspace(-30, 30, 40)])

    def paint(px, py, t):
        out, a = math.hypot(px, py), math.atan2(py, px)
        flesh = f.tone(f.tone("#dc3234", "#c2202a", 0.5 + k.fractal((px * 0.6, py * 0.6, 1), 1.0)), "#ecf0cf", (out - 7.25) / 0.4)
        return f.tone(flesh, f.tone("#2f6a34", "#1c4a24", 0.5 + math.sin(a * 60) * 0.5), (out - 7.92) / 0.08)

    pip = k.mesh(*k.sphere(3), f.material("#1a100c", rough=0.2, coat=0.8))
    for x, y, turn in ((-5.0, 8.4, -84), (5.0, 8.2, -97), (0.0, -0.6, -88)):
        f.slab(f.put(k.sheet(wedge, f.material("#ffffff", rough=0.22, sss=0.5, sss_scale=0.3, coat=0.6, paint=True, bump=("noise", 4.0, 0.03)), rings=70, paint=paint), x, y, 0.9, turn), 1.5)
        for out, a in ((2.7, 0), (4.3, -13), (4.3, 13), (5.9, -20), (5.9, 0), (5.9, 20)):
            q = math.radians(turn + a)
            f.put(pip, x + out * math.cos(q), y + out * math.sin(q), 1.68, turn + a, size=(0.34, 0.2, 0.1))


@dish("berries", 17.0)
def _():
    z, r = f.bowl(8.4, 5.0, "white", band=BLUE, fill=0.5)
    red = f.material("#8a1a3a", rough=0.18, sss=0.35, sss_scale=0.3, coat=0.7, vary=("#5a0f2a", 0.7))
    blue = f.material("#34406a", rough=0.35, coat=0.25, sss=0.1, vary=("#5a6a94", 0.9))
    places = k.apart(k.spread(42, 6.2), 1.75, 6.2)
    sizes = [between(1.0, 1.25) for _ in places]
    for (x, y), s, high in zip(places, sizes, f.pile(places, sizes, f.floor)):
        f.put(k.lump((s, s, s), red if k.rng.uniform() < 0.6 else blue, rough=0.03, level=4), x, y, high)


@dish("durian", 19.0)
def _():
    k.rim(9.5, 4)
    husk = f.material("#6f7a2c", rough=0.55, coat=0.1, vary=("#4a5418", 0.6))
    spike = k.mesh([(0.62 * math.cos(b), 0.62 * math.sin(b), 0) for b in np.linspace(0, k.TAU, 6, endpoint=False)] + [(0, 0, 1.5)], [(i, (i + 1) % 6, 6) for i in range(6)], husk, smooth=False)
    f.put(k.lump((8.2, 7.0, 3.6), husk, rough=0.04), 0, 0, 2.6)
    for x, y in k.spread(330, 1.0, tries=3):
        px, py = x * 8.1, y * 6.9
        h = 2.6 + 3.6 * math.sqrt(max(0.0, 1 - x * x - y * y))
        if (px / 5.4) ** 2 + ((py - 0.2) / 3.4) ** 2 < 1:
            continue
        obj = f.put(spike, px, py, h - 0.2)
        n = k.Vector((x * 1.3, y * 1.3, max(0.15, math.sqrt(max(0.0, 1 - x * x - y * y))))).normalized()
        obj.rotation_mode, obj.rotation_quaternion = "QUATERNION", n.to_track_quat("Z", "Y")
    f.put(k.lump((5.3, 3.3, 0.9), f.material("#f3ecd4", rough=0.6, sss=0.3), rough=0.05), 0, 0.2, 6.0)
    pod = f.material("#ecc24a", rough=0.3, sss=0.5, sss_scale=0.5, coat=0.4, vary=("#dca72c", 0.4), bump=("noise", 0.9, 0.1))
    for x, y, t in ((-2.0, 0.4, 14), (2.1, 0.2, -10)):
        f.put(k.lump((2.1, 1.7, 1.3), pod, rough=0.07), x, y, 6.8, t)


@dish("tomatoes", 14.0)
def _():
    k.rim(7.0, 4)
    for x, y, r_ in ((-3.05, 1.9, 3.0), (3.05, 1.6, 2.9), (0.0, -3.3, 2.8)):
        whole = f.fruit(x, y, 0, r_, colour="#c82a14", second="#9c1808", pores=False, stem=False, foliage=False, high=0.82)
        for b in range(5):
            k.lay([f.leaf(1.7, 0.5, "#4a7a2a", x, y, 2 * r_ * 0.7, b * 72 + 10, curl=0.4, fold=0.3, veins=2)], [whole], 0.06)


@dish("roots", 17.0)
def _():
    k.rim(8.5, 4)
    skin = f.material("#b8874a", rough=0.6, coat=0.05, vary=("#94652c", 0.6), spots=("#5f3f1c", 2.0, 0.66, 0.72), bump=("noise", 3.0, 0.05))
    for x, y, t, s in ((-3.6, 2.8, 20, 3.8), (3.6, 2.6, -40, 3.6), (0.2, -2.8, 6, 3.9)):
        f.put(k.lump((s, s * 0.74, s * 0.66), skin, rough=0.09, scale=0.8), x, y, s * 0.6, t)


@dish("vegetables", 18.6)
def _():
    k.rim(9.3, 3)
    for i in range(3):
        path = [(-4.6 + i * 2.6, 5.2, 1.2), (-4.8 + i * 2.6, -1, 1.2), (-5.0 + i * 2.7, -7.0, 0.5)]
        f.put(k.tube(k.curve_through(path, 40), np.interp(np.linspace(0, 1, 40), [0, 0.06, 0.4, 1], [0.7, 1.35, 1.1, 0.1]), f.material("#e2701c", rough=0.36, sss=0.2, coat=0.35, vary=("#c8560f", 0.6), bump=("noise", 2.4, 0.04), stretch=(1, 4, 1)), 24))
        f.coriander(-4.6 + i * 2.6, 6.2, 1.4, turn=90, size=1.0, sprigs=3)
    f.tomato(4.8, 3.6, 0, r=2.6)
    f.cucumber(4.4, -2.4, 0.1, r=2.3)
    f.cucumber(6.0, -4.8, 0.4, r=2.3, tip=(-10, 6))


@dish("chillies", 17.0)
def _():
    k.rim(8.5, 1.4)
    for i, (x, y) in enumerate(k.spread(10, 4.3, squash=0.9)):
        t = np.linspace(0, 1, 40)
        long, bend, a = between(6.8, 8.2), between(-1.0, 1.0), 40 + between(-26, 26)
        tint = "#c2180f" if i % 4 else "#3f7a2a"
        path = np.column_stack([(t - 0.5) * long, bend * np.sin(t * math.pi), 0 * t])
        # Each lies on those under it.
        q, heap = math.radians(a), f.heap()
        z = 0.7 + max(heap(x + px * math.cos(q) - py * math.sin(q), y + px * math.sin(q) + py * math.cos(q)) for px, py, _ in path)
        f.put(k.tube(path, np.interp(t, [0, 0.08, 0.3, 0.8, 1], [0.35, 0.72, 0.78, 0.4, 0.04]), f.material(tint, rough=0.14, sss=0.15, coat=0.95), 22), x, y, z, a)
        f.put(k.tube([(-long / 2, 0, 0), (-long / 2 - 0.9, 0.1, 0.15), (-long / 2 - 1.9, 0.5, 0.3)], [0.42, 0.18, 0.16], f.material("#4f7a2a", rough=0.5), 10), x, y, z, a)


@dish("mushrooms", 16.0)
def _():
    k.rim(8.0, 3)
    cap = f.material("#b8895a", rough=0.45, sss=0.2, coat=0.15, vary=("#8f633a", 0.5), bump=("noise", 4.0, 0.02))
    for x, y, s in ((-3.7, 3.4, 3.0), (3.2, 3.7, 2.8), (0.4, -2.3, 2.9)):
        f.put(k.lump((s, s * 0.97, s * 0.72), cap, rough=0.05, flat=0.1), x, y, 1.6)
    # One on its back: gills, and the foot it stood on.
    gills = lambda x, y, t: f.tone(f.tone("#c9a57c", "#ead6b4", 0.5 + 0.5 * math.cos(math.atan2(y, x) * 72)), "#8f633a", (t - 0.86) / 0.1)
    f.slab(f.put(k.sheet(f._around(260, 2.35, 2.3), f.material("#ffffff", rough=0.6, sss=0.2, paint=True), rings=30, lift=lambda x, y: 0.09 * math.cos(math.atan2(y, x) * 72) + 0.1 * (x * x + y * y), paint=gills), 5.6, -2.4, 0.5), 0.3)
    f.put(k.tube([(5.6, -2.4, 0.5), (5.7, -2.3, 1.7), (5.9, -2.1, 2.7)], [0.75, 0.62, 0.7], f.material("#ead9bd", rough=0.5, sss=0.3, vary=("#d2b88f", 0.8)), 24))
    f.mushrooms([(-5.0, -3.3)], 0.2, "#a87f58", 1.75)


@dish("corn", 27.0)
def _():
    k.rim(13.5, 4)
    kernel = [k.lump((0.62, 0.46, 0.5), f.material(c, rough=0.22, sss=0.4, sss_scale=0.2, coat=0.7), rough=0.05, level=3) for c in ("#edbb2c", "#f3cb4c", "#e6aa1c")]
    for cy, t in ((3.0, 8), (-3.0, 4)):
        a = math.radians(t)
        f.put(k.lump((7.8, 2.0, 2.0), f.material("#e0b84a", rough=0.6), rough=0.02), 2.8, cy, 2.2, t)
        for i in range(27):
            u = -7.4 + i * 0.57
            q = 2.15 * math.sqrt(max(0.0, 1 - (u / 8.3) ** 2)) ** 0.7
            for b in np.linspace(0.05, math.pi - 0.05, 9):
                px, py = u, q * math.cos(b + (i % 2) * 0.17)
                f.put(k.pick(kernel), 2.8 + px * math.cos(a) - py * math.sin(a), cy + px * math.sin(a) + py * math.cos(a), 2.2 + q * math.sin(b), t + 90)
        for s in (-1, 1):
            f.leaf(9.0, 2.6, "#7fa83f", -5.4, cy, 1.4, t + 178 + s * 13, (s * 20, 0), curl=0.4, fold=0.4, coat=0.1)


@dish("coconut", 13.0)
def _():
    k.rim(6.5, 5)
    husk = f.material("#5f3d20", rough=0.85, vary=("#8a5f34", 0.8), bump=[("noise", 6.0, 0.18)], stretch=(1, 1, 0.3))
    f.put(k.lathe(f._rounded([(5.72, 6.6), (6.2, 6.5), (6.45, 5.4), (6.3, 3.2), (4.6, 0.8), (2.0, 0.0)], 40), husk, 220, wobble=0.006))
    f.put(k.lathe(np.vstack([f._rounded([(0.01, 1.4), (2.6, 1.9), (4.2, 3.6), (4.7, 5.6), (4.86, 6.4)], 40), f._rounded([(4.95, 6.55), (5.4, 6.64), (5.78, 6.58)], 12)]), f.material("#fbf6ea", rough=0.3, sss=0.5, sss_scale=0.4, coat=0.4, warm=False), 200, wobble=0.004))
    f.liquid(4.3, 3.7, "#e6ebe0", "#d6ddce", rough=0.04, ripple=0.06, alpha=0.5)


# ---------------------------------------------------------------- to drink


for _name, _drink, _second, _ice, _straw in (
    ("water", "#c9dde2", "#dfecee", 4, None),
    ("orange-juice", "#ec8a14", "#f3a834", 4, "#c8331c"),
    ("lime-juice", "#ccd09a", "#dde0b4", 4, "#2f6f66"),
    ("rose-drink", "#e2788f", "#ee9fb0", 4, "#c23a6a"),
    ("cola", "#2c1009", "#4a1f10", 5, "#c8331c"),
    ("iced-tea", "#9c4410", "#b85c1c", 4, "#d9a02c"),
):

    @dish(_name, 9.4)
    def _(drink=_drink, second=_second, ice=_ice, straw=_straw, name=_name):
        level, r = f.tumbler(r=4.7, h=10, drink=drink, second=second, ice=ice, straw=straw)
        # On the ice, and not in the drink, which would hide half of it.
        if name in ("lime-juice", "iced-tea"):
            f.lime(-1.9, 1.5, level + 0.8, r=1.5, tip=(4, -4))
        if name == "orange-juice":
            f.lime(-1.9, 1.5, level + 0.7, r=1.6, tip=(4, -4), colour="#ee8a1c", rind="#d96a0c")


@dish("chocolate-malt", 9.4)
def _():
    f.tumbler(r=4.7, h=10, foam="#9c6a44")


@dish("beer", 9.4)
def _():
    f.tumbler(r=4.7, h=10, foam="#f3e8cf")


@dish("smoothie", 9.4)
def _():
    level, r = f.tumbler(r=4.7, h=10, foam="#e08a9c", straw="#f3efe4")


@dish("young-coconut", 15.0)
def _():
    k.rim(7.5, 7)
    husk = f.material("#7f9f4e", rough=0.5, coat=0.15, vary=("#5f7f34", 0.4), bump=("noise", 2.0, 0.05))
    pith = f.material("#f6efdc", rough=0.55, sss=0.4, sss_scale=0.4, vary=("#e6d9b4", 0.7), bump=[("noise", 2.4, 0.06)], stretch=(1, 1, 0.4), warm=False)
    f.put(k.lathe(f._rounded([(5.0, 9.0), (6.3, 8.1), (7.2, 6.2), (7.4, 4.4), (6.6, 1.8), (4.4, 0.0)], 50), husk, 220, wobble=0.01))
    f.put(k.lathe(np.vstack([f._rounded([(2.55, 8.2), (2.62, 9.5), (2.9, 9.72)], 14), f._rounded([(3.0, 9.74), (4.4, 9.4), (5.25, 8.9)], 16)]), pith, 200, wobble=0.012))
    f.liquid(2.62, 8.6, "#e3e9da", "#d2dbc8", rough=0.04, ripple=0.05)
    f.put(k.tube([(-1.0, -0.6, 8), (1.4, 1.2, 12), (3.4, 2.8, 15)], 0.36, f.material("#c8331c", rough=0.3, coat=0.5), 24, caps=False))


# ---------------------------------------------------------------- off a shelf


for _name, _colour, _band, _mark in (
    ("packet", "#c8331c", "#f2e6cc", "#e2a33c"),
    ("crisps", "#e0a01c", "#f8efd6", "#c8331c"),
    ("instant-noodles", "#d9641c", "#f8efd6", "#ecc24a"),
    ("powder", "#2f6fa0", "#f3f0e6", "#e6dcc4"),
):

    @dish(_name, 24.0)
    def _(colour=_colour, band=_band, mark=_mark):
        k.rim(12.0, 2.0)
        f.packet(15.0, 20.0, colour, band, mark)


@dish("bar", 21.0)
def _():
    k.rim(10.5, 2)
    f.packet(7.4, 20.0, "#5a2c16", "#ecc24a", "#8a4a24")


@dish("soft-drink", 13.2)
def _():
    f.can()


@dish("carton", 23.0)
def _():
    k.rim(11.5, 6)
    f.box(0, -2.6, 0, 9.4, 15.6, 6.6, "#f6f2e8", turn=0)
    f.box(0, -6.2, 0.02, 9.46, 8.5, 6.64, "#4f8fbf", turn=0)
    f.put(k.mesh([(-4.7, 5.2, 6.6), (4.7, 5.2, 6.6), (4.7, 8.6, 3.6), (-4.7, 8.6, 3.6)], [(0, 1, 2, 3)], f.material("#efe9dc", rough=0.4, coat=0.3), smooth=False))
    f.box(0, 9.6, 3.1, 9.4, 2.2, 0.5, "#f6f2e8")
    f.put(k.lathe(np.array([(0, 1.2), (1.3, 1.2), (1.5, 1.05), (1.55, 0)]), f.material("#c8331c", rough=0.3, coat=0.5), 80), 0, 6.7, 5.2, 0, (-41, 0))
    f.put(k.lathe(np.array([(0, 0.02), (2.5, 0.02)]), f.material("#f6f2e8", rough=0.4, coat=0.3), 100), 0, -2.6, 6.66)


@dish("jar", 14.4)
def _():
    f.lid(6.3, 8.0, "#c2922c", "#c87a1c", 48)


@dish("bottle", 23.4)
def _():
    k.rim(11.7, 3)
    f.bottle(0, 0, 0, turn=52)


@dish("crackers", 19.0)
def _():
    z, r = f.bowl(9.5, 5.0, "stone", fill=0.45)
    chip = f.material("#ecc46a", rough=0.5, sss=0.2, coat=0.15, vary=("#c9913a", 0.8), bump=[("cells", 2.4, 0.08), ("noise", 5.0, 0.04)])
    for x, y in k.spread(46, 6.6, tries=6):
        sx, sy = between(1.9, 2.7), between(1.6, 2.1)
        bend = between(0.6, 1.4) * k.pick([-1, 1])
        f.slab(f.put(k.sheet(f._around(60, sx, sy, 2.2, 0.14, x), chip, rings=12, lift=lambda px, py: bend * (px / sx) ** 2 + 0.2 * k.fractal((px, py, x), 0.8)), x, y, z + 1.6 * (1 - (math.hypot(x, y) / 9) ** 2) + between(0, 1.0), between(0, 360), (between(-30, 30), between(-30, 30))), 0.1)


@dish("nuts", 15.6)
def _():
    z, r = f.bowl(7.8, 4.6, "iron", fill=0.5)
    f.peanuts(k.spread(330, r * 0.92, tries=2), lambda x, y: z - 0.6 + 1.5 * (1 - (math.hypot(x, y) / 8) ** 2) + between(-0.3, 0.3), skin=0.25)


@dish("beans", 15.6)
def _():
    z, r = f.bowl(7.8, 4.6, "celadon", fill=0.5)
    f.chunks(k.spread(420, r * 0.92, tries=2), lambda x, y: z - 0.6 + 1.4 * (1 - (math.hypot(x, y) / 8) ** 2) + between(-0.25, 0.25), (0.62, 0.42, 0.38), "#6f1a10", "#4a0f08", rough=0.24, uneven=0.06, coat=0.6)


@dish("grains", 15.6)
def _():
    z, r = f.bowl(7.8, 4.6, "indigo", fill=0.5)
    f.rice(r * 0.94, stray=0, h=1.8, z=z - 0.4, tones=("#c9a062", "#b8894a", "#d9b67c"), length=0.36, cover=3.8)


@dish("cereal", 17.0)
def _():
    z, r = f.bowl(8.5, 5.4, "yellow", fill=0.72)
    f.liquid(r, z, "#faf6ec", "#f0e8d6", rough=0.08, sss=0.5, ripple=0.08)
    hoop = [k.tube([(0.62 * math.cos(a), 0.62 * math.sin(a), 0) for a in np.linspace(0, k.TAU + 0.2, 26)], 0.3, f.material(c, rough=0.6, coat=0.05, vary=("#94601c", 1.0), bump=("noise", 5.0, 0.05)), 12, caps=False) for c in ("#d9a04a", "#c98a34")]
    for x, y in k.spread(120, r * 0.86, tries=3):
        f.put(k.pick(hoop), x, y, z + between(0.0, 0.35), between(0, 360), (between(-18, 18), between(-18, 18)))


@dish("empty-plate", 23.2)
def _():
    on_plate(11.6, "white", band=GREEN)


# ---------------------------------------------------------------- the ones nothing else could stand in for


@dish("white-curry", 19.4)
def _():
    spots = [(-3.0, 2.4, 2.2), (3.0, 2.0, 2.2), (0.0, -3.2, 2.2)]
    z, r = soup("#ead9a8", "#f0e4c0", glaze="green", around=spots, oil=260, oil_colour="#d99a1c", sss=0.4)
    f.chunks([(-3.0, 2.4), (3.0, 2.0), (0.0, -3.2), (-4.4, -2.2), (4.4, -2.6)], z - 0.5, (2.3, 1.9, 1.5), "#ddbf8a", "#b88f55", rough=0.32, coat=0.7, uneven=0.2)
    for x, y, t in ((0.4, 4.8, 20), (5.4, 0.4, 80), (-5.6, 0.4, 100)):
        f.leaf(3.2, 1.3, "#4f7a2a", x, y, z + 0.6, t, (6, 0), curl=0.3, coat=0.5)
    f.chilli_rings(k.spread(9, 5.2), z + 0.4)
    f.shallots(k.spread(46, 2.6), z + 1.4)


@dish("cold-noodles", 20.0)
def _():
    z, r = soup("#cdbf9a", "#ddd2b4", r=9.8, h=6.4, glaze="steel", fill=0.7, alpha=0.6, around=[(0, 0, 4.6)])
    f.noodles(4.7, 2.6, z=z - 0.8, colour="#8f7a5a", second="#a8926c", thick=0.11, bundles=34, each=9, dip=0.7, rough=0.16, loose=0.3)
    f.shreds(k.spread(34, 1.4, x=-2.6, y=1.6), z + 2.0, "#8fb35a", 3.0, 0.13, turn=60, spread=20)
    f.slices("chicken", f.fan(4, 2.2, 2.4, 20, 0.9), z + 1.8, w=1.9, h=3.6, thick=0.3, lean=16)
    f.egg(-0.4, -1.4, z + 1.7, turn=200, size=0.98)
    f.shreds(k.spread(20, 1.1, x=2.8, y=-1.4), z + 1.8, "#c8240f", 2.4, 0.12, turn=20, spread=30)
    ice = f.material("#f3f8f8", rough=0.04, coat=1.0, alpha=0.34, bump=("noise", 1.1, 0.07))
    for x, y in ((-6.0, 2.2), (-5.2, -3.8), (5.8, 2.6), (5.6, -3.4), (0.6, 6.4), (0.4, -6.4)):
        verts, faces = k.sphere(5)
        block = [np.sign(v) * np.abs(v) ** 0.34 for v in verts]
        block = [p / max(np.abs(p).max(), 1e-6) * (0.84 + 0.16 * np.abs(v).max()) * 0.95 for p, v in zip(block, verts)]
        f.put(k.mesh(block, faces, ice), x, y, z + 0.1, between(0, 90), (between(-20, 20), between(-20, 20)))
    f.chunks(k.spread(50, 3.6), z + 2.2, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("steamed-rice-cakes", 23.6)
def _():
    bed, w = on_plate(11.8, "steel", leaf=True)
    cake = f.material("#fbf5e6", rough=0.55, sss=0.5, sss_scale=0.4, coat=0.05, vary=("#f3e9d2", 0.5), bump=[("noise", 4.0, 0.05), ("cells", 3.0, 0.03)], warm=False)
    for x, y in ((-5.8, 3.0), (-0.3, 5.8), (-2.4, -1.9)):
        f.put(k.lump((2.75, 2.75, 1.25), cake, rough=0.03, flat=0.7), x, y, w + 0.9)
    z = f.saucer_bowl(5.4, -1.0, w, r=3.1, colour="steel", sauce="#b8640f")
    f.coriander(5.2, -0.8, z + 0.3, size=0.8)
    z = f.saucer_bowl(0.6, -6.6, w, r=2.8, colour="steel", sauce="#efe8d6")
    f.chunks(k.spread(14, 1.6, x=0.6, y=-6.6), z + 0.1, (0.13, 0.12, 0.1), "#2a1a10", "#140c06", rough=0.4, coat=0.4)
    f.chilli_rings([(0.2, -6.2)], z + 0.1)


@dish("beans-and-rice", 23.6)
def _():
    bed, w = on_plate(11.8, "steel")
    f.rice(5.4, 7.0, h=2.7, x=-4.2, y=0.2, z=w, length=0.56)
    f.sauce(5.6, 6.6, "#8a2f10", "#5f1c08", x=3.6, y=-0.2, z=w, h=1.1, lumpy=0.16, scale=0.6, rough=0.1)
    f.chunks(k.spread(120, 5.0, x=3.9, y=-0.2, squash=1.15), lambda x, y: w + 1.0 * (1 - (math.hypot(x - 3.9, (y + 0.2) / 1.15) / 7) ** 2), (0.72, 0.44, 0.4), "#7a2414", "#4f1408", rough=0.2, uneven=0.06, coat=0.9)
    f.coriander(4.4, 1.4, w + 2.0, size=1.1)
    f.onion([(6.2, -2.8), (3.4, -4.6)], w + 1.7, r=1.0)
    f.lime(-7.6, -5.0, w + 0.6, r=1.4)


@dish("buns-and-mash", 24.8)
def _():
    bed, w = on_plate(12.4, "steel")
    f.bun(-4.6, 4.0, w, 3.7, high=0.55)
    f.bun(3.2, 5.6, w, 3.7, high=0.55)
    f.sauce(6.2, 4.6, "#b83c0c", "#8a2406", x=0.8, y=-3.6, z=w, h=1.4, lumpy=0.2, scale=1.4, rough=0.12, seeds="#e6a04a")
    f.slab_of(1.0, -3.2, w + 1.4, 1.9, 1.7, 0.7, "#f9e29a", turn=20, coat=0.8, rough=0.16, bump=("noise", 1.0, 0.03))
    f.coriander(-1.8, -4.4, w + 1.5, size=1.0)
    f.onion([(-7.4, -4.0), (-6.6, -5.6), (-7.8, -2.6)], w + 0.6, r=1.1)
    f.lime(7.8, 0.4, w + 0.7, r=1.6)


@dish("soy-milk", 16.0)
def _():
    z, r = f.bowl(8.0, 5.8, "blue", fill=0.76)
    f.liquid(r, z, "#f3e9cf", "#ece0c0", rough=0.14, sss=0.5, ripple=0.05)


@dish("braised-tofu", 21.0)
def _():
    z, r = f.bowl(10.2, 5.6, "clay", fill=0.62)
    f.liquid(r, z, "#5f1c08", "#8a3410", scale=0.5)
    f.oil(300, r * 0.96, z, colour="#c8420f")
    f.tofu_puffs(k.apart(k.spread(10, 6.2, tries=30), 3.7, 6.4), z - 0.1, 1.7)
    f.greens(0.4, 4.6, z, r=2.4, leaves=6, stalks=5)
    f.dried_chillies(k.spread(6, 5.6), z + 1.2)
    f.spring_onion(k.spread(40, 5.6), z + 1.4)
    f.coriander(-1.0, -1.2, z + 1.8, size=1.1)


@dish("radish-cake", 23.0)
def _():
    bed, w = on_plate(11.5, "yellow", leaf=True)
    top = lambda x, y: w + 1.0 * (1 - (math.hypot(x, y) / 8.6) ** 2)
    f.cubes(k.apart(k.spread(30, 6.2), 2.35, 7.2), top, 1.12, "#7a4a1c", second="#3f1d08", rough=0.22, coat=0.7, sss=0.15, tilt=8, soft=0.38)
    egg_ = f.material("#e6b040", rough=0.3, sss=0.3, coat=0.5, vary=("#b8741c", 1.0), bump=("noise", 3.0, 0.08))
    for x, y in k.spread(15, 6.0):
        s = between(1.1, 1.9)
        f.slab(f.put(k.sheet(f._around(40, s, s * 0.7, 2, 0.3, x), egg_, rings=8, lift=lambda px, py: 0.4 * k.fractal((px, py, x), 0.7)), x, y, top(x, y) + 1.1, between(0, 360), (between(-20, 20), between(-20, 20))), 0.14)
    f.sprouts(k.spread(16, 6.0), lambda x, y: top(x, y) + 1.0)
    f.spring_onion(k.spread(44, 6.2), lambda x, y: top(x, y) + 1.3)
    f.chunks(k.spread(40, 6.0), lambda x, y: top(x, y) + 1.2, (0.24, 0.18, 0.14), "#b83a14", "#7a1c08", rough=0.4, coat=0.4)


@dish("cutlet-bowl", 18.8)
def _():
    z, r = f.bowl(9.3, 7.4, "iron", band=RED, fill=0.62)
    f.rice(r * 0.94, stray=0, h=1.8, z=z - 0.4)
    f.sauce(7.2, 6.8, "#eeb63c", "#f6e6b8", z=z + 0.6, h=1.0, lumpy=0.3, scale=1.0, rough=0.14)
    f.cutlet(0, 0.2, z + 1.2, 78, w=10.6, l=6.2, cuts=6)
    f.sauce(3.2, 2.2, "#f3c04a", "#fbf0d2", x=0.4, y=0.6, z=z + 2.4, h=0.5, lumpy=0.7, scale=1.2, rough=0.12, turn=40)
    f.onion(k.spread(9, 5.4), z + 1.6, "#dcb870", 1.1)
    f.leaf(2.4, 1.1, "#4f8a34", 0.2, 1.2, z + 3.1, 30, curl=0.4)
    f.leaf(2.4, 1.1, "#4f8a34", 0.6, 0.8, z + 3.1, 130, curl=0.4)
    f.leaf(2.2, 1.0, "#5a9a3a", 0.2, 0.6, z + 3.1, 250, curl=0.4)


@dish("sizzling-crepe", 25.0)
def _():
    bed, w = on_plate(12.5, "white", leaf=True, band=GREEN)
    seed = 7.0
    half = [(9.6 * math.cos(b), 7.6 * math.sin(b) - 1.4) for b in np.linspace(0, math.pi, 90)] + [(x, -1.4 - 0.7 * math.cos(x / 9.6 * math.pi / 2)) for x in np.linspace(-9.4, 9.4, 40)]

    def paint(px, py, t):
        n = k.fractal((px * 0.5 + seed, py * 0.5, 0), 1.0)
        crisp = max(0.0, t - 0.82) / 0.18 * (1 if py > -0.6 else 0.2)
        return f.tone(f.tone("#ecb42c", "#dc941a", 0.5 + n), "#9a4f10", 0.75 * max(0.0, k.fractal((px * 1.1 + seed, py * 1.1, 2), 1.0)) + 0.75 * crisp)

    f.prawn(-6.2, -2.4, w + 0.3, turn=150, size=1.0)
    f.prawn(3.8, -2.8, w + 0.3, turn=30, size=1.0)
    f.sprouts(k.spread(34, 6.6, y=-2.6, squash=0.22), w + 0.7)
    f.slab(f.put(k.sheet([(x, y) for x, y in half], f.material("#ffffff", rough=0.32, sss=0.15, coat=0.5, paint=True, bump=[("cells", 3.4, 0.05), ("noise", 5.0, 0.03)]), rings=60, lift=lambda x, y: 1.3 * max(0.0, 1 - (x / 10.4) ** 2) * (0.6 + 0.4 * math.cos((y - 1.6) / 6.4)) + 0.2 * k.fractal((x * 0.5, y * 0.5, 0), 1.0), paint=paint), -0.2, 1.4, w + 0.5, 6), 0.12)
    z = f.saucer_bowl(6.0, -7.2, w, r=2.5, sauce="#c8641c")
    f.chilli_rings([(5.8, -7.0), (6.5, -7.6)], z + 0.06)
    for x, y, t in ((-6.4, -6.2, 20), (-4.4, -7.2, -10), (-2.0, -7.6, 8)):
        f.leaf(4.6, 2.6, k.pick(["#6fa03c", "#5a8f34"]), x, y, w + 0.4, t, (0, 0), curl=0.3, wilt=0.5, coat=0.2)


@dish("tempura-noodles", 20.4)
def _():
    z, r = soup("#6a3a14", "#8a5424", glaze="indigo", around=[(-1.0, 1.8, 3.0)], oil=90, oil_colour="#d9a45a", alpha=0.88)
    f.noodles(6.9, 2.2, z=z - 1.1, colour="#a8906a", second="#8f7450", thick=0.17, bundles=30, each=6, dip=0.8, heap=False)
    batter = f.material("#ffffff", rough=0.42, coat=0.25, paint=True, bump=[("noise", 4.5, 0.12), ("cells", 6.0, 0.08)])
    for x, y, t in ((-2.0, 3.0, 28), (-0.6, 0.2, 18)):
        s = np.linspace(0, 1, 46)
        path = np.column_stack([(s - 0.5) * 11.0, 0.5 * np.sin(s * math.pi), z + 1.6 + 0 * s])
        wide = np.array([1.35 * math.sin(math.pi * min(1, 0.1 + u * 0.88)) ** 0.4 * (1 + 0.24 * k.fractal((u * 9, t, 0), 1.0)) for u in s])
        f.put(k.tube(path, wide, batter, 34, paint=[f.tone("#f0cf86", "#c98a34", 0.5 + 1.2 * k.fractal((u * 7, t, 3), 1.0)) for u in s]), x, y, 0, t)
        a = math.radians(t)
        ex, ey = x + 5.6 * math.cos(a), y + 5.6 * math.sin(a)
        for off in (-26, 0, 26):
            f.put(k.lump((1.25, 0.42, 0.12), f.material("#d2501c", rough=0.25, coat=0.7), rough=0.06, level=3), ex + 0.8 * math.cos(math.radians(t + off)), ey + 0.8 * math.sin(math.radians(t + off)), z + 1.6, t + off)
        f.nuggets([(x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a)) for u, v in [(between(-4.8, 4.4), between(-1.0, 1.0)) for _ in range(26)]], z + 2.1, (0.6, 0.46, 0.4), "#d9a24a", dark="#a8641c")
    f.spring_onion(k.spread(46, 1.8, x=3.4, y=-4.0), z + 0.6)
    f.put(k.sheet(f._around(80, 1.7, 2.9, 9, 0.02, 3), f.material("#17231c", rough=0.42, coat=0.35, bump=[("noise", 5.0, 0.05)]), rings=12), -5.2, -3.6, z + 0.7, 34, (0, 14))


@dish("glazed-chicken", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=RED)
    f.nuggets(k.spread(17, 6.0, tries=30), lambda x, y: w + 1.2 * (1 - (math.hypot(x, y) / 8.6) ** 2), (2.3, 1.75, 1.45), "#c22c0c", crumb=0, dark="#7a1204")
    f.sauce(3.6, 2.6, "#c22c0c", "#8a1606", x=-0.8, y=0.8, z=w + 2.8, h=0.5, lumpy=0.7, scale=1.4, rough=0.06)
    f.chunks(k.spread(150, 6.6, tries=2), lambda x, y: w + 3.4 * (1 - (math.hypot(x, y) / 10.4) ** 2), (0.16, 0.1, 0.05), "#f3e8c6", "#e0cf9c", rough=0.5, coat=0.2)
    f.spring_onion(k.spread(30, 5.8), lambda x, y: w + 3.4 * (1 - (math.hypot(x, y) / 10.4) ** 2))
    f.cubes([(8.0, -4.4), (7.0, -6.0), (8.8, -2.8)], w + 0.5, 0.8, "#f6f2e4", rough=0.25, soft=0.3)


@dish("peanut-stew", 19.4)
def _():
    spots = [(-3.0, 2.4, 2.0), (3.0, 2.6, 2.0), (-0.4, -3.2, 2.0)]
    z, r = soup("#b8691c", "#cf8a34", glaze="celadon", around=spots, oil=300, oil_colour="#c8420f", sss=0.2)
    f.chunks([(-3.0, 2.4), (3.0, 2.6), (-0.4, -3.2)], z - 0.6, (2.5, 2.0, 1.6), "#8a5030", "#5a2c16", rough=0.3, coat=0.7)
    f.bokchoy(0.4, 0.4, z + 0.2, -30, 0.9)
    f.beans(k.spread(7, 1.8, x=-4.4, y=-2.0), z + 0.4, length=4.0, r=0.3, turn=30, spread=14)
    aubergine = f.material("#4a2350", rough=0.16, coat=0.9, vary=("#2a1030", 0.6))
    flesh = f.material("#e6d3a4", rough=0.3, sss=0.3, coat=0.5, vary=("#c9ab6c", 0.9))
    for x, y in ((0.1, 6.0), (2.7, -6.5), (-2.6, -6.5)):
        f.put(k.lump((1.35, 1.35, 0.5), aubergine, rough=0.03, level=4), x, y, z + 0.3)
        f.put(k.lump((1.18, 1.18, 0.42), flesh, rough=0.04, level=4), x, y, z + 0.5)
    f.chunks(k.spread(90, 5.8, tries=2), z + 0.5, (0.24, 0.18, 0.15), "#c89652", "#94632a", rough=0.6, coat=0.05)


@dish("noodle-salad", 23.2)
def _():
    bed, w = on_plate(11.6, "indigo")
    f.noodles(7.2, 2.2, z=w, colour="#f0d68a", thick=0.14, bundles=40, each=8, rough=0.2)
    for a, tone_, kind in ((90, "#8fb35a", "shred"), (18, "#e9b73a", "shred"), (306, "#e8a08a", "shred"), (234, "#c2321c", "tomato"), (162, "#a9705c", "shred")):
        q = math.radians(a)
        x, y = 4.3 * math.cos(q), 4.3 * math.sin(q)
        if kind == "tomato":
            for d in (-0.5, 0.0, 0.5):
                f.tomato(x + 1.4 * d, y + d, w + 1.9, r=1.25, tip=(10, -8))
        else:
            f.shreds(k.spread(54, 1.5, x=x, y=y), w + 2.0, tone_, 4.0, 0.12, turn=a, spread=16)
    f.egg(0, 0, w + 2.0, turn=20, size=0.95)
    f.sauce(7.3, 7.0, "#4a2408", "#331604", z=w, h=0.3, lumpy=0.1, rough=0.05)
    f.chunks(k.spread(60, 5.0), w + 2.6, (0.15, 0.09, 0.05), "#efe2b8", "#d9c48a", rough=0.5, coat=0.2)


@dish("meat-soup", 19.4)
def _():
    spots = [(-2.6, 2.0, 2.4), (3.0, 2.4, 2.0), (0.6, -3.0, 2.4)]
    z, r = soup("#7a3a0e", "#98541c", glaze="sand", around=spots, oil=420, oil_colour="#c8420f", alpha=0.9)
    f.chunks([(-2.6, 2.0), (3.0, 2.4), (0.6, -3.0)], z - 0.5, (2.7, 2.2, 1.7), "#7a3f20", "#45200e", rough=0.28, coat=0.8)
    f.shreds(k.spread(26, 1.4, x=3.6, y=-0.6), z + 0.6, "#e6c878", 2.4, 0.12)
    f.chilli_rings(k.spread(9, 4.6), z + 0.5, colour="#4f8a2c")
    f.coriander(-0.4, 0.2, z + 1.0, size=1.15)
    f.lime(5.4, -4.2, z + 0.3, r=1.3)


@dish("soup-pot", 21.6)
def _():
    z, r = f.pot(10.0, 6.8, fill=0.76)
    spots = [(-3.6, 2.6, 1.8), (3.6, 2.6, 1.6), (0.2, -3.4, 1.8)]
    f.liquid(r, z, "#8f5a22", "#a8743a", scale=0.4, around=spots, alpha=0.9)
    f.cubes([(-3.6, 2.6), (-1.4, 4.4), (0.2, -3.4), (2.4, -4.2), (-4.6, -1.4)], z - 0.3, 1.35, "#f6efdc", second="#ece0c4", rough=0.24, coat=0.6, tilt=12)
    f.cucumber(3.4, 2.4, z + 0.1, r=1.6, tip=(6, 6))
    f.cucumber(4.6, -0.2, z + 0.1, r=1.5, tip=(-6, 6))
    f.mushrooms([(0.8, 1.4), (-1.6, -0.6)], z + 0.3, "#a87f58", 1.1)
    f.chilli_rings(k.spread(8, 4.8), z + 0.5)
    f.spring_onion(k.spread(40, 5.4), z + 0.5)


@dish("coconut-noodles", 19.6)
def _():
    spots = [(-3.4, 2.8, 2.4)]
    z, r = soup("#dba646", "#e8c070", glaze="celadon", around=spots, oil=420, oil_colour="#c8420f", sss=0.3)
    f.noodles(6.6, 2.2, z=z - 1.0, colour="#efca62", thick=0.17, bundles=26, each=6, dip=0.8, heap=False)
    f.chunks([(2.6, 2.6), (4.2, 0.4), (1.2, 0.6)], z - 0.1, (1.6, 1.3, 1.0), "#c98f4c", "#8f5a24", rough=0.32, coat=0.6)
    f.egg(-3.4, 2.8, z - 0.7, turn=210, size=1.05)
    f.noodles(2.4, 2.2, z=z + 0.6, x=1.4, y=-3.6, colour="#d9a03c", second="#b8741c", thick=0.12, bundles=16, each=5, rough=0.4)
    f.onion(k.spread(6, 2.4, x=-2.8, y=-2.6), z + 0.5, r=0.9)
    f.coriander(-1.2, 0.0, z + 0.9, size=1.0)
    f.lime(5.6, -3.0, z + 0.2, r=1.3)


@dish("home-plate", 23.6)
def _():
    bed, w = on_plate(11.8, "white", band=BLUE)
    f.rice(5.0, h=3.0, x=-3.4, y=2.8, z=w)
    f.greens(-3.0, -5.0, w, r=2.7, leaves=10, stalks=9, turn=12)
    f.chunks(k.spread(7, 2.5, x=4.9, y=-2.8), w, (1.7, 1.35, 1.1), "#8a3a12", "#4f1c06", coat=0.8)
    f.fried_egg(4.4, 4.2, w + 0.1, r=3.3, turn=40)


@dish("karahi", 21.0)
def _():
    k.rim(10.5, 5.4)
    steel = f.glaze("steel")
    f.put(k.lathe(np.vstack([f._rounded([(0.0, 0.6), (4.0, 0.9), (7.6, 2.6), (9.6, 5.3)], 60), f._rounded([(9.8, 5.4), (9.8, 5.1), (7.8, 2.2), (4.0, 0.3), (0, 0)], 40)]), steel, 200))
    for s in (-1, 1):
        f.put(k.tube(k.curve_through([(s * 9.5, -2.2, 5.0), (s * 11.3, -1.4, 5.6), (s * 11.6, 0, 5.7), (s * 11.3, 1.4, 5.6), (s * 9.5, 2.2, 5.0)], 30), 0.42, steel, 16))
    z, r = 3.7, 8.5
    spots = [(-3.2, 2.6, 2.4), (3.2, 2.6, 2.2), (0.2, -3.0, 2.4)]
    f.liquid(r, z, "#a8340c", "#c8561c", scale=0.5, around=spots, sss=0.15)
    f.oil(420, r * 0.96, z, colour="#c8420f")
    f.chunks([(-3.2, 2.6), (3.2, 2.6), (0.2, -3.0), (-4.6, -2.4), (4.8, -1.6), (0.0, 1.0)], z - 0.4, (2.3, 1.8, 1.4), "#b04a16", "#6a2208", rough=0.24, coat=0.8, uneven=0.24)
    f.beans([(-0.8, 4.6), (1.6, 0.4), (-2.4, -0.4)], z + 1.5, colour="#4f8a2c", length=4.2, r=0.36, turn=30, spread=60)
    f.shreds(k.spread(20, 2.6), z + 1.7, "#ecd08a", 2.0, 0.1)
    f.coriander(2.4, -1.0, z + 1.6, size=1.05)


@dish("bone-soup", 19.6)
def _():
    spots = [(-2.4, 1.8, 2.6), (3.0, -1.2, 2.4)]
    z, r = soup("#b8782c", "#cf9548", glaze="blue", around=spots, oil=460, oil_colour="#d98a1c", alpha=0.85)
    for x, y, t in ((-2.4, 2.0, 24), (2.8, -1.4, 100)):
        a = math.radians(t)
        f.put(k.lump((2.9, 2.2, 1.7), f.material("#c08a58", rough=0.22, sss=0.3, coat=0.9, vary=("#96603a", 0.8), bump=("noise", 1.4, 0.1)), rough=0.14, level=5), x, y, z + 0.2, t)
        f.put(k.tube([(x + 1.6 * math.cos(a), y + 1.6 * math.sin(a), z + 0.8), (x + 3.8 * math.cos(a), y + 3.8 * math.sin(a), z + 0.9)], [0.95, 1.15], f.material("#ecdcb8", rough=0.42, vary=("#cda878", 1.0)), 26), 0, 0, 0)
    f.shreds(k.spread(20, 1.4, x=-3.6, y=-3.2), z + 0.5, "#ecd08a", 2.2, 0.11)
    f.chilli_rings(k.spread(8, 4.8), z + 0.4, colour="#4f8a2c")
    f.coriander(0.6, 3.8, z + 0.6, size=1.1)
    f.lime(-4.9, 5.0, z + 0.2, r=1.3)


@dish("haleem", 19.0)
def _():
    z, r = f.bowl(9.3, 6.0, "clay", band=None, fill=0.72)
    f.sauce(r, r, "#a8702c", "#8a5218", z=z - 0.6, h=1.1, lumpy=0.02, scale=0.9, rough=0.24, coat=0.7)
    f.oil(150, r * 0.9, z + 0.3, colour="#b8560c")
    f.shallots(k.spread(80, 2.6, x=-1.4, y=1.2), z + 0.9)
    f.shreds(k.spread(26, 1.3, x=3.4, y=-0.8), z + 0.8, "#ecd08a", 2.2, 0.11)
    f.chilli_rings(k.spread(9, 3.6, x=0.6, y=-2.6), z + 0.8, colour="#4f8a2c")
    f.coriander(-3.4, -2.8, z + 0.9, size=1.1)
    f.lime(4.6, 3.4, z + 0.8, r=1.5)


@dish("black-lentils", 19.0)
def _():
    z, r = soup("#4a2212", "#6a341c", r=9.3, h=6.0, glaze="steel", oil=120, oil_colour="#b85a0c", sss=0.15)
    f.chunks(k.spread(230, r * 0.92, tries=3), z - 0.14, (0.46, 0.36, 0.3), "#3a1c10", "#241008", rough=0.24, uneven=0.08, coat=0.9)
    f.drizzle([(4.2 * math.cos(a) * (0.35 + a / 14), 4.2 * math.sin(a) * (0.35 + a / 14)) for a in np.linspace(0, 11, 26)], z + 0.28, "#f8efdc", r=0.2)
    f.coriander(-0.2, 0.2, z + 0.7, size=1.15)


@dish("curry-rice", 24.0)
def _():
    bed, w = on_plate(12.0, "white", band=GREEN)
    f.rice(5.5, 7.2, h=2.7, x=-4.7, y=0.2, z=w)
    f.sauce(5.9, 7.0, "#8f4c14", "#6a340c", x=3.6, y=-0.2, z=w, h=1.0, lumpy=0.16, scale=0.6, rough=0.12)
    f.chunks([(2.4, 3.6), (6.0, 2.2), (3.0, 0.0), (6.6, -1.8), (3.2, -3.8)], w + 0.5, (1.9, 1.5, 1.2), "#7a4220", "#4a240e", rough=0.3, coat=0.8, uneven=0.2)
    f.cubes([(4.2, 5.2), (7.6, 0.4), (4.8, -5.4), (0.8, 2.0)], w + 0.6, 1.15, "#e0b45a", second="#c08a30", rough=0.26, coat=0.7, soft=0.5, tilt=24)
    f.cubes([(7.2, 3.6), (1.2, -2.2)], w + 0.6, 0.95, "#d9641c", rough=0.25, coat=0.7, soft=0.5, tilt=24)
    f.coriander(4.4, 1.0, w + 2.2, size=1.0)


@dish("fish-curry", 21.6)
def _():
    z, r = f.pot(10.0, 6.4, fill=0.78)
    spots = [(-2.4, 1.6, 3.0), (3.4, -1.8, 2.6)]
    f.liquid(r, z, "#b83a0c", "#d2601c", scale=0.45, around=spots, sss=0.15)
    f.oil(420, r * 0.96, z, colour="#c8420f")
    # Steaks, cut across: a band of skin round pale flakes, and the bone.
    flesh = f.material("#ffffff", rough=0.28, sss=0.35, sss_scale=0.3, coat=0.7, paint=True, bump=[("noise", 2.0, 0.07)])

    def paint(px, py, t):
        flake = math.sin((math.hypot(px * 0.8, py + 1.4) + 0.3 * k.fractal((px, py, 2), 0.8)) * 5.0)
        body = f.tone(f.tone("#f6e8d2", "#e6cdaa", 0.5 + 0.5 * flake), "#c9956a", max(0.0, 0.5 * k.fractal((px * 0.7, py * 0.7, 5), 1.0)))
        return f.tone(body, "#5f686a", (t - 0.88) / 0.05)

    for x, y, t in ((-2.6, 1.8, 20), (3.2, -1.6, -24)):
        f.slab(f.put(k.sheet(f._around(120, 3.2, 2.5, 2.3, 0.08, x), flesh, rings=40, lift=lambda px, py: 0.7 - 0.05 * (px * px + py * py), paint=paint), x, y, z + 0.4, t), 1.0)
        f.put(k.lump((0.42, 0.42, 0.3), f.material("#f3e6cc", rough=0.4, coat=0.4, vary=("#b98a5c", 1.4)), rough=0.1, level=3), x, y + 0.2, z + 1.2)
    f.beans([(-4.8, -3.0), (-3.6, -3.8), (-2.6, -4.4)], z + 0.4, colour="#5a8f34", length=4.0, r=0.5, turn=70, spread=10)
    f.tomato(4.4, 3.2, z - 0.6, r=1.7)
    f.tomato(1.4, 5.2, z - 0.6, r=1.5)
    f.basil(0.4, 0.4, z + 1.4, turn=10, size=1.05, colour="#4f8a34")


@dish("shredded-pork", 23.2)
def _():
    bed, w = on_plate(11.6, "white", band=BLUE)
    top = lambda x, y: w + 1.8 * (1 - (math.hypot(x, y) / 9) ** 2)
    f.sauce(7.8, 7.2, "#8a2c0c", "#5a1804", z=w, h=0.7, lumpy=0.2, scale=0.7, rough=0.07)
    for tint, count, wide in (("#a8653c", 70, 0.26), ("#8a4a28", 60, 0.24), ("#e8761c", 34, 0.17), ("#1f1410", 30, 0.2), ("#e6cf96", 34, 0.18), ("#5a9a3a", 22, 0.17)):
        f.shreds(k.spread(count, 6.8), lambda x, y: top(x, y) + between(-0.3, 0.5), tint, 3.2, wide)
    f.spring_onion(k.spread(24, 5.8), lambda x, y: top(x, y) + 0.8)


@dish("pineapple", 22.0)
def _():
    bed, w = on_plate(11.0, "indigo")
    flesh = f.material("#f3c22c", rough=0.2, sss=0.5, sss_scale=0.4, coat=0.7, vary=("#e6a81c", 0.6), bump=[("noise", 2.4, 0.06)], stretch=(1, 1, 0.3))
    for i, (x, y, t) in enumerate(((-3.6, 2.8, 10), (3.4, 3.2, 40), (0.2, -2.8, 80))):
        n, rings = 180, 12
        verts, faces = [], []
        for side in (0, 1):
            for ring_ in range(rings):
                q = 1.15 + (4.1 - 1.15) * ring_ / (rings - 1)
                for a in np.linspace(0, k.TAU, n, endpoint=False):
                    notch = 1 - (0.05 * abs(math.sin(a * 7)) ** 0.5 if ring_ == rings - 1 else 0)
                    verts.append((q * notch * math.cos(a), q * notch * math.sin(a), side * (1.1 + 0.05 * math.sin(a * 22) * (ring_ / rings))))
        for side in (0, 1):
            faces += [tuple(v + side * n * rings for v in g) for g in f._grid(rings, n, True)]
        for ring_ in (0, rings - 1):
            faces += [(ring_ * n + j, ring_ * n + (j + 1) % n, (rings + ring_) * n + (j + 1) % n, (rings + ring_) * n + j) for j in range(n)]
        f.put(k.mesh(verts, faces, flesh), x, y, w + 1.2 * i, t)


@dish("mussels", 21.0)
def _():
    z, r = f.bowl(10.3, 6.2, "white", band=BLUE, fill=0.5)
    f.liquid(r, z, "#c89a4a", "#dcb87a", scale=0.4, alpha=0.8)
    outer = f.material("#1c2430", rough=0.2, coat=0.8, vary=("#33405a", 0.7), bump=("noise", 2.0, 0.03), stretch=(1, 3, 1))
    inner = f.material("#b9c2cc", rough=0.18, coat=0.9, vary=("#7f8da0", 0.5))
    meat = f.material("#e08a34", rough=0.2, sss=0.4, coat=0.9, vary=("#c8661c", 0.8))
    for x, y in k.spread(15, 6.4, tries=30):
        t, lift = between(0, 360), 1.3 * (1 - (math.hypot(x, y) / 8.6) ** 2)
        shell = [(2.5 * math.cos(b) * (1 - 0.1 * math.cos(b)), 1.35 * math.sin(b) * (1 + 0.34 * math.cos(b))) for b in np.linspace(0, k.TAU, 60, endpoint=False)]
        tilt = (between(-16, 16), between(-16, 16))
        dish_ = lambda px, py: 0.75 * ((px / 2.5) ** 2 + (py / 1.5) ** 2)
        f.slab(f.put(k.sheet(shell, outer, rings=14, lift=dish_), x, y, z + lift + 0.4, t, tilt), 0.16)
        f.put(k.sheet([(px * 0.95, py * 0.95) for px, py in shell], inner, rings=14, lift=lambda px, py: dish_(px, py) + 0.12), x, y, z + lift + 0.4, t, tilt)
        f.put(k.lump((1.4, 0.8, 0.5), meat, rough=0.14, level=4), x, y, z + lift + 0.85, t, tilt)
    f.coriander(-1.0, 1.0, z + 2.8, size=1.0)
    f.chilli_rings(k.spread(8, 5.0), z + 2.4)


@dish("leaf-parcels", 24.0)
def _():
    bed, w = on_plate(12.0, "sand")
    for x, y, t in ((-0.2, 4.6, 6), (0.4, 0.2, 2), (-0.2, -4.2, 8)):
        a = math.radians(t)
        f.slab_of(x, y, w, 15.0, 3.5, 1.1, "#4f8a34", turn=t, soft=0.05, rough=0.4, coat=0.5, bump=[("noise", 1.4, 0.05)])
        for end in (-1, 1):
            f.put(k.tube([(end * 7.0, -0.9, 1.3), (end * 7.0, 0.9, 1.3)], 0.09, f.material("#d9b06a", rough=0.6), 10), x, y, w, t)
        for u, v in [(between(-6, 6), between(-1.3, 1.3)) for _ in range(9)]:
            f.put(k.sheet(f._around(30, between(0.3, 0.9), between(0.15, 0.4), 2, 0.4, u), f.material("#241a0c", rough=0.7, alpha=0.75), rings=4), x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a), w + 1.17, t + between(-20, 20))


@dish("lemon", 11.6)
def _():
    k.rim(5.8, 4)
    paint = lambda v, push: f.tone(f.tone("#efca2e", "#dda91a", 0.4 + 1.3 * k.fractal(v * 1.1 + 5, 1.0)), "#a9a83a", max(0.0, abs(v[0]) - 0.93) / 0.07 * 0.5)
    data = k.lump((4.3, 3.3, 3.2), f.material("#ffffff", rough=0.3, sss=0.15, coat=0.45, coat_rough=0.2, paint=True, bump=("cells", 5.0, 0.035)), rough=0.03, scale=0.9, paint=paint, level=6)
    # A nub at one end, and less of one where it hung.
    for vert in data.vertices:
        off = math.hypot(vert.co.y, vert.co.z) / 3.25
        vert.co.x += math.copysign((1.15 if vert.co.x > 0 else 0.55) * math.exp(-((off / 0.3) ** 2)), vert.co.x)
    whole = f.put(data, 0.5, -0.4, 3.2, 22)
    k.lay([f.leaf(4.6, 2.0, "#3d7430", -3.9, -1.9, 3.4, 78, (0, -4), curl=-0.4, fold=0.4)], [whole], 0.08)


# ---------------------------------------------------------------- the plate you can change

# Each thing on it is its own picture, taken where it stands and with the shadow
# it throws on the plate, so the page can lay any of them over the empty plate.
PLATE = {
    "greens": lambda w: f.greens(-5.6, -5.6, w, r=2.9, leaves=12, stalks=11, turn=18, size=0.84),
    "egg": lambda w: f.fried_egg(3.4, -6.2, w, r=3.6, turn=24, crisp=1.15),
    "rendang": lambda w: (
        f.sauce(2.9, 2.5, "#4a1f0a", "#2f1105", x=7.2, y=-0.9, z=w, h=0.7, lumpy=0.3, rough=0.12),
        f.chunks([(6.4, 0.3), (8.1, -2.0)], w + 0.2, (2.2, 1.75, 1.4), "#5a2810", "#2f1206", coat=0.7),
    ),
    "prawns": lambda w: [f.prawn(x, y, w, turn=t, size=0.84) for x, y, t in ((-8.1, 5.2, 60), (-4.9, 8.1, 30), (-0.6, 9.0, 0))],
    "rice": lambda w: f.rice(4.9, h=3.2, x=-2.5, y=1.0, z=w),
    "chicken": lambda w: f.drumstick(4.3, 4.9, w, turn=-24, size=1.2, crisp=0.09),
}
PLATE_ACROSS = 27.0


def empty_plate():
    return on_plate(13.5, "white", band=BLUE)[1]
