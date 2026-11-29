"""Writes a compact ICC v2 sRGB profile (matrix + 1024-entry TRC).

The profile is embedded in exported JPEGs and PDFs so print labs read the
colours as sRGB. Run: python3 scripts/make-srgb-icc.py /tmp/sRGB.icc, then base64 it into src/export/srgbIcc.ts
"""
import struct
import sys


def s15(v):
    return struct.pack('>i', int(round(v * 65536)))


def xyz(x, y, z):
    return b'XYZ ' + b'\0' * 4 + s15(x) + s15(y) + s15(z)


def desc(text):
    a = text.encode('ascii') + b'\0'
    return b'desc' + b'\0' * 4 + struct.pack('>I', len(a)) + a + struct.pack('>II', 0, 0) + struct.pack('>HB', 0, 0) + b'\0' * 67


def text(t):
    return b'text' + b'\0' * 4 + t.encode('ascii') + b'\0'


def curv():
    n = 1024
    vals = []
    for i in range(n):
        v = i / (n - 1)
        lin = v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
        vals.append(int(round(lin * 65535)))
    return b'curv' + b'\0' * 4 + struct.pack('>I', n) + struct.pack('>%dH' % n, *vals)


def pad4(b):
    return b + b'\0' * ((4 - len(b) % 4) % 4)


tags = [
    (b'desc', desc('sRGB IEC61966-2.1')),
    (b'cprt', text('No copyright, use freely')),
    (b'wtpt', xyz(0.95045, 1.0, 1.08905)),
    (b'rXYZ', xyz(0.43607, 0.22249, 0.01392)),
    (b'gXYZ', xyz(0.38515, 0.71687, 0.09708)),
    (b'bXYZ', xyz(0.14307, 0.06061, 0.71410)),
    (b'rTRC', curv()),
]
shared = {b'gTRC': b'rTRC', b'bTRC': b'rTRC'}

count = len(tags) + len(shared)
offset = 128 + 4 + 12 * count
table = b''
data = b''
positions = {}
for sig, body in tags:
    positions[sig] = (offset + len(data), len(body))
    table += sig + struct.pack('>II', offset + len(data), len(body))
    data += pad4(body)
for sig, src in shared.items():
    off, size = positions[src]
    table += sig + struct.pack('>II', off, size)

body = struct.pack('>I', count) + table + data
size = 128 + len(body)
header = (
    struct.pack('>I', size) + b'\0' * 4 + struct.pack('>I', 0x02100000) + b'mntr' + b'RGB ' + b'XYZ '
    + struct.pack('>6H', 2026, 1, 1, 0, 0, 0) + b'acsp' + b'\0' * 4 + struct.pack('>I', 0)
    + b'\0' * 4 + b'\0' * 4 + b'\0' * 8 + struct.pack('>I', 0)
    + s15(0.9642) + s15(1.0) + s15(0.8249) + b'\0' * 4 + b'\0' * 44
)
assert len(header) == 128
open(sys.argv[1], 'wb').write(header + body)
print('wrote', sys.argv[1], size, 'bytes')
