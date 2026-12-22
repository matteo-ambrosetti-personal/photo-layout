#!/usr/bin/env python3
"""Draws the eight music fonts of the book maker and writes them to src/studio/music-fonts.

  pip install fonttools brotli shapely numpy
  python scripts/music-fonts/make_fonts.py [name ...]

Every font starts from the same centre lines (skeletons.py) and has its own pen, proportions and tricks.
"""
import math
import random
import sys
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely import affinity
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

import skeletons as sk

UPM = 2000
S = UPM / 1000
OUT = Path(__file__).resolve().parents[2] / 'src/studio/music-fonts'


# ---- pens -------------------------------------------------------------------------------------

def rounded(pts, w):
    return LineString(pts).buffer(w / 2, quad_segs=12)


def sharp(pts, w, limit=3.0, cap='flat'):
    return LineString(pts).buffer(w / 2, join_style='mitre', mitre_limit=limit, cap_style=cap)


def nib(pts, shape):
    """Drags a flat pen along a line. `shape(i)` gives its corners at each point."""
    if len(pts) < 2:
        pts = pts * 2
    out = []
    for i in range(len(pts) - 1):
        a = [(pts[i][0] + x, pts[i][1] + y) for x, y in shape(i)]
        b = [(pts[i + 1][0] + x, pts[i + 1][1] + y) for x, y in shape(i + 1)]
        out.append(MultiPoint(a + b).convex_hull)
    return unary_union(out)


def rect(w, h):
    return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]


def dense(pts, step):
    line = LineString(pts)
    n = max(2, round(line.length / step))
    return [line.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]


def ends(pts):
    """The open ends of a stroke, each with the direction it leaves in."""
    if math.dist(pts[0], pts[-1]) < 1:
        return []
    def way(a, b):
        d = math.dist(a, b)
        return ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
    return [(pts[0], way(pts[1], pts[0])), (pts[-1], way(pts[-2], pts[-1]))]


# ---- the fonts --------------------------------------------------------------------------------

class Font:
    steps, power = 14, 1.0
    weight = 80.0
    width = 1.0  # of the letters, before the pen
    side = 45.0  # space on each side
    space = 260
    small = None  # small letters are small capitals of this size
    accent_gap = 60
    snug = True  # spaced by the ink, not by the centre lines

    def __init__(self):
        self.rng = random.Random(self.name)
        sk.ARC.update(steps=self.steps, power=self.power)
        self.letters = sk.letters()
        self.accents = sk.accents()
        if self.weight > 110:
            # A thick pen hides a short tail.
            self.letters['Q'] = (520, [self.letters['Q'][1][0], sk.line(300, 170, 540, -140)])

    # Fits the pen between the baseline and the top of the capitals.
    def at(self, p, k=1.0):
        w = self.weight
        return (p[0] * self.width * k + w / 2, w / 2 + p[1] * (700 * k - w) / 700)

    def stroke(self, pts, ch):
        raise NotImplementedError

    def dot(self, x, y, ch):
        return Point(x, y).buffer(self.weight * 0.62, quad_segs=12)

    def finish(self, shape, ch):
        return shape

    def draw(self, ch, strokes, k=1.0):
        parts = []
        for s in strokes:
            if s[0] == sk.DOT:
                parts.append(self.dot(*self.at(s[1:], k), ch))
            else:
                parts.append(self.stroke([self.at(p, k) for p in s], ch))
        return unary_union(parts)

    def base(self, ch):
        """A letter without its finish, with its width."""
        if self.small and ch in 'abcdefghijklmnopqrstuvwxyz\u0131\u0237\u00e6\u00f8':
            big = {'\u0131': 'I', '\u0237': 'J'}.get(ch, ch.upper())
            w, strokes = self.letters[big]
            return self.draw(ch, strokes, self.small), w * self.width * self.small + self.weight
        w, strokes = self.letters[ch]
        return self.draw(ch, strokes), w * self.width + self.weight

    def glyph(self, ch):
        mark = None
        if ch in sk.ACCENTED:
            stem, mark = sk.ACCENTED[ch]
            stem = {'i': '\u0131'}.get(stem, stem)
        else:
            stem = ch
        shape, w = self.base(stem)
        if mark:
            thin = self.weight
            self.weight = min(thin, 120)
            m = self.draw(ch, self.accents[mark])
            x0, y0, x1, y1 = m.bounds
            self.weight = thin
            sx0, _, sx1, top = shape.bounds
            m = affinity.translate(m, (sx0 + sx1) / 2 - (x0 + x1) / 2, (top + self.accent_gap - y0) if mark != 'cedilla' else -y1 + 25)
            shape = unary_union([shape, m])
        return self.finish(shape, ch), w

    def chars(self):
        return list(self.letters) + list(sk.ACCENTED)


