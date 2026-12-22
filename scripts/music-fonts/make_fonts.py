#!/usr/bin/env python3
"""Draws the eight music fonts of the book maker and writes them to src/studio/music-fonts.

  pip install fonttools brotli shapely numpy
  python scripts/music-fonts/make_fonts.py [name ...]

No font here is a style of lettering. Each has a rule taken from its music, and the letters are what
the rule makes of the same centre lines (skeletons.py):

  Pop     fizz: letters filled with bubbles that rise and escape
  Jazz    a quartet: every stroke is played by another instrument, and a letter that returns is played anew
  Blues   twelve strings run through the whole line, and bend and swell where a letter is
  Indie   tape that runs from reel to reel
  Rock    strummed with plectrums
  Metal   iron filings around a magnet in the shape of the letter
  Disco   every letter is on a mirror ball, turned a little further
  Techno  one endless pulse, out of phase inside the letters
"""
import math
import random
import sys
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely import affinity, contains_xy, distance, points, prepare
from shapely.geometry import LineString, MultiLineString, MultiPoint, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

import skeletons as sk

UPM = 2000
S = UPM / 1000
OUT = Path(__file__).resolve().parents[2] / 'src/studio/music-fonts'
SMALL = 'abcdefghijklmnopqrstuvwxyz\u00e6\u00f8'


def polygons(shape):
    return [g for g in getattr(shape, 'geoms', [shape]) if g.geom_type == 'Polygon' and not g.is_empty]


def ends(pts):
    """The open ends of a stroke, each with the direction it leaves in."""
    if math.dist(pts[0], pts[-1]) < 1:
        return []
    def way(a, b):
        d = math.dist(a, b)
        return ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
    return [(pts[0], way(pts[1], pts[0])), (pts[-1], way(pts[-2], pts[-1]))]


class Path_:
    """A stroke by distance: where it is and which way it runs."""

    def __init__(self, pts):
        self.line = LineString(pts)
        self.length = self.line.length

    def at(self, s):
        p = self.line.interpolate(s)
        a, b = self.line.interpolate(max(0, s - 6)), self.line.interpolate(min(self.length, s + 6))
        return p.x, p.y, math.atan2(b.y - a.y, b.x - a.x)

    def ribbon(self, width, off=lambda k: 0, step=9):
        """A band whose width, and distance from the line, change along the way (k from 0 to 1)."""
        n = max(2, round(self.length / step))
        parts, last = [], None
        for i in range(n + 1):
            k = i / n
            x, y, a = self.at(self.length * k)
            o, r = off(k), max(1.0, width(k) / 2)
            dot = Point(x - math.sin(a) * o, y + math.cos(a) * o).buffer(r, quad_segs=6)
            if last is not None:
                parts.append(unary_union([last, dot]).convex_hull)
            last = dot
        return unary_union(parts)


class Font:
    weight = 90.0  # how far the centre lines keep from the top, the foot and the sides
    width = 1.0
    side = 40.0
    space = 270
    unicase = False  # small letters are the capitals again
    kern = True
    takes = 1  # how many versions of each letter, used in turn
    accent_gap = 50

    def __init__(self):
        self.letters = sk.letters()
        self.accents = sk.accents()

    def at(self, p):
        w = self.weight
        return (p[0] * self.width + w / 2, w / 2 + p[1] * (700 - w) / 700)

    def strokes(self, ch):
        """Lines of points in place, and the dots on their own."""
        w, all_ = self.letters[ch]
        return w * self.width + self.weight, [[self.at(p) for p in s] for s in all_ if s[0] != sk.DOT], [self.at(s[1:]) for s in all_ if s[0] == sk.DOT]

    def solid(self, ch, w):
        """The plain heavy letter, for the fonts that carve it out of something else."""
        _, lines, dots = self.strokes(ch)
        r = w / 2
        parts = [LineString(l).buffer(r, join_style='mitre', mitre_limit=1.6, cap_style='flat') for l in lines]
        parts += [Point(x, y).buffer(r * 1.1) for x, y in dots]
        return unary_union(parts)

    def glyph(self, ch, take=0):
        """The shape and its advance."""
        w, lines, dots = self.strokes(ch)
        rng = random.Random(f'{self.name}{ch}{take}')
        shape = self.draw(ch, lines, dots, rng)
        x0, _, x1, _ = shape.bounds
        return affinity.translate(shape, self.side - x0), x1 - x0 + 2 * self.side

    def mark(self, name):
        lines = [s for s in self.accents[name] if s[0] != sk.DOT]
        dots = [s[1:] for s in self.accents[name] if s[0] == sk.DOT]
        return unary_union([LineString(l).buffer(20) for l in lines] + [Point(d).buffer(28) for d in dots])

    def gap(self):
        return Polygon(), self.space


