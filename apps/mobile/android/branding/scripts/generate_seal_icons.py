#!/usr/bin/env python3
"""Draw every Thesis icon file: the gold seal (an engraved ring with a serif T) and the white T for notifications.

    python3 branding/scripts/generate_seal_icons.py      # needs Pillow; run it from anywhere

One unit is 1/1024 of the visible part of the launcher icon, which is 72 of the 108 dp of an adaptive icon.
The same ring and letter are drawn by the app in ui/screens/ThesisSeal.kt: change both together.
"""
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ANDROID = Path(__file__).resolve().parents[2]
RES = ANDROID / "app/src/main/res"
BRANDING = ANDROID / "branding"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

C = 512  # the middle
RIM, HOLE, WAVE, PETALS, STRANDS = 432, 300, 56, 12, 10
GOLD = [(0.0, (255, 240, 201)), (0.45, (227, 190, 120)), (1.0, (169, 122, 54))]  # top left to bottom right
LETTER = (255, 233, 184)
GROUND = [(0.0, (58, 42, 18)), (0.55, (23, 17, 10)), (1.0, (10, 10, 10))]  # from (512, 470) out to 800
# The T of Newsreader Medium, in the font's own units (y up): its stem, then its arms.
STEM = [(573, 1318), (799, 1318), (799, 88), (960, 37), (960, 0), (412, 0), (412, 37), (573, 88)]
ARMS = [(1222, 1279), (144, 1279), (252, 1302), (84, 968), (39, 977), (88, 1441), (110, 1441), (265, 1351), (167, 1370),
        (1199, 1370), (1109, 1351), (1264, 1441), (1286, 1441), (1335, 977), (1290, 968), (1122, 1302)]
T_SCALE, T_X, T_Y = 0.23317, 351.81, 680.0
SMOOTH = 4  # drawn this much larger, then made smaller
STORED = dict(quality=92, method=6)


def ramp(stops, t):
    t = min(1.0, max(0.0, t))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            u = (t - a) / (b - a)
            return tuple(round(x + (y - x) * u) for x, y in zip(ca, cb))
    return stops[-1][1]


def letter_mask(size, unit, x0, y0, scale=1.0):
    """The letter as an alpha mask; `scale` grows it around the middle."""
    mask = Image.new("L", (size, size))
    draw = ImageDraw.Draw(mask)
    for part in (STEM, ARMS):
        line = [
            ((C + (T_X + x * T_SCALE - C) * scale - x0) * unit, (C + (T_Y - y * T_SCALE - C) * scale - y0) * unit)
            for x, y in part
        ]
        draw.polygon(line, fill=255)
        draw.line([*line, line[0], line[1]], fill=255, width=max(1, round(6 * scale * unit)), joint="curve")
    return mask


def ring_mask(size, unit, x0, y0):
    mask = Image.new("L", (size, size))
    draw = ImageDraw.Draw(mask)
    steps = 1440
    for strand in range(STRANDS):
        line = []
        for i in range(steps + 2):
            a = 2 * pi * i / steps
            r = (RIM + HOLE) / 2 + WAVE * cos(PETALS * a + 2 * pi * strand / STRANDS)
            line.append(((C + r * cos(a) - x0) * unit, (C + r * sin(a) - y0) * unit))
        draw.line(line, fill=255, width=max(1, round(7 * unit)), joint="curve")
    for r in (RIM, HOLE):
        o = r + 6
        box = [(C - o - x0) * unit, (C - o - y0) * unit, (C + o - x0) * unit, (C + o - y0) * unit]
        draw.ellipse(box, outline=255, width=max(1, round(12 * unit)))
    return mask


def smooth(size, colour_at, cells=192):
    """A picture without edges is worked out small and made larger."""
    small = Image.new("RGB", (cells, cells))
    small.putdata([colour_at((i % cells + 0.5) / cells, (i // cells + 0.5) / cells) for i in range(cells * cells)])
    return small.resize((size, size), Image.Resampling.BICUBIC)


def seal(size, x0=0.0, y0=0.0, span=1024.0):
    """The seal on nothing. The picture shows `span` units from (x0, y0)."""
    big = size * SMOOTH
    ring = ring_mask(big, big / span, x0, y0).resize((size, size), Image.Resampling.LANCZOS)
    letter = letter_mask(big, big / span, x0, y0).resize((size, size), Image.Resampling.LANCZOS)
    dx, dy = 620, 880  # the gold runs from (200, 80) to (820, 960)
    colour = smooth(size, lambda u, v: ramp(GOLD, ((x0 + u * span - 200) * dx + (y0 + v * span - 80) * dy) / (dx * dx + dy * dy)))
    colour.paste(LETTER, (0, 0, size, size), letter)
    out = colour.convert("RGBA")
    out.putalpha(ImageChops.lighter(ring, letter))
    return out


def ground(size, x0=0.0, y0=0.0, span=1024.0):
    return smooth(
        size, lambda u, v: ramp(GROUND, ((x0 + u * span - 512) ** 2 + (y0 + v * span - 470) ** 2) ** 0.5 / 800)
    ).convert("RGBA")


def cut(picture, corner):
    """`picture` with round corners; `corner` is a share of its width."""
    size = picture.width * SMOOTH
    mask = Image.new("L", (size, size))
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], corner * size, fill=255)
    out = picture.copy()
    out.putalpha(mask.resize(picture.size, Image.Resampling.LANCZOS))
    return out


def save(picture, path, **options):
    path.parent.mkdir(parents=True, exist_ok=True)
    picture.save(path, **options)
    print(path.relative_to(ANDROID), picture.width, path.stat().st_size)


def main():
    whole = dict(x0=-256.0, y0=-256.0, span=1536.0)  # all 108 dp of an adaptive icon
    for name, density in DENSITIES.items():
        layer = round(108 * density)
        save(seal(layer, **whole), RES / f"mipmap-{name}/ic_launcher_foreground.webp", **STORED)
        save(ground(layer, **whole), RES / f"mipmap-{name}/ic_launcher_background.webp", **STORED)
        flat = Image.alpha_composite(ground(round(48 * density)), seal(round(48 * density)))
        save(cut(flat, 0.22), RES / f"mipmap-{name}/ic_launcher.png")
        save(cut(flat, 0.5), RES / f"mipmap-{name}/ic_launcher_round.png")
        note = round(24 * density)
        white = Image.new("RGBA", (note, note), (255, 255, 255, 0))
        white.putalpha(letter_mask(note * 8, note * 8 / 1024, 0, 0, 2.5).resize((note, note), Image.Resampling.LANCZOS))
        save(white, RES / f"drawable-{name}/ic_notification.png")
        if name == "xxxhdpi":
            save(white, BRANDING / "generated/thesis_notification_96.png")
    # The opening screen shows its picture 288 dp wide and keeps the middle two thirds.
    save(seal(864, **whole), RES / "drawable-xxhdpi/ic_seal_splash.webp", **STORED)
    for size, path in ((512, "generated/thesis_play_store_512.png"), (1024, "source/thesis_seal_master.png")):
        save(Image.alpha_composite(ground(size), seal(size)).convert("RGB"), BRANDING / path)


if __name__ == "__main__":
    main()