class Pop(Font):
    """Balloon letters that bounce, each with a shine."""
    name = 'Pop'
    weight = 176
    width = 0.92
    side = 6
    space = 240
    accent_gap = 12

    def stroke(self, pts, ch):
        return rounded(pts, self.weight)

    def dot(self, x, y, ch):
        return Point(x, y).buffer(self.weight * 0.58, quad_segs=12)

    def finish(self, shape, ch):
        # A hole that has almost closed becomes a small round eye.
        shape = shape.buffer(14, quad_segs=10).buffer(-14, quad_segs=10)
        if ch in 'e\u00e8\u00e9\u00ea\u00eb\u00e6':
            x0, _, x1, _ = shape.bounds
            shape = shape.difference(affinity.scale(Point(x0 + (x1 - x0) * (0.75 if ch == '\u00e6' else 0.5), 372).buffer(40, quad_segs=12), 1.5, 0.72))
            shape = shape.difference(LineString([(x0 + (x1 - x0) * (0.8 if ch == '\u00e6' else 0.62), 232), (x1 + 40, 205)]).buffer(17, quad_segs=10))
        inner = shape.buffer(-34, quad_segs=10)
        lit = inner.difference(affinity.translate(inner, 20, -24))
        x0, y0, x1, y1 = shape.bounds
        lit = lit.intersection(box(x0, y0 + (y1 - y0) * 0.5, x0 + (x1 - x0) * 0.62, y1))
        shine = [g.buffer(-4).buffer(9) for g in getattr(lit, 'geoms', [lit]) if g.area > 900]
        if shine:
            shape = shape.difference(max(shine, key=lambda g: g.area))
        if ch.isalnum():
            n = ord(ch) * 7 % 5 - 2
            shape = affinity.translate(affinity.rotate(shape, n * 2.0, origin=((x0 + x1) / 2, 300)), 0, n * 9)
        return shape