def pack(shape, rng, sizes, gap, tries):
    """Fills a shape with circles that do not touch: at each height as large as `sizes` allows."""
    prepare(shape)
    x0, y0, x1, y1 = shape.bounds
    edge = shape.boundary
    spots = []
    while len(spots) < tries:
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        if contains_xy(shape, x, y):
            spots.append((x, y))
    room = distance(points(spots), edge)
    order = sorted(range(tries), key=lambda i: -min(room[i], sizes((spots[i][1] - y0) / (y1 - y0)) * rng.uniform(0.55, 1)))
    out = []
    for i in order:
        x, y = spots[i]
        r = min(room[i], sizes((y - y0) / (y1 - y0)))
        for cx, cy, cr in out:
            r = min(r, math.hypot(x - cx, y - cy) - cr - gap)
            if r < 7:
                break
        if r >= 7:
            out.append((x, y, r))
    return out


class Pop(Font):
    """Fizz: letters filled with bubbles that rise and escape."""
    name = 'Pop'
    weight = 150
    width = 0.98
    side = 16

    def bubble(self, x, y, r, rng):
        q = max(5, min(16, round(r / 3)))
        disc = Point(x, y).buffer(r, quad_segs=q)
        if r > 26:
            # A shine on the large ones.
            a = LineString([(x + 0.62 * r * math.cos(t), y + 0.62 * r * math.sin(t)) for t in [2.0 + 0.16 * i for i in range(7)]])
            return disc.difference(a.buffer(r * 0.11, quad_segs=4))
        if r > 13 and rng.random() < 0.45:
            return disc.difference(Point(x, y).buffer(r - 7, quad_segs=q))
        return disc

    def draw(self, ch, lines, dots, rng):
        body = unary_union([LineString(l).buffer(self.weight / 2, quad_segs=8) for l in lines] + [Point(d).buffer(74) for d in dots])
        found = pack(body, rng, lambda k: 72 - 52 * k ** 1.2, 3, 1500 if body.area > 60000 else 500)
        if ch.isalnum():
            # A few get away from the top.
            x0, _, x1, y1 = body.bounds
            for i in range(3):
                found.append((rng.uniform(x0 + 40, x1 - 20), y1 + 22 + 34 * i + rng.uniform(0, 14), 14 - 3 * i))
        return unary_union([self.bubble(x, y, r, rng) for x, y, r in found])

    def mark(self, name):
        rng = random.Random(name)
        whole = super().mark(name).buffer(10)
        return unary_union([self.bubble(x, y, r, rng) for x, y, r in pack(whole, rng, lambda k: 30, 3, 200)])


