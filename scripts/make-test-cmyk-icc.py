"""Writes a simple synthetic CMYK printer profile (ICC v2, Lab PCS, lut16 tables).

Only for automated tests: it models naive CMY + black ink, not a real press.
Real exports should use the profile supplied by the printer.
Run: python3 scripts/make-test-cmyk-icc.py tests/fixtures/test-cmyk.icc
"""
import struct
import sys

D50 = (0.9642, 1.0, 0.8249)
# sRGB (D50-adapted) to XYZ and back
M = [[0.4360747, 0.3850649, 0.1430804], [0.2225045, 0.7168786, 0.0606169], [0.0139322, 0.0971045, 0.7141733]]


def inv3(m):
    a, b, c = m[0]
    d, e, f = m[1]
    g, h, i = m[2]
    det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    return [[(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
            [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
            [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]]


MI = inv3(M)


def lin(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def gam(v):
    v = max(0.0, min(1.0, v))
    return 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055


def f(t):
    return t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116


def finv(t):
    return t ** 3 if t ** 3 > 216 / 24389 else (116 * t - 16) / (24389 / 27)


def rgb_to_lab(r, g, b):
    rl, gl, bl = lin(r), lin(g), lin(b)
    X = M[0][0] * rl + M[0][1] * gl + M[0][2] * bl
    Y = M[1][0] * rl + M[1][1] * gl + M[1][2] * bl
    Z = M[2][0] * rl + M[2][1] * gl + M[2][2] * bl
    fx, fy, fz = f(X / D50[0]), f(Y / D50[1]), f(Z / D50[2])
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def lab_to_rgb(L, a, b):
    fy = (L + 16) / 116
    X, Y, Z = finv(fy + a / 500) * D50[0], finv(fy) * D50[1], finv(fy - b / 200) * D50[2]
    rl = MI[0][0] * X + MI[0][1] * Y + MI[0][2] * Z
    gl = MI[1][0] * X + MI[1][1] * Y + MI[1][2] * Z
    bl = MI[2][0] * X + MI[2][1] * Y + MI[2][2] * Z
    return gam(rl), gam(gl), gam(bl)


def enc_lab(L, a, b):
    L = max(0.0, min(100.0, L))
    a = max(-128.0, min(127.996, a))
    b = max(-128.0, min(127.996, b))
    return int(round(L * 652.8)), int(round((a + 128) * 256)), int(round((b + 128) * 256))


def dec_lab(Lv, av, bv):
    return Lv / 652.8, av / 256 - 128, bv / 256 - 128


def lut16(i, o, g, fn):
    head = b'mft2' + b'\0' * 4 + struct.pack('>BBBB', i, o, g, 0)
    head += b''.join(struct.pack('>i', v) for v in [65536, 0, 0, 0, 65536, 0, 0, 0, 65536])
    n = m = 2
    head += struct.pack('>HH', n, m)
    tables_in = struct.pack('>%dH' % (i * n), *([0, 65535] * i))
    clut = []
    total = g ** i
    for idx in range(total):
        coords = []
        k = idx
        for _ in range(i):
            coords.append(k % g)
            k //= g
        coords = coords[::-1]
        clut.extend(fn([c / (g - 1) for c in coords]))
    tables_out = struct.pack('>%dH' % (o * m), *([0, 65535] * o))
    return head + tables_in + struct.pack('>%dH' % len(clut), *clut) + tables_out


def a2b(cmyk):
    c, m, y, k = cmyk
    r, g, b = (1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)
    return enc_lab(*rgb_to_lab(r, g, b))


def b2a(labn):
    L, a, b = dec_lab(labn[0] * 65535, labn[1] * 65535, labn[2] * 65535)
    r, g, bb = lab_to_rgb(L, a, b)
    c, m, y = 1 - r, 1 - g, 1 - bb
    k = min(c, m, y)
    if k >= 0.999:
        return [0, 0, 0, 65535]
    return [int(round(v * 65535)) for v in ((c - k) / (1 - k), (m - k) / (1 - k), (y - k) / (1 - k), k)]


def s15(v):
    return struct.pack('>i', int(round(v * 65536)))


def desc(text):
    a = text.encode('ascii') + b'\0'
    return b'desc' + b'\0' * 4 + struct.pack('>I', len(a)) + a + struct.pack('>II', 0, 0) + struct.pack('>HB', 0, 0) + b'\0' * 67


def pad4(b):
    return b + b'\0' * ((4 - len(b) % 4) % 4)


tags = [
    (b'desc', desc('Album Studio test CMYK (synthetic)')),
    (b'cprt', b'text' + b'\0' * 4 + b'No copyright, test data\0'),
    (b'wtpt', b'XYZ ' + b'\0' * 4 + s15(D50[0]) + s15(D50[1]) + s15(D50[2])),
    (b'A2B0', lut16(4, 3, 9, a2b)),
    (b'B2A0', lut16(3, 4, 17, b2a)),
]
count = len(tags)
offset = 128 + 4 + 12 * count
table = b''
data = b''
for sig, body in tags:
    table += sig + struct.pack('>II', offset + len(data), len(body))
    data += pad4(body)
body = struct.pack('>I', count) + table + data
size = 128 + len(body)
header = (struct.pack('>I', size) + b'\0' * 4 + struct.pack('>I', 0x02100000) + b'prtr' + b'CMYK' + b'Lab '
          + struct.pack('>6H', 2026, 1, 1, 0, 0, 0) + b'acsp' + b'\0' * 4 + struct.pack('>I', 0) + b'\0' * 16
          + struct.pack('>I', 0) + s15(D50[0]) + s15(D50[1]) + s15(D50[2]) + b'\0' * 4 + b'\0' * 44)
assert len(header) == 128
open(sys.argv[1], 'wb').write(header + body)
print('wrote', sys.argv[1], size, 'bytes')
