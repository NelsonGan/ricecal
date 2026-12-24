"""
The food on the website, modelled and lit.

Every dish is photographed the same way: from straight above, on nothing, in the
light of one large window to the upper left. A unit is a centimetre, so a glass
of tea beside a plate of rice is the size it would be on a table.

`recipes.py` puts these together into dishes and `render.py` photographs them.
"""

import functools
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

TAU = math.tau
rng = np.random.default_rng(1)


def reseed(name):
    """A dish starts from its own name, so it comes out the same every time."""
    global rng
    rng = np.random.default_rng(abs(hash_of(name)))


def hash_of(text):
    value = 2166136261
    for character in text:
        value = ((value ^ ord(character)) * 16777619) & 0xFFFFFFFF
    return value


def between(low, high):
    return float(rng.uniform(low, high))


def pick(items):
    return items[int(rng.integers(len(items)))]


# ---------------------------------------------------------------- colour


def linear(hex_colour):
    values = [int(hex_colour[at : at + 2], 16) / 255 for at in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values)


def blend(a, b, t):
    pair = [[int(c[at : at + 2], 16) for at in (1, 3, 5)] for c in (a, b)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(*pair))


# ---------------------------------------------------------------- material

_materials = {}


def material(
    colour,
    rough=0.45,
    sss=0.0,
    sss_scale=0.35,
    coat=0.0,
    coat_rough=0.08,
    metal=0.0,
    alpha=1.0,
    glass=0.0,
    ior=1.45,
    spots=None,
    vary=None,
    bump=None,
    paint=False,
    sheen=0.0,
    stretch=None,
    warm=True,
):
    """
    One surface. `vary` is a second colour the first drifts into, and at what
    scale. `spots` is the same with an edge to it. `bump` is `(kind, scale,
    height)`. `paint` takes the colour from the mesh, for things with a pattern.
    `warm` lets red travel furthest, as in flesh; a grain of rice loses its red
    altogether that way and comes out blue.
    """
    key = repr((colour, rough, sss, sss_scale, coat, coat_rough, metal, alpha, glass, ior, spots, vary, bump, paint, sheen, stretch, warm))
    if key in _materials:
        return _materials[key]

    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    put = lambda name, value: shader.inputs[name].default_value.__class__ and shader.inputs[name].__setattr__("default_value", value)

    put("Roughness", rough)
    put("Metallic", metal)
    put("IOR", ior)
    put("Alpha", alpha)
    put("Coat Weight", coat)
    put("Coat Roughness", coat_rough)
    put("Transmission Weight", glass)
    put("Sheen Weight", sheen)
    if sss:
        put("Subsurface Weight", sss)
        put("Subsurface Scale", sss_scale)
        put("Subsurface Radius", (1.0, 0.45, 0.25) if warm else (0.9, 0.9, 0.8))

    place = nodes.new("ShaderNodeTexCoord").outputs["Object"]
    # Every object gets its own patch of the pattern.
    info = nodes.new("ShaderNodeObjectInfo")
    shift = nodes.new("ShaderNodeVectorMath")
    shift.operation = "ADD"
    links.new(place, shift.inputs[0])
    spread = nodes.new("ShaderNodeVectorMath")
    spread.operation = "SCALE"
    spread.inputs[0].default_value = (37.0, 71.0, 13.0)
    links.new(info.outputs["Random"], spread.inputs["Scale"])
    links.new(spread.outputs[0], shift.inputs[1])
    where = shift.outputs[0]
    if stretch:
        pull = nodes.new("ShaderNodeVectorMath")
        pull.operation = "MULTIPLY"
        pull.inputs[1].default_value = stretch
        links.new(where, pull.inputs[0])
        where = pull.outputs[0]

    def pattern(scale, detail=4.0):
        node = nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        links.new(where, node.inputs["Vector"])
        return node.outputs[0]

    def mixed(under, over, factor):
        node = nodes.new("ShaderNodeMix")
        node.data_type = "RGBA"
        links.new(factor, node.inputs["Factor"])
        for value, socket in ((under, node.inputs["A"]), (over, node.inputs["B"])):
            colours = [i for i in node.inputs if i.name == socket.name and i.type == "RGBA"]
            if isinstance(value, tuple):
                colours[0].default_value = (*value, 1)
            else:
                links.new(value, colours[0])
        return next(o for o in node.outputs if o.type == "RGBA")

    def ramp(value, low, high):
        node = nodes.new("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        node.inputs["From Min"].default_value = low
        node.inputs["From Max"].default_value = high
        links.new(value, node.inputs["Value"])
        return node.outputs["Result"]

    if paint:
        source = nodes.new("ShaderNodeAttribute")
        source.attribute_name = "paint"
        surface = source.outputs["Color"]
    else:
        surface = linear(colour)
    if vary:
        second, scale, *rest = vary
        low, high = rest or (0.38, 0.62)
        surface = mixed(surface, linear(second), ramp(pattern(scale), low, high))
    if spots:
        second, scale, low, high = spots
        surface = mixed(surface, linear(second), ramp(pattern(scale, 6.0), low, high))
    if isinstance(surface, tuple):
        put("Base Color", (*surface, 1))
    else:
        links.new(surface, shader.inputs["Base Color"])

    if bump:
        height = None
        for kind, scale, amount in bump if isinstance(bump, list) else [bump]:
            if kind == "cells":
                node = nodes.new("ShaderNodeTexVoronoi")
                node.inputs["Scale"].default_value = scale
                links.new(where, node.inputs["Vector"])
                value = node.outputs["Distance"]
            else:
                value = pattern(scale, 6.0)
            node = nodes.new("ShaderNodeBump")
            node.inputs["Strength"].default_value = 1.0
            node.inputs["Distance"].default_value = amount
            links.new(value, node.inputs["Height"])
            if height:
                links.new(height, node.inputs["Normal"])
            height = node.outputs["Normal"]
        links.new(height, shader.inputs["Normal"])
        if coat:
            links.new(height, shader.inputs["Coat Normal"])

    _materials[key] = mat
    return mat


# ---------------------------------------------------------------- geometry


def add(obj):
    bpy.context.scene.collection.objects.link(obj)
    if _fixing:
        _fixed.add(obj.name)
    if _group:
        _whole[obj.name] = _group
    return obj


def mesh(verts, faces, mat, smooth=True, paint=None, name="o"):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    if smooth:
        data.polygons.foreach_set("use_smooth", [True] * len(data.polygons))
    if paint is not None:
        layer = data.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
        flat = np.ones((len(verts), 4), dtype=np.float32)
        flat[:, :3] = np.asarray(paint, dtype=np.float32)
        layer.data.foreach_set("color", flat.ravel())
    data.materials.append(mat)
    data.update()
    return data


def put(data, x=0.0, y=0.0, z=0.0, turn=0.0, tip=(0.0, 0.0), size=1.0):
    """Sets a mesh down somewhere. `turn` and `tip` are degrees."""
    obj = add(bpy.data.objects.new("o", data))
    scale = (size, size, size) if isinstance(size, (int, float)) else size
    obj.matrix_world = (
        Matrix.Translation((x, y, z))
        @ Matrix.Rotation(math.radians(turn), 4, "Z")
        @ Matrix.Rotation(math.radians(tip[0]), 4, "X")
        @ Matrix.Rotation(math.radians(tip[1]), 4, "Y")
        @ Matrix.Diagonal((*scale, 1))
    )
    return obj


def lathe(profile, mat, seg=180, wobble=0.0, paint=None):
    """Turns `(radius, height)` pairs on a wheel, with a potter's slight wobble."""
    profile = np.asarray(profile, float)
    angles = np.linspace(0, TAU, seg, endpoint=False)
    phase = rng.uniform(0, TAU, 3)
    wave = 1 + wobble * (np.sin(2 * angles + phase[0]) + 0.5 * np.sin(3 * angles + phase[1]) + 0.3 * np.sin(5 * angles + phase[2]))
    verts, colours = [], []
    for index, (r, z) in enumerate(profile):
        for a, w in zip(angles, wave):
            verts.append((r * w * math.cos(a), r * w * math.sin(a), z))
            if paint:
                colours.append(paint[index])
    faces = [
        (i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j)
        for i in range(len(profile) - 1)
        for j in range(seg)
    ]
    return mesh(verts, faces, mat, paint=colours or None)


def curve_through(points, count):
    """A smooth line through a few points (Catmull-Rom)."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    spans = len(p) - 3
    for t in np.linspace(0, spans, count):
        i = min(int(t), spans - 1)
        u = t - i
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def tube(path, radii, mat, seg=16, paint=None, flat=1.0, caps=True):
    """A skin round a line. `flat` squashes it, `paint` is a colour per ring."""
    path = np.asarray(path, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(path),))
    tangent = np.gradient(path, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True) + 1e-9
    up = np.array([0.0, 0.0, 1.0])
    verts, colours = [], []
    for index, (p, t, r) in enumerate(zip(path, tangent, radii)):
        side = np.cross(t, up)
        side /= np.linalg.norm(side) + 1e-9
        over = np.cross(side, t)
        for a in np.linspace(0, TAU, seg, endpoint=False):
            verts.append(p + r * (math.cos(a) * side + math.sin(a) * over * flat))
            if paint is not None:
                colours.append(paint[index])
    n = len(path)
    faces = [
        (i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j)
        for i in range(n - 1)
        for j in range(seg)
    ]
    if caps:
        faces += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    return mesh(verts, faces, mat, paint=colours or None)


_ball = {}


def sphere(level):
    if level not in _ball:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=level, radius=1)
        obj = bpy.context.object
        verts = np.array([v.co[:] for v in obj.data.vertices])
        faces = [tuple(f.vertices) for f in obj.data.polygons]
        bpy.data.objects.remove(obj)
        _ball[level] = (verts, faces)
    return _ball[level]


def fractal(point, scale, octaves=4):
    return noise.fractal(Vector(point) * scale, 1.0, 2.1, octaves)


def lump(size, mat, rough=0.18, scale=0.9, level=5, flat=0.0, paint=None):
    """
    Something cooked: a ball pulled about by noise. `flat` cuts its underside, so
    it sits on a plate rather than balancing on it.
    """
    size = np.broadcast_to(np.asarray(size, float), (3,))
    verts, faces = sphere(level)
    offset = rng.uniform(-50, 50, 3)
    out, colours = [], []
    for v in verts:
        push = fractal(v + offset, scale) * rough + fractal(v * 3 + offset, scale) * rough * 0.3
        p = v * (1 + push) * size
        if flat and p[2] < -flat * size[2]:
            p[2] = -flat * size[2] + (p[2] + flat * size[2]) * 0.12
        out.append(p)
        if paint:
            colours.append(paint(v, push))
    return mesh(out, faces, mat, paint=colours or None)


def sheet(outline, mat, rings=8, lift=None, paint=None, thick=0.0):
    """A flat thing cut to an outline `[(x, y)]` round the origin, then bent."""
    outline = np.asarray(outline, float)
    n = len(outline)
    verts, colours = [np.zeros(3)], []
    for ring in range(1, rings + 1):
        t = ring / rings
        for p in outline * t:
            verts.append(np.array([p[0], p[1], 0.0]))
    verts = np.array(verts)
    if lift:
        verts[:, 2] = [lift(x, y) for x, y, _ in verts]
    if paint:
        colours = [paint(x, y, (0 if i == 0 else ((i - 1) // n + 1) / rings)) for i, (x, y, _) in enumerate(verts)]
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for ring in range(rings - 1):
        a, b = 1 + ring * n, 1 + (ring + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    data = mesh(verts, faces, mat, paint=colours or None)
    if thick:
        data["thick"] = thick
    return data


def slab(obj, thick):
    """Gives a sheet its thickness."""
    mod = obj.modifiers.new("t", "SOLIDIFY")
    mod.thickness = thick
    mod.offset = 0
    return obj


def strands(paths, radius, mat, res=3):
    """Many lines at once: noodles, sprouts, shreds."""
    data = bpy.data.curves.new("c", "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = res
    data.use_fill_caps = True
    for path in paths:
        spline = data.splines.new("NURBS")
        spline.points.add(len(path) - 1)
        spline.points.foreach_set("co", np.hstack([path, np.ones((len(path), 1))]).ravel())
        spline.use_endpoint_u = True
        spline.order_u = 4
        spline.resolution_u = 3
    data.materials.append(mat)
    return add(bpy.data.objects.new("c", data))


def spread(count, radius, gap=0.0, x=0.0, y=0.0, squash=1.0, tries=14):
    """Places on a round of `radius`, no two nearer than they have to be."""
    placed = []
    for _ in range(count):
        best, room = None, -1.0
        for _ in range(tries):
            r, a = radius * math.sqrt(rng.uniform()), rng.uniform(0, TAU)
            p = np.array([x + r * math.cos(a), y + r * math.sin(a) * squash])
            near = min((np.hypot(*(p - q)) for q in placed), default=9e9)
            if near > room:
                best, room = p, near
        if room >= gap:
            placed.append(best)
    return placed


def off(places, x, y, r):
    """Those of them further than `r` from there."""
    return [p for p in places if math.hypot(p[0] - x, p[1] - y) > r]


def apart(places, gap, radius=None, clear=()):
    """
    Pushes places away from each other until no two are nearer than `gap`, inside
    a round of `radius`. `clear` is what else to keep off, as `(x, y, how far)`.
    """
    p = np.array(places, float)
    for _ in range(600):
        still = True
        for i in range(len(p)):
            for j in range(i):
                away = p[i] - p[j]
                far = np.hypot(*away)
                if far < gap - 1e-3:
                    push = (away / far if far > 1e-6 else np.array([1.0, 0.0])) * (gap - far) / 2
                    p[i], p[j], still = p[i] + push, p[j] - push, False
            for x, y, room in clear:
                away = p[i] - (x, y)
                far = np.hypot(*away)
                if far < room - 1e-3:
                    p[i], still = np.array((x, y)) + away / max(far, 1e-6) * room, False
            if radius and np.hypot(*p[i]) > radius:
                p[i] *= radius / np.hypot(*p[i])
        if still:
            break
    return [tuple(map(float, q)) for q in p]


# ---------------------------------------------------------------- lying on things


# What a dish stands in, which the food gives way to: the crockery and the soup.
_fixed = set()
_fixing = 0
# The parts of what goes up in one piece, by name.
_whole = {}
_group = None


def whole(build):
    """Marks what a function makes as one solid thing, which stays level on a slope."""

    @functools.wraps(build)
    def built(*args, **options):
        global _group
        outside, _group = _group, _group or object()
        try:
            return build(*args, **options)
        finally:
            _group = outside

    return built


def fixed(build):
    """Marks what a function puts on the table as something that does not give."""

    @functools.wraps(build)
    def built(*args, **options):
        global _fixing
        _fixing += 1
        try:
            return build(*args, **options)
        finally:
            _fixing -= 1

    return built


def loose():
    """Everything on the table that is food."""
    bpy.context.view_layer.update()
    return [obj for obj in bpy.context.scene.objects if obj.type in ("MESH", "CURVE") and obj.name != "floor" and obj.name not in _fixed]


def lift(obj, height, still=lambda px, py: False):
    """
    Raises a thing by `height(x, y)`, which takes arrays. A crumb goes up whole.
    Anything bigger bends, each part of it going up by the height under that part,
    so from above it has not moved. `still` is where a thing is left alone.
    """
    if obj.type == "CURVE":
        for spline in obj.data.splines:
            points = np.empty(len(spline.points) * 4)
            spline.points.foreach_get("co", points)
            points = points.reshape(-1, 4)
            if not still(*points[:, :2].mean(axis=0)):
                points[:, 2] += height(points[:, 0], points[:, 1])
                spline.points.foreach_set("co", points.ravel())
        return
    data, matrix = obj.data, np.array(obj.matrix_world)
    local = np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", local)
    local = local.reshape(-1, 3)
    world = local @ matrix[:3, :3].T + matrix[:3, 3]
    middle = (world.min(axis=0) + world.max(axis=0)) / 2
    if still(*middle[:2]):
        return
    if np.ptp(world, axis=0).max() < 1.2:
        obj.matrix_world = Matrix.Translation((0, 0, float(height(middle[:1], middle[1:2])[0]))) @ obj.matrix_world
        return
    rise = height(world[:, 0], world[:, 1])
    if np.abs(rise).max() < 1e-3:
        return
    if data.users > 1:
        obj.data = data = data.copy()
    local += np.outer(rise, np.linalg.inv(matrix[:3, :3]) @ (0, 0, 1))
    data.vertices.foreach_set("co", local.ravel())
    data.update()


def lift_all(things, height, still=lambda px, py: False):
    """`lift`, for a lot of things, with whatever is `whole` raised as one."""
    solid = {}
    for obj in things:
        if obj.name in _whole:
            solid.setdefault(_whole[obj.name], []).append(obj)
        else:
            lift(obj, height, still)
    for parts in solid.values():
        corners = np.array([obj.matrix_world @ Vector(corner) for obj in parts for corner in obj.bound_box])
        x, y = ((corners.min(axis=0) + corners.max(axis=0)) / 2)[:2]
        if not still(x, y):
            up = Matrix.Translation((0, 0, float(height(np.array([x]), np.array([y]))[0])))
            for obj in parts:
                obj.matrix_world = up @ obj.matrix_world


def top_of(things):
    """How high some things come, as `height(x, y)`. It is None beside them."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    corners, faces, count = [], [], 0
    for obj in things:
        shown = obj.evaluated_get(graph)
        data = shown.to_mesh()
        data.calc_loop_triangles()
        local = np.empty(len(data.vertices) * 3)
        data.vertices.foreach_get("co", local)
        three = np.empty(len(data.loop_triangles) * 3, int)
        data.loop_triangles.foreach_get("vertices", three)
        matrix = np.array(obj.matrix_world)
        corners.append(local.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3])
        faces.append(three.reshape(-1, 3) + count)
        count += len(data.vertices)
        shown.to_mesh_clear()
    if not count:
        return lambda x, y: None
    tree = BVHTree.FromPolygons(np.vstack(corners).tolist(), np.vstack(faces).tolist(), all_triangles=True)

    def height(x, y):
        hit = tree.ray_cast(Vector((x, y, 1e3)), Vector((0, 0, -1)))[0]
        return hit and hit.z

    return height