class Jazz(Font):
    """A quartet: every stroke is played by another instrument, and a letter that returns is played anew."""
    name = 'Jazz'
    weight = 120
    width = 1.02
    side = 26
    takes = 3
    kern = False

    def bass(self, p, rng):
        flip = rng.random() < 0.5
        return p.ribbon(lambda k: 14 + 150 * ((1 - k) if flip else k) ** 1.3)

    def sax(self, p, rng):
        waves = max(1, round(p.length / 260))
        return p.ribbon(lambda k: 24 + 92 * math.sin(math.pi * waves * k) ** 2, lambda k: 14 * math.sin(2 * math.pi * waves * k))

    def piano(self, p, rng):
        n = max(3, round(p.length / 44))
        keys = []
        for i in range(n):
            x, y, a = p.at(p.length * (i + 0.5) / n)
            short = i % 7 in (1, 3, 5)
            key = box(-p.length / n / 2 + 6, -58, p.length / n / 2 - 6, 58 if not short else 4)
            keys.append(affinity.translate(affinity.rotate(key, math.degrees(a), origin=(0, 0)), x, y))
        return unary_union(keys)

    def brushes(self, p, rng):
        fan = rng.choice([1, -1])
        return unary_union([p.ribbon(lambda k: 9, lambda k, o=o: o * (10 + 24 * (k if fan > 0 else 1 - k))) for o in (-2, -1, 0, 1, 2)])

    def draw(self, ch, lines, dots, rng):
        if not ch.isalnum():
            return unary_union([Path_(l).ribbon(lambda k: 30 + 30 * k) for l in lines] + [Point(d).buffer(52) for d in dots])
        # The same players, but another one takes the lead each time.
        lead = int(rng.random() * 4)
        band = [self.bass, self.sax, self.piano, self.brushes]
        # The rounds come as one long line: two players share it.
        parts = []
        for l in lines:
            p = Path_(l)
            if len(l) > 12 and p.length > 900:
                cut = p.length * rng.uniform(0.42, 0.58)
                n = 60
                spots = [p.line.interpolate(p.length * i / n).coords[0] for i in range(n + 1)]
                k = round(n * cut / p.length)
                parts += [spots[: k + 1], spots[k:]]
            elif len(l) in (3, 4, 5) and p.length > 700:
                parts += [[a, b] for a, b in zip(l, l[1:])]
            else:
                parts.append(l)
        out = [band[(lead + i) % 4](Path_(l), rng) for i, l in enumerate(parts)]
        out += [Point(d).buffer(rng.choice([40, 58]), quad_segs=12) for d in dots]
        return unary_union(out)

    def glyph(self, ch, take=0):
        shape, w = super().glyph(ch, take)
        # The leads differ from take to take, whatever the dice say.
        return shape, w


def swell(solid, near, reach):
    """1 well inside a shape, 0 outside, with a slope between."""
    prepare(solid)
    edge = solid.boundary

    def level(xy):
        away = distance(points(xy), edge)
        out = []
        for (x, y), d in zip(xy, away):
            v = min(1.0, max(0.0, ((d if contains_xy(solid, x, y) else -d) + near) / reach))
            out.append(v * v * (3 - 2 * v))
        return out
    return level


class Blues(Font):
    """Twelve strings run through the whole line, and bend and swell where a letter is."""
    name = 'Blues'
    weight = 128
    width = 0.96
    side = 44
    unicase = True
    kern = False
    strings = 12

    def lines(self, solid, advance):
        level = swell(solid, 10, 30) if solid is not None else None
        # The note is bent up in the middle of each letter, the thin strings at the top the furthest.
        bend = lambda x, y: (12 + 62 * (y / 700) ** 1.6) * math.sin(math.pi * min(1, max(0, x / advance))) ** 2
        pitch = 700 / self.strings
        out = []
        n = max(4, round(advance / 7))
        for i in range(self.strings):
            y = (i + 0.5) * pitch
            xs = [-1 + (advance + 2) * j / n for j in range(n + 1)]
            v = level([(x, y) for x in xs]) if level else [0] * (n + 1)
            mid = [y - 20 + (bend(xs[j], y) if solid is not None else 0) for j in range(n + 1)]
            half = [3.2 + 19.5 * v[j] for j in range(n + 1)]
            out.append(Polygon([(x, m + h) for x, m, h in zip(xs, mid, half)] + [(x, m - h) for x, m, h in reversed(list(zip(xs, mid, half)))]).buffer(0))
        return unary_union(out)

    def glyph(self, ch, take=0):
        w, _, _ = self.strokes(ch)
        advance = w + 2 * self.side
        return self.lines(affinity.translate(self.solid(ch, self.weight), self.side), advance), advance

    def gap(self):
        return self.lines(None, 300), 300