class Jazz(Font):
    """A theatre sign of the thirties: one heavy side, the rest a hairline."""
    name = 'Jazz'
    weight = 26
    heavy = 168
    width = 1.02
    side = 34
    small = 0.76
    space = 230

    def stroke(self, pts, ch):
        pts = dense(pts, 9) if len(pts) > 8 else pts
        lo = min(p[0] for p in pts)
        segs = []
        curved = len(pts) > 8
        glyph_w = self.current_w
        n = len(pts)
        top = 700 * (self.small if ch.islower() else 1)

        def f(i):
            a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
            d = math.dist(a, b) or 1
            up = abs(b[1] - a[1]) / d
            back = (b[0] - a[0]) * (b[1] - a[1]) < 0
            left = pts[i][0] < glyph_w * 0.42
            if ch in 'Ss':
                # Only the spine, swelling in the middle.
                return (2 * up * math.sqrt(max(0, 1 - up * up))) ** 1.3 * max(0, 1 - (abs(pts[i][1] / top - 0.5) / 0.32) ** 4) if back else 0
            if ch in '235?Jj':
                return up ** 2.2 if pts[i][0] > glyph_w * 0.55 else 0
            return up ** 2.2 if left else 0
        if curved:
            w = [f(i) for i in range(n)]
            return nib(pts, lambda i: rect(self.weight + (self.heavy - self.weight) * w[i], self.weight))
        out = []
        for a, b in zip(pts, pts[1:]):
            d = math.dist(a, b)
            upright = abs(b[1] - a[1]) / d > 0.6
            back = (b[0] - a[0]) * (b[1] - a[1]) < 0
            vertical = abs(b[0] - a[0]) < 2
            fat = upright and ((vertical and ((a[0] < glyph_w * 0.3 and ch not in 'NnMm') or ch in 'TtYyIi1!4Jj\u0131\u0237')) or (not vertical and (back or ch in 'Zz7')))
            wd = self.heavy if fat else self.weight
            tall = self.weight if not upright or fat else self.weight
            out.append(nib([a, b], lambda i: rect(wd, tall)))
        return unary_union(out)

    def base(self, ch):
        big = ch.upper() if ch.isalpha() and ch not in '\u0131\u0237\u00df' else {'\u0131': 'I', '\u0237': 'J'}.get(ch, ch)
        k = self.small if ch != big else 1
        self.current_w = self.letters[big][0] * self.width * k + self.weight
        shape, w = super().base(ch)
        x0, _, x1, _ = shape.bounds
        return affinity.translate(shape, -x0), x1 - x0

    def dot(self, x, y, ch):
        # A lozenge.
        r = 62
        return Polygon([(x - r, y + r * 0.7), (x, y + 2 * r * 0.85), (x + r, y + r * 0.7), (x, y - r * 0.45)])


class Blues(Font):
    """Worn wood type with square feet, from a concert bill printed once too often."""
    name = 'Blues'
    steps = 10
    power = 0.72
    weight = 104
    width = 0.7
    side = 17
    small = 0.8
    space = 230

    def stroke(self, pts, ch):
        return nib(pts, lambda i: rect(self.weight * 1.22, self.weight * 0.84))

    def dot(self, x, y, ch):
        r = self.weight * 0.72
        return box(x - r, y - r * 0.72, x + r, y + r * 1.2)

    def draw(self, ch, strokes, k=1.0):
        shape = super().draw(ch, strokes, k)
        feet = []
        if ch.isalnum() and ch not in '\u00df':
            top = 700 * k
            for s in strokes:
                if s[0] == sk.DOT:
                    continue
                for (x, y), (dx, dy) in ends([self.at(p, k) for p in s]):
                    if abs(dy) > 0.55 and (y < 70 or y > top - 70 or (ch in 'pq' and y < 0)):
                        base = 0 if dy < 0 else top - 62
                        feet.append(box(x - self.weight * 1.12, base, x + self.weight * 1.12, base + 62))
                    elif abs(dx) > 0.8 and (y < 70 or y > top - 70) and ch.upper() in 'EFLTZ27':
                        h = 150 * k
                        feet.append(box(x - 30, 0 if y < 70 else top - h, x + 34, h if y < 70 else top))
        return unary_union([shape, *feet])

    def finish(self, shape, ch):
        rng = random.Random(f'blues{ch}')
        x0, y0, x1, y1 = shape.bounds
        shape = shape.buffer(-5).buffer(7, quad_segs=3)
        worn = []
        for _ in range(int((x1 - x0) * (y1 - y0) / 5200)):
            x, y, r = rng.uniform(x0, x1), rng.uniform(y0, y1), rng.choice([3, 4, 5, 6, 8, 11])
            n = rng.randint(5, 7)
            worn.append(Polygon([(x + r * rng.uniform(0.5, 1.5) * math.cos(6.283 * i / n), y + r * rng.uniform(0.4, 1.2) * math.sin(6.283 * i / n)) for i in range(n)]).buffer(0))
        # The grain of the wood.
        for _ in range(3):
            y, x = rng.uniform(y0 + 40, y1 - 40), rng.uniform(x0, x1 - 60)
            worn.append(LineString([(x, y), (x + 50, y + 3), (x + rng.uniform(80, 200), y - 2)]).buffer(2.6, quad_segs=2))
        return shape.difference(unary_union(worn))


