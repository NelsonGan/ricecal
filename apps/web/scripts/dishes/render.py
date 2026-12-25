"""
Photographs the dishes in `recipes.py` for the website.

    uv run --python 3.13 --with bpy==5.3.1 --with numpy --with pillow \\
        python apps/web/scripts/dishes/render.py [name …]

With no names it does all of them, which takes about an hour on an M4. Each one
becomes `<name>.webp` in `public/dishes/large`, `medium` and `small`. `plate` is
the one on the home page that a reader can change: a picture for each thing on
it, in `public/dishes/plate`. `src/lib/pictures.ts` is rewritten to match. RAW, a
folder, keeps the pictures as they left the camera.
"""

import os
import sys
import tempfile
import time

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import food  # noqa: E402
import kit  # noqa: E402
import recipes  # noqa: E402

WEB = os.path.dirname(os.path.dirname(HERE))
# Pixels across, and WebP quality: a dish that is the subject, one among others, a list.
SIZES = {"large": (800, 76), "medium": (480, 76), "small": (192, 78)}
PIXELS, SAMPLES = 1000, 72


def finish(picture, keep=0.56):
    """
    Lightens the shadow, which one window alone leaves too heavy for a page, and
    lets it go before the edge of the frame, so nothing is ever seen to be cut.
    """
    data = np.asarray(picture.convert("RGBA"), dtype=np.float32) / 255
    colour, alpha = data[..., :3], data[..., 3]
    size = alpha.shape[0]
    out = np.abs((np.arange(size) + 0.5) / size - 0.5) ** 2.6
    fade = np.clip((0.5 - (out[:, None] + out[None, :]) ** (1 / 2.6)) / 0.1, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    # Black, or as near it as the noise in a render allows.
    shadow = np.clip((0.07 - colour.max(axis=2)) / 0.04, 0, 1) * (alpha < 0.985)
    # The faintest of it goes too, but gradually: a line where it stops shows.
    toe = np.clip(alpha / 0.09, 0, 1)
    kept = alpha * keep * toe * toe * (3 - 2 * toe) * fade
    done = np.dstack([colour, alpha + (kept - alpha) * shadow])
    return Image.fromarray((np.clip(done, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def save(picture, size, quality, path):
    target = os.path.join(WEB, "public", "dishes", path)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    picture.resize((size, size), Image.LANCZOS).save(target, quality=quality, method=6, alpha_quality=100)


def develop(name, raw):
    picture = finish(Image.open(raw))
    for folder, (size, quality) in SIZES.items():
        save(picture, size, quality, f"{folder}/{name}.webp")
    if name == "nasi-lemak":
        # For the share card, whose renderer reads neither WebP nor transparency well.
        card = Image.new("RGBA", picture.size, "#f8f8f6")
        card.alpha_composite(picture)
        card.convert("RGB").resize((620, 620), Image.LANCZOS).save(os.path.join(WEB, "src", "app", "og-dish.jpg"), quality=84)


def shoot(name, folder):
    across, draw = recipes.DISHES[name]
    kit.reseed(name)
    kit.studio(across / 0.8, PIXELS, SAMPLES)
    food.clear()
    draw()
    food.settle()
    kit.compose(across)
    raw = os.path.join(folder, f"{name}.png")
    kit.shoot(raw)
    develop(name, raw)


def shoot_plate(folder):
    """The empty plate, then each thing alone, with the plate there only to be shaded."""
    for name, draw in [("empty", None), *recipes.PLATE.items()]:
        kit.reseed(f"plate {name}")
        scene = kit.studio(recipes.PLATE_ACROSS / 0.8, PIXELS, SAMPLES)
        food.clear()
        well = recipes.empty_plate()
        crockery = [thing for thing in scene.objects if thing.type == "MESH"]
        kit.compose(recipes.PLATE_ACROSS, fill=0.9)
        if draw:
            for thing in crockery:
                thing.is_shadow_catcher = True
            draw(well)
            food.settle()
        raw = os.path.join(folder, f"plate-{name}.png")
        kit.shoot(raw)
        save(finish(Image.open(raw), 0.9 if draw else 0.56), 1000, 78, f"plate/{name}.webp")


def index():
    """The names, and how wide each one is, for `src/lib/plates.ts`."""
    lines = [f'  "{name}": {across:g},' if "-" in name else f"  {name}: {across:g}," for name, (across, _) in sorted(recipes.DISHES.items())]
    with open(os.path.join(WEB, "src", "lib", "pictures.ts"), "w") as out:
        out.write("\n".join([
            "// Written by scripts/dishes/render.py. Do not edit.",
            "",
            "/** Every dish there is a picture of, and how many centimetres wide it is. */",
            "export const PICTURES = {",
            *lines,
            "} as const;",
            "",
            "export type Picture = keyof typeof PICTURES;",
            "",
        ]))


if __name__ == "__main__":
    keep = os.environ.get("RAW") or tempfile.mkdtemp()
    os.makedirs(keep, exist_ok=True)
    for name in sys.argv[1:] or [*recipes.DISHES, "plate"]:
        started = time.time()
        if name == "plate":
            shoot_plate(keep)
        else:
            shoot(name, keep)
        print(f"{name}: {time.time() - started:.1f} s", flush=True)
    index()