class Indie(Font):
    """Tape that runs from reel to reel."""
    name = 'Indie'
    weight = 110
    width = 0.94
    side = 22
    space = 260

    def reel(self, x, y, r, rng):
        hub = r * 0.52
        turn = rng.uniform(0, 60)
        teeth = [affinity.rotate(box(x - 3.4, y + hub * 0.45, x + 3.4, y + hub + 3), 60 * i + turn, origin=(x, y)) for i in range(6)]
        ring = Point(x, y).buffer(r, quad_segs=14).difference(Point(x, y).buffer(hub, quad_segs=12))
        parts = [ring, *teeth]
        # What is wound on the reel shows as grooves.
        if r > 48:
            parts[0] = ring.difference(Point(x, y).buffer(r * 0.8, quad_segs=14).difference(Point(x, y).buffer(r * 0.8 - 5, quad_segs=14)))
        return unary_union(parts), Point(x, y).buffer(r + 8, quad_segs=14)

    def draw(self, ch, lines, dots, rng):
        tape, reels, clear = [], [], []
        for l in lines:
            p = Path_(l)
            phase = rng.uniform(0, 6)
            slack = 5 if p.length > 200 else 0
            tape.append(p.ribbon(lambda k: 31, lambda k: slack * math.sin(phase + k * p.length / 60)))
            open_ = ends(l) if ch.isalnum() or p.length > 300 else []
            full = rng.random() < 0.5
            for i, ((x, y), _) in enumerate(open_):
                if any(math.dist((x, y), c) < 60 for c in clear):
                    continue
                r = 68 if (i == 0) == full else 47
                clear.append((x, y))
                reels.append(self.reel(x, y, r, rng))
            if not open_ and ch.isalnum():
                x, y, _ = p.at(p.length * rng.uniform(0.3, 0.45))
                clear.append((x, y))
                reels.append(self.reel(x, y, 58, rng))
        for x, y in dots:
            reels.append(self.reel(x, y, 52, rng))
        line = unary_union(tape) if tape else Polygon()
        if reels:
            line = line.difference(unary_union([c for _, c in reels]))
        return unary_union([line, *[r for r, _ in reels]])


class Rock(Font):
    """Strummed with plectrums."""
    name = 'Rock'
    weight = 150
    width = 1.0
    side = 14
    unicase = True
    accent_gap = 24

    @staticmethod
    def pick(size):
        a = [(-0.52, 0.40), (0.52, 0.40), (0.0, -0.62)]
        body = Polygon([(x * size, y * size) for x, y in a]).buffer(size * 0.2, quad_segs=8)
        return affinity.scale(body, 0.72, 0.72, origin=(0, 0))

    def draw(self, ch, lines, dots, rng):
        out = None
        def lay(x, y, angle, size):
            nonlocal out
            p = affinity.translate(affinity.rotate(self.pick(size), angle, origin=(0, 0)), x, y)
            out = p if out is None else unary_union([out.difference(p.buffer(11, quad_segs=6)), p])
        for l in lines:
            p = Path_(l)
            n = max(1, round(p.length / 80))
            for i in range(n + 1):
                x, y, a = p.at(p.length * i / n)
                # Down stroke, up stroke.
                lay(x, y, math.degrees(a) + 90 + (14 if i % 2 else -14) + rng.uniform(-5, 5), 136 if ch.isalnum() else 116)
        for x, y in dots:
            lay(x, y, rng.uniform(-20, 20), 130)
        return out

    def mark(self, name):
        whole = super().mark(name)
        x0, y0, x1, y1 = whole.bounds
        if name == 'dieresis':
            return unary_union([affinity.translate(self.pick(90), x, 40) for x in (-60, 60)])
        lean = {'grave': 55, 'acute': -55}.get(name, 0)
        return affinity.translate(affinity.rotate(self.pick(115), lean, origin=(0, 0)), (x0 + x1) / 2, (y0 + y1) / 2)