def lay(things, on, gap=0.05, slope=0.8):
    """
    Lays thin things, one after another, on what is there and on each other: no
    part of one is left inside anything. Where one is held up it comes down again
    no steeper than `slope`, as a leaf does and a cloth would not.
    """
    tops = [top_of(on)]
    for obj in things:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        matrix = np.array(obj.matrix_world)
        local = np.empty(len(obj.data.vertices) * 3)
        obj.data.vertices.foreach_get("co", local)
        local = local.reshape(-1, 3)
        at = local @ matrix[:3, :3].T + matrix[:3, 3]
        under = np.array([max((h for h in (top(x, y) for top in tops) if h is not None), default=-1e9) for x, y, _ in at])
        rise = np.maximum(0, under + gap - at[:, 2])
        held = np.flatnonzero(rise)
        held = held[:: len(held) // 600 + 1]
        for i in held:
            rise = np.maximum(rise, rise[i] - slope * np.hypot(*(at[:, :2] - at[i, :2]).T))
        local += np.outer(rise, np.linalg.inv(matrix[:3, :3]) @ (0, 0, 1))
        obj.data.vertices.foreach_set("co", local.ravel())
        obj.data.update()
        tops.append(top_of([obj]))


# ---------------------------------------------------------------- the studio


_rims = []


def rim(radius, height):
    """Crockery says how wide it is and how high up, for `compose`."""
    _rims.append((radius, height))


def compose(across, fill=0.8):
    """Backs the camera off until the crockery takes up `fill` of the frame."""
    eye = bpy.context.scene.camera
    lens = eye.data.lens / eye.data.sensor_width
    rims = _rims or [(across / 2, 0.0)]
    distance = max(2 * r / fill * lens + h for r, h in rims)
    eye.location = (0, 0, distance)


def studio(width=32.0, pixels=1000, samples=192, tilt=0.0):
    """Clears the table and sets the lights. `width` is how much of it is seen."""
    global _ball
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()
    _ball = {}
    _rims.clear()
    _fixed.clear()
    _whole.clear()

    scene = bpy.context.scene
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"

    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = "GPU"
    cycles.samples = samples
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.012
    cycles.use_denoising = True
    cycles.denoiser = "OPENIMAGEDENOISE"
    cycles.max_bounces = 10
    cycles.transparent_max_bounces = 16
    cycles.caustics_reflective = False
    cycles.caustics_refractive = False
    cycles.sample_clamp_indirect = 6
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = pixels
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.15

    camera = bpy.data.cameras.new("camera")
    camera.lens = 135
    camera.sensor_width = 36
    distance = width * camera.lens / camera.sensor_width
    camera.clip_end = 2000
    eye = add(bpy.data.objects.new("camera", camera))
    angle = math.radians(tilt)
    eye.location = (0, -distance * math.sin(angle), distance * math.cos(angle))
    eye.rotation_euler = (angle, 0, 0)
    scene.camera = eye

    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    back = world.node_tree.nodes["Background"]
    back.inputs[0].default_value = (*linear("#f3f1ee"), 1)
    back.inputs[1].default_value = 0.5
    scene.world = world

    def lamp(at, size, power, colour="#ffffff", tall=None, shine=False):
        light = bpy.data.lights.new("l", "AREA")
        light.energy = power
        light.color = linear(colour)
        light.size = size
        if tall:
            light.shape = "RECTANGLE"
            light.size_y = tall
        obj = add(bpy.data.objects.new("l", light))
        obj.location = at
        obj.rotation_euler = (Vector((0, 0, 0)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        if shine:
            obj.visible_diffuse = obj.visible_transmission = obj.visible_volume_scatter = False
        return obj

    # The window, the paler side of the room, and a card held near the lens for
    # the wet things: a flat soup seen from above has nothing else to reflect.
    lamp((-40, 40, 62), 36, 98000, "#fff8ef", 46)
    lamp((56, -36, 62), 70, 11000, "#f4f6fb")
    lamp((-20, 24, 74), 13, 15000, "#ffffff", 30, shine=True)

    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-200, -200, 0), (200, -200, 0), (200, 200, 0), (-200, 200, 0)], [], [(0, 1, 2, 3)])
    ground = add(bpy.data.objects.new("floor", floor))
    ground.is_shadow_catcher = True
    return scene


def shoot(path):
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
