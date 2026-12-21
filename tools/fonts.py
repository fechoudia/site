"""Builds the site font and the 3D letters from the Archivo variable font.

Run with: npm run assets:fonts

- src/shared/fonts/archivo.woff2: only the characters and widths the site can use.
- src/journey/glyphs.bin: outlines as quadratic curves, turned into solids in the browser (src/journey/glyphs.js).
"""

from io import BytesIO
from pathlib import Path

import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2"
FONT = ROOT / "src/shared/fonts/archivo.woff2"
GLYPHS = ROOT / "src/journey/glyphs.bin"

# Printable ASCII, Latin-1 (all Portuguese accents) and common typographic marks.
TEXT = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC]
WIDTHS = (62, 100)  # the site never goes wider than normal
FEATURES = ["kern", "mark", "mkmk", "ccmp", "locl", "liga", "calt", "rlig", "rvrn"]

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzáâãàéêíóôõúç0123456789.,$%?!"
STYLES = [(800, LETTERS), (200, "R$0123456789")]
WIDTH = 74
UNITS = 16  # stored steps per font unit


def build_font():
    # Only the unused widths are removed. Trimming weights, or dropping glyph names, makes browsers draw
    # letter edges a fraction of a pixel differently.
    font = instancer.instantiateVariableFont(TTFont(SOURCE), {"wdth": WIDTHS})
    subsetter = Subsetter(Options(flavor="woff2", layout_features=FEATURES, hinting=False, glyph_names=True))
    subsetter.populate(unicodes=TEXT)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(FONT)


class Stream:
    """Zigzag varints, read back by src/shared/engine/packed.js."""

    def __init__(self):
        self.data = bytearray()

    def write(self, value):
        n = -value * 2 - 1 if value < 0 else value * 2
        while n > 127:
            self.data.append(n & 127 | 128)
            n >>= 7
        self.data.append(n)

    def deltas(self, values, stride=1):
        for i, value in enumerate(values):
            self.write(int(value) - (int(values[i - stride]) if i >= stride else 0))


def contours(glyph_set, name):
    """Closed contours as [on, control, on, control, ...]; a straight line repeats its start as control."""
    pen = DecomposingRecordingPen(glyph_set)
    glyph_set[name].draw(pen)
    found = []
    for operation, args in pen.value:
        if operation == "moveTo":
            found.append([args[0]])
        elif operation == "lineTo":
            found[-1] += [found[-1][-1], args[0]]
        elif operation == "qCurveTo":
            *controls, end = args
            for i, control in enumerate(controls):
                last = i == len(controls) - 1
                target = end if last else tuple((a + b) / 2 for a, b in zip(control, controls[i + 1]))
                found[-1] += [control, target]
    out = []
    for points in found:
        ring = np.round(np.array(points) * UNITS).astype(int)
        # Close the contour: the last point is the first one, either already there or joined by a line.
        ring = ring[:-1] if np.array_equal(ring[0], ring[-1]) else np.vstack([ring, ring[-1:]])
        out.append(ring)
    return out


def area(ring):
    x, y = ring.T
    return float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2


def inside(point, ring):
    (x, y), hit = point, False
    for (x0, y0), (x1, y1) in zip(ring, np.roll(ring, -1, axis=0)):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def turn(ring, sign):
    """Reversed contours still start on a curve point: [p0, c0, p1, c1] -> [p0, c1, p1, c0]."""
    return ring if area(ring[::2]) * sign > 0 else np.roll(ring[::-1], 1, axis=0)


def shapes(rings):
    """Groups each outer contour (counter-clockwise) with its holes (clockwise)."""
    parents = [[j for j, other in enumerate(rings) if j != i and inside(ring[0], other[::2])] for i, ring in enumerate(rings)]
    return [
        [turn(rings[i], 1)] + [turn(rings[j], -1) for j, p in enumerate(parents) if len(p) == len(around) + 1 and i in p]
        for i, around in enumerate(parents)
        if len(around) % 2 == 0
    ]


def build_glyphs():
    stream = Stream()
    header = TTFont(SOURCE)
    for value in (header["head"].unitsPerEm, header["hhea"].ascent, header["hhea"].descent, UNITS):
        stream.write(value)
    for weight, letters in STYLES:
        font = instancer.instantiateVariableFont(TTFont(SOURCE), {"wght": weight, "wdth": WIDTH}, overlap=instancer.OverlapMode.REMOVE)
        glyph_set, names = font.getGlyphSet(), font.getBestCmap()
        stream.write(weight)
        stream.write(len(letters))
        for letter in letters:
            stream.write(ord(letter))
            found = shapes(contours(glyph_set, names[ord(letter)]))
            stream.write(len(found))
            for shape in found:
                stream.write(len(shape))
                for ring in shape:
                    stream.write(len(ring))
                    stream.deltas(ring.ravel(), 2)
    GLYPHS.write_bytes(stream.data)


build_font()
build_glyphs()
for file in (FONT, GLYPHS):
    print(f"{file.relative_to(ROOT)}: {file.stat().st_size / 1024:.1f} KB")