class Metal(Font):
    """Iron filings around a magnet in the shape of the letter."""
    name = 'Metal'
    weight = 130
    width = 0.96
    side = -6
    unicase = True

    @staticmethod
    def needle(x, y, a, length, w):
        c, s = math.cos(a), math.sin(a)
        return Polygon([(x + c * length / 2, y + s * length / 2), (x - s * w / 2, y + c * w / 2), (x - c * length / 2, y - s * length / 2), (x + s * w / 2, y - c * w / 2)])

    def draw(self, ch, lines, dots, rng):
        # Each stroke is a bar magnet: north at one end, south at the other. A ring has its poles facing.
        poles = []
        for l in lines:
            p = Path_(l)
            n = max(4, round(p.length / 45))
            closed = math.dist(l[0], l[-1]) < 1
            for i in range(n + 1):
                k = i / n
                charge = math.cos(2 * math.pi * k) if closed else (1 - 2 * k) ** 3
                x, y, _ = p.at(p.length * k)
                poles.append((x, y, charge))
        for x, y in dots:
            poles.append((x, y, 1))

        def field(x, y):
            fx = fy = 0
            for px, py, q in poles:
                d2 = (x - px) ** 2 + (y - py) ** 2 + 260
                fx += q * (x - px) / d2 ** 1.5
                fy += q * (y - py) / d2 ** 1.5
            return math.atan2(fy, fx)
        out = []
        for l in lines:
            p = Path_(l)
            for i in range(max(5, round(p.length / 5.2))):
                x, y, a = p.at(rng.uniform(0, p.length))
                far = i % 5 == 0
                o = rng.gauss(0, 42 if far else 17)
                x, y = x - math.sin(a) * o, y + math.cos(a) * o
                out.append(self.needle(x, y, field(x, y) + rng.gauss(0, 0.12), rng.uniform(50, 84) if far else rng.uniform(80, 130), rng.uniform(8, 11) if far else rng.uniform(13, 21)))
            # Tufts at the poles.
            for (x, y), (dx, dy) in ends(l) if ch.isalnum() else []:
                for i in range(15):
                    a = math.atan2(dy, dx) + (i - 7) * 0.24 + rng.gauss(0, 0.05)
                    reach = rng.uniform(84, 132)
                    out.append(self.needle(x + math.cos(a) * reach * 0.42, y + math.sin(a) * reach * 0.42, a, reach, 13))
        for x, y in dots:
            for i in range(20):
                a = i * math.pi / 10 + rng.gauss(0, 0.07)
                out.append(self.needle(x + math.cos(a) * 26, y + math.sin(a) * 26, a, rng.uniform(56, 86), 14))
        return unary_union(out)


class Disco(Font):
    """Every letter is on a mirror ball, turned a little further."""
    name = 'Disco'
    weight = 150
    side = 10
    space = 240
    unicase = True
    kern = False
    radius = 362
    accent_gap = 12

    def glyph(self, ch, take=0):
        if not ch.isalnum():
            solid = self.solid(ch, 104)
            x0, _, x1, _ = solid.bounds
            return affinity.translate(solid, 30 - x0), x1 - x0 + 60
        rng = random.Random(f'disco{ch}')
        R = self.radius
        solid = self.solid(ch, self.weight)
        x0, y0, x1, y1 = solid.bounds
        # The letter wraps round the front of the ball.
        wide = min(1.0, max(0.62, (x1 - x0) / 640)) * math.radians(56)
        high = math.radians(53)
        def wrap(x, y):
            lon, lat = ((x - x0) / (x1 - x0) * 2 - 1) * wide if x1 - x0 > 160 else ((x - x0) / (x1 - x0) * 2 - 1) * math.radians(17), ((y - y0) / (y1 - y0) * 2 - 1) * high
            return R * math.cos(lat) * math.sin(lon), R * math.sin(lat)
        def bent(ring):
            line = LineString(ring.coords)
            n = max(24, round(line.length / 14))
            return [wrap(*line.interpolate(i / n, normalized=True).coords[0]) for i in range(n)]
        letter = unary_union([Polygon(bent(g.exterior), [bent(i) for i in g.interiors]).buffer(0) for g in polygons(solid)])
        rows = 13
        turn = rng.uniform(0, 1)
        lit, dim = [], []
        for r in range(rows):
            b0, b1 = (math.pi * (r + e) / rows - math.pi / 2 for e in (0.07, 0.93))
            mid = (b0 + b1) / 2
            n = max(4, round(2 * math.pi * math.cos(mid) / (math.pi / rows)))
            for c in range(n):
                a0, a1 = (2 * math.pi * (c + turn + e) / n - math.pi for e in (0.07, 0.93))
                if a1 < -math.pi / 2 or a0 > math.pi / 2:
                    continue
                a0, a1 = max(a0, -math.pi / 2), min(a1, math.pi / 2)
                tile = Polygon([(R * math.cos(b) * math.sin(a), R * math.sin(b)) for a, b in ((a0, b0), ((a0 + a1) / 2, b0), (a1, b0), (a1, b1), ((a0 + a1) / 2, b1), (a0, b1))])
                if tile.area < 60:
                    continue
                on = tile.intersection(letter)
                if on.area > tile.area * 0.1:
                    lit.append(on)
                elif not tile.intersects(letter.buffer(10)):
                    dim.append(affinity.scale(tile, 0.3, 0.3))
        rim = Point(0, 0).buffer(R + 7, quad_segs=40).difference(Point(0, 0).buffer(R + 1, quad_segs=40))
        # A flash of light on one side.
        x, y = R * 0.74, R * 0.72
        flash = unary_union([Metal.needle(x, y, a, l, 15) for a, l in ((0, 170), (math.pi / 2, 170), (math.pi / 4, 80), (-math.pi / 4, 80))])
        whole = unary_union([unary_union([*lit, *dim, rim]).difference(flash.buffer(9)), flash])
        return affinity.translate(whole, R + 7 + self.side, 350), 2 * (R + 7 + self.side)