class Indie(Font):
    """Tall, thin and unsure, gone over twice with a fine pen."""
    name = 'Indie'
    weight = 24
    width = 0.7
    side = 42
    space = 210
    accent_gap = 45

    def stroke(self, pts, ch):
        out = []
        for turn in range(2):
            rng = random.Random(f'indie{ch}{turn}{pts[0]}{pts[-1]}')
            p = dense(pts, 24)
            a, b, c, d = (rng.uniform(0, 6.28) for _ in range(4))
            ox, oy = rng.uniform(-9, 9), rng.uniform(-8, 8)
            amp = rng.uniform(5, 9)
            wob = [(x + ox + amp * math.sin(i / 7 + a) + 2.5 * math.sin(i / 2.3 + b), y + oy + amp * 0.8 * math.sin(i / 6 + c) + 2.5 * math.sin(i / 2.7 + d)) for i, (x, y) in enumerate(p)]
            # The pen overshoots a little where it lifts.
            for (x, y), (dx, dy) in ends(wob)[:2]:
                over = rng.uniform(0, 26)
                (wob.insert(0, (x + dx * over, y + dy * over)) if (x, y) == wob[0] else wob.append((x + dx * over, y + dy * over)))
            w = self.weight * (1 if turn == 0 else 0.62)
            circle = lambda r: [(r * math.cos(6.283 * j / 10), r * math.sin(6.283 * j / 10)) for j in range(10)]
            out.append(nib(wob, lambda i: circle(w / 2 * (1 + 0.22 * math.sin(i / 5 + a)))))
        return unary_union(out)

    def dot(self, x, y, ch):
        return self.stroke([(x - 11, y - 6), (x + 8, y + 12), (x + 12, y - 8), (x - 8, y + 2)], ch).buffer(4)


class Rock(Font):
    """Blocks at full tilt, with a crack through them."""
    name = 'Rock'
    steps = 2
    power = 0.62
    weight = 158
    width = 0.84
    side = 16
    snug = False
    small = 0.8
    space = 230
    accent_gap = 24

    def stroke(self, pts, ch):
        return sharp(pts, self.weight, 1.6)

    def draw(self, ch, strokes, k=1.0):
        shape = super().draw(ch, strokes, k)
        if ch.isalnum():
            # Flat top and foot, whatever the corners do.
            x0, y0, x1, y1 = shape.bounds
            feet = [box(self.at(e, k)[0] - self.weight / 2, 0, self.at(e, k)[0] + self.weight / 2, 80) for s in strokes if s[0] != sk.DOT for e, d in ends(s) if e[1] == 0 and abs(d[1]) > 0.95]
            heads = [box(self.at(e, k)[0] - self.weight / 2, 700 * k - 80, self.at(e, k)[0] + self.weight / 2, 700 * k) for s in strokes if s[0] != sk.DOT for e, d in ends(s) if e[1] == 700 and abs(d[1]) > 0.95]
            shape = unary_union([shape, *feet, *heads]).intersection(box(x0 - 50, -170 if ch in 'Qq' else 0, x1 + 50, 700 * k))
        return shape

    def dot(self, x, y, ch):
        r = self.weight * 0.5
        return box(x - r, y - r, x + r, y + r)

    def finish(self, shape, ch):
        if ch.isalnum():
            x0, y0, x1, y1 = shape.bounds
            h = min(y1, 700 if not ch.islower() else 560)
            mid = h * (0.5 + 0.05 * math.sin(ord(ch) * 2.1))
            n = max(2, round((x1 - x0) / 130))
            zig = [(x0 - 80, mid - 34)]
            for i in range(n + 1):
                zig.append((x0 + (x1 - x0) * i / n, mid + (46 if i % 2 else -30)))
            zig.append((x1 + 80, mid + 34))
            below = Polygon([*zig, (x1 + 80, -400), (x0 - 80, -400)])
            low = shape.intersection(below)
            shape = unary_union([shape.difference(below.buffer(15, join_style='mitre')), affinity.translate(low, -22, 0)])
        return affinity.skew(shape, xs=13, origin=(0, 0))