class Techno(Font):
    """One endless pulse, out of phase inside the letters."""
    name = 'Techno'
    weight = 164
    width = 1.02
    pitch = 34
    unicase = True
    kern = False
    accent_gap = 78

    def pulse(self, solid, advance):
        t = self.pitch
        n = round(advance / t)
        bars = [box(i * t + t * 0.25 - 4.5, -64, i * t + t * 0.25 + 4.5, 764) for i in range(n)]
        if solid is None:
            return unary_union(bars)
        inside = [box(i * t + t * 0.75 - 9.5, -64, i * t + t * 0.75 + 9.5, 764) for i in range(-1, n + 1)]
        return unary_union([unary_union(bars).difference(solid), unary_union(inside).intersection(solid)])

    def glyph(self, ch, take=0):
        w, _, _ = self.strokes(ch)
        advance = math.ceil((w + 52) / self.pitch) * self.pitch
        solid = self.solid(ch, self.weight)
        x0, _, x1, _ = solid.bounds
        return self.pulse(affinity.translate(solid, (advance - x0 - x1) / 2), advance), advance

    def gap(self):
        return self.pulse(None, self.pitch * 9), self.pitch * 9


FONTS = [Pop, Jazz, Blues, Indie, Rock, Metal, Disco, Techno]


# ---- the font files ---------------------------------------------------------------------------

def outline(shape, tolerance=0.8):
    pen = TTGlyphPen(None)
    if not shape.is_empty:
        shape = affinity.scale(shape, S, S, origin=(0, 0)).simplify(tolerance)
    for poly in polygons(shape):
        if poly.area < 60:
            continue
        poly = orient(poly, -1)
        for ring in [poly.exterior, *poly.interiors]:
            pts = [(round(x), round(y)) for x, y in ring.coords[:-1]]
            pts = [p for i, p in enumerate(pts) if p != pts[i - 1]]
            if len(pts) < 3:
                continue
            pen.moveTo(pts[0])
            for p in pts[1:]:
                pen.lineTo(p)
            pen.closePath()
    return pen.glyph()


def profile(shape, side, lines):
    """How far the ink is from each side of the glyph at a set of heights."""
    x0, _, x1, _ = shape.bounds
    out = []
    for y in lines:
        cut = shape.intersection(box(x0 - 10, y - 30, x1 + 10, y + 30))
        out.append(None if cut.is_empty else cut.bounds[0 if side == 'left' else 2])
    return out


def kerning(shapes, advances):
    """Moves pairs such as AV and To together until the space between them looks like that of HH."""
    lines = [30 + 40 * i for i in range(17)]
    letters = [c for c in shapes if c.isalpha()]
    left = {c: profile(shapes[c], 'left', lines) for c in letters}
    right = {c: profile(shapes[c], 'right', lines) for c in letters}
    def gap(a, b):
        gaps = [advances[a] - r + l for r, l in zip(right[a], left[b]) if r is not None and l is not None]
        if not gaps:
            return None
        near = min(gaps)
        # Hollows count, but only up to a point.
        return sum(min(g, near + 110) for g in gaps) / len(gaps), near
    want, touch = gap('H', 'H')
    out = {}
    for a in letters:
        for b in letters:
            g = gap(a, b)
            if g and want < g[0]:
                k = max(want - g[0], touch * 0.8 - g[1])
                if k < -14:
                    out[a, b] = round(max(k, -130) * S)
    return out