class Metal(Font):
    """Black letters filed to points."""
    name = 'Metal'
    steps = 1
    weight = 100
    width = 0.72
    side = 14
    small = 0.8
    space = 210
    accent_gap = 30

    def stroke(self, pts, ch):
        # A broad pen held at an angle, thin one way and wide the other.
        a = math.radians(38)
        w, t = 142, 24
        c, s = math.cos(a), math.sin(a)
        corners = [(x * c - y * s, x * s + y * c) for x, y in rect(w, t)]
        shape = nib(pts, lambda i: corners)
        spikes = []
        for (x, y), (dx, dy) in ends(pts):
            if not ch.isalnum() and ch not in '!?&':
                continue
            reach = 150 if abs(dy) > 0.6 else 135
            # The stroke runs out into a point, a little to one side.
            spikes.append(MultiPoint([*((x + u, y + v) for u, v in corners), (x + dx * reach + dy * 30, y + dy * reach - dx * 20)]).convex_hull)
        # Thorns on the long uprights.
        for p, q in zip(pts, pts[1:]):
            if ch.isalpha() and abs(p[0] - q[0]) < 3 and abs(p[1] - q[1]) > 380:
                x, y = p[0], (p[1] + q[1]) / 2 + 20
                side = -1 if x < self.current_w * 0.5 else 1
                spikes.append(Polygon([(x + side * 30, y + 60), (x + side * 112, y + 26), (x + side * 30, y - 34)]))
        return unary_union([shape, *spikes])

    def base(self, ch):
        big = ch.upper() if ch.isalpha() and ch not in '\u0131\u0237\u00df' else {'\u0131': 'I', '\u0237': 'J'}.get(ch, ch)
        self.current_w = self.letters[big][0] * self.width * (self.small if ch != big else 1) + self.weight
        return super().base(ch)

    def dot(self, x, y, ch):
        r = 72
        y += 10
        return Polygon([(x - r * 0.8, y), (x, y + r * 1.35), (x + r * 0.8, y), (x, y - r * 1.35)])


class Disco(Font):
    """Three neon tubes side by side."""
    name = 'Disco'
    weight = 150
    width = 1.0
    side = 16
    space = 260
    accent_gap = 20

    def stroke(self, pts, ch):
        return LineString(pts)

    def draw(self, ch, strokes, k=1.0):
        out = None
        for s in strokes:
            if s[0] == sk.DOT:
                part = [Point(self.at(s[1:], k)).buffer(r, quad_segs=14) for r in (66, 44, 22)]
                tubes, whole = part[0].difference(part[1]).union(part[2]), part[0]
            else:
                line = LineString([self.at(p, k) for p in s])
                cut = lambda r: line.buffer(r, quad_segs=14, cap_style='round')
                w = self.weight / 2
                tubes = unary_union([cut(w).difference(cut(w - 21)), cut(w * 0.16)])
                whole = cut(w + 13)
            # A later stroke passes over the ones before it.
            out = tubes if out is None else unary_union([out.difference(whole), tubes])
        return out


class Techno(Font):
    """The lights of an equaliser."""
    name = 'Techno'
    steps = 12
    power = 0.12
    weight = 122
    width = 0.9
    side = 26
    small = 0.76
    space = 260
    accent_gap = 40

    def stroke(self, pts, ch):
        return sharp(pts, self.weight, 2.0, 'square' if ch.upper() in 'EFLTHZ27-' else 'flat')

    def draw(self, ch, strokes, k=1.0):
        shape = super().draw(ch, strokes, k)
        if ch.isalnum():
            x0, _, x1, _ = shape.bounds
            ends_ = [self.at(e, k) for s in strokes if s[0] != sk.DOT for e, d in ends(s) if e[1] in (0, 700) and abs(d[1]) > 0.95]
            shape = unary_union([shape, *[box(x - self.weight / 2, 0 if y < 350 * k else y - 5, x + self.weight / 2, y + 5 if y < 350 * k else 700 * k) for x, y in ends_]]).intersection(box(x0, -150 if ch in 'Qq' else 0, x1, 700 * k))
        return shape

    def dot(self, x, y, ch):
        r = self.weight / 2
        return box(x - r, y - r, x + r, y + r)

    def finish(self, shape, ch):
        x0, y0, x1, y1 = shape.bounds
        pitch = 700 / 14
        bars = [box(x0 - 5, i * pitch + 6, x1 + 5, (i + 1) * pitch - 6) for i in range(math.floor(y0 / pitch), math.ceil(y1 / pitch) + 1)]
        lit = shape.intersection(unary_union(bars))
        return unary_union([g for g in getattr(lit, 'geoms', [lit]) if g.area > 500])


FONTS = [Pop, Jazz, Blues, Indie, Rock, Metal, Disco, Techno]


# ---- the font files ---------------------------------------------------------------------------

def outline(shape, tolerance):
    pen = TTGlyphPen(None)
    shape = affinity.scale(shape, S, S, origin=(0, 0)).simplify(tolerance)
    for poly in getattr(shape, 'geoms', [shape]):
        if poly.geom_type != 'Polygon' or poly.area < 60:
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
    letters = [c for c in shapes if c.isalpha() and c not in sk.ACCENTED]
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
            if g:
                k = max(want - g[0], touch * 0.8 - g[1]) if want < g[0] else 0
                if k < -14:
                    out[a, b] = round(max(k, -130) * S)
    return out


def build(font):
    f = font()
    chars = f.chars()
    names = {c: f'uni{ord(c):04X}' for c in chars}
    shapes, glyphs, metrics = {}, {}, {}
    for c in chars:
        shape, w = f.glyph(c)
        if f.snug:
            x0, _, x1, _ = shape.bounds
            shape, w = affinity.translate(shape, -x0), x1 - x0
        shapes[c] = affinity.translate(shape, f.side, 0)
        advance = w + 2 * f.side
        glyphs[names[c]] = outline(shapes[c], 0.7)
        metrics[names[c]] = round(advance * S)
    advances = {c: metrics[names[c]] / S for c in chars}
    pairs = kerning(shapes, advances)
    order = ['.notdef', 'space', 'uni00A0', *names.values()]
    empty = TTGlyphPen(None).glyph()
    for n in order[:3]:
        glyphs[n] = empty
        metrics[n] = round(f.space * S)
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap({32: 'space', 160: 'uni00A0', **{ord(c): n for c, n in names.items()}})
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (metrics[n], getattr(glyf[n], 'xMin', 0) if glyf[n].numberOfContours else 0) for n in order})
    fb.setupHorizontalHeader(ascent=round(930 * S), descent=round(-270 * S))
    family = f'Music {f.name}'
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular', 'uniqueFontIdentifier': f'{family} 1.0', 'fullName': family, 'psName': family.replace(' ', ''), 'version': 'Version 1.000', 'description': font.__doc__})
    fb.setupOS2(sTypoAscender=round(930 * S), sTypoDescender=round(-270 * S), sTypoLineGap=0, usWinAscent=round(980 * S), usWinDescent=round(330 * S), sxHeight=round(480 * S), sCapHeight=round(700 * S), fsType=0)
    fb.setupPost()
    fea = 'feature kern {\n' + ''.join(f'  pos {names[a]} {names[b]} {k};\n' for (a, b), k in pairs.items()) + '} kern;\n'
    if pairs:
        addOpenTypeFeaturesFromString(fb.font, fea)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'{f.name.lower()}.woff2'
    fb.font['head'].created = fb.font['head'].modified = 3849984000  # the same file every time
    fb.font.recalcTimestamp = False
    fb.font.flavor = 'woff2'
    fb.font.save(path)
    print(f'{f.name}: {len(chars)} letters and signs, {len(pairs)} pairs, {path.stat().st_size // 1024} KB')


if __name__ == '__main__':
    want = {a.lower() for a in sys.argv[1:]}
    for font in FONTS:
        if not want or font.__name__.lower() in want:
            build(font)