def build(font):
    f = font()
    name = lambda c, take=0: f'uni{ord(c):04X}' + (f'.t{take}' if take else '')
    chars = [c for c in f.letters if not (f.unicase and c in SMALL + '\u0131\u0237')]
    cmap = {32: 'space', 160: 'space'}
    glyphs, metrics, shapes, advances = {}, {}, {}, {}

    def add(n, shape, advance):
        glyphs[n] = outline(shape)
        metrics[n] = round(advance * S)
    empty, room = f.gap()
    add('.notdef', Polygon(), f.space)
    add('space', empty, room)
    for c in chars:
        cmap[ord(c)] = name(c)
        for take in range(f.takes):
            shape, advance = f.glyph(c, take)
            add(name(c, take), shape, advance)
            if not take:
                shapes[c], advances[c] = shape, advance
    if f.unicase:
        cmap.update({ord(c): name(c.upper()) for c in SMALL})
    # Letters with accents are made of two pieces.
    for m in f.accents:
        add(f'mark.{m}', f.mark(m), 0)
    marks = {m: f.mark(m).bounds for m in f.accents}
    for c, (stem, m) in sk.ACCENTED.items():
        if f.unicase:
            stem = stem.upper()
            if c != c.upper() and len(c.upper()) == 1 and c.upper() in sk.ACCENTED:
                cmap[ord(c)] = name(c.upper())
                continue
        stem = {'i': '\u0131'}.get(stem, stem)
        x0, _, x1, top = f.solid(stem, f.weight).bounds
        x0, x1 = (advances[stem] - (x1 - x0)) / 2, (advances[stem] + (x1 - x0)) / 2
        bx0, by0, bx1, by1 = marks[m]
        dx = (x0 + x1) / 2 - (bx0 + bx1) / 2
        dy = top + f.accent_gap - by0 if m != 'cedilla' else -20 - by1
        pen = TTGlyphPen({name(stem): None, f'mark.{m}': None})
        pen.addComponent(name(stem), (1, 0, 0, 1, 0, 0))
        pen.addComponent(f'mark.{m}', (1, 0, 0, 1, round(dx * S), round(dy * S)))
        glyphs[name(c)] = pen.glyph()
        metrics[name(c)] = metrics[name(stem)]
        cmap[ord(c)] = name(c)
    order = list(glyphs)
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (metrics[n], getattr(glyf[n], 'xMin', 0) if glyf[n].numberOfContours else 0) for n in order})
    up, down = 980, 270
    fb.setupHorizontalHeader(ascent=round(up * S), descent=round(-down * S))
    family = f'Music {f.name}'
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular', 'uniqueFontIdentifier': f'{family} 2.0', 'fullName': family, 'psName': family.replace(' ', ''), 'version': 'Version 2.000', 'description': font.__doc__})
    fb.setupOS2(sTypoAscender=round(up * S), sTypoDescender=round(-down * S), sTypoLineGap=0, usWinAscent=round(1020 * S), usWinDescent=round(330 * S), sxHeight=round(480 * S), sCapHeight=round(700 * S), fsType=0)
    fb.setupPost()
    fea = ''
    if f.kern:
        fea += 'feature kern {\n' + ''.join(f'  pos {name(a)} {name(b)} {k};\n' for (a, b), k in kerning(shapes, advances).items()) + '} kern;\n'
    if f.takes > 1:
        # Each letter looks at the one before it, past a space too, and takes the next version.
        for t in range(f.takes):
            fea += f'@T{t} = [{" ".join(name(c, t) for c in chars)}];\n'
        fea += 'feature calt {\n' + ''.join(f"  sub @T{t} @T0' by @T{t + 1};\n  sub @T{t} space @T0' by @T{t + 1};\n" for t in range(f.takes - 1)) + '} calt;\n'
    if fea:
        addOpenTypeFeaturesFromString(fb.font, fea)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'{f.name.lower()}.woff2'
    fb.font['head'].created = fb.font['head'].modified = 3849984000  # the same file every time
    fb.font.recalcTimestamp = False
    fb.font.flavor = 'woff2'
    fb.font.save(path)
    print(f'{f.name}: {len(order)} glyphs, {path.stat().st_size // 1024} KB')


if __name__ == '__main__':
    want = {a.lower() for a in sys.argv[1:]}
    for font in FONTS:
        if not want or font.__name__.lower() in want:
            build(font)
