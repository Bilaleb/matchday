"""Render Matchday's football emblem into PNG app icons (no dependencies)."""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"

BG_TOP = (52, 211, 153)
BG_BOTTOM = (4, 120, 87)
DISC_A = (13, 36, 48)
DISC_B = (6, 16, 25)
BALL = (248, 250, 252)
INK = (11, 18, 32)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def sd_round_rect(px, py, hw, hh, r):
    qx = abs(px) - hw + r
    qy = abs(py) - hh + r
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    length = vx * vx + vy * vy
    t = 0.0 if length == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / length))
    return math.hypot(px - (ax + vx * t), py - (ay + vy * t))


PENTAGON = [
    (math.cos(math.radians(-90 + 72 * k)) * 0.088, math.sin(math.radians(-90 + 72 * k)) * 0.088)
    for k in range(5)
]


def in_pentagon(x, y):
    inside = False
    j = len(PENTAGON) - 1
    for i in range(len(PENTAGON)):
        xi, yi = PENTAGON[i]
        xj, yj = PENTAGON[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def metrics():
    seams = []
    for k in range(5):
        angle = math.radians(-90 + 72 * k)
        seams.append(
            (
                PENTAGON[k][0],
                PENTAGON[k][1],
                math.cos(angle) * 0.238,
                math.sin(angle) * 0.238,
            )
        )
    return seams


SEAMS = metrics()


def color_at(nx, ny, maskable):
    px, py = nx - 0.5, ny - 0.5
    radius = 0.0 if maskable else 0.22
    if sd_round_rect(px, py, 0.5, 0.5, radius) > 0:
        return (0, 0, 0, 0)

    col = lerp(BG_TOP, BG_BOTTOM, ny)
    glow = max(0.0, 1 - math.hypot(nx - 0.5, ny - 0.34) / 0.62) * 0.18
    col = tuple(round(c + (255 - c) * glow) for c in col)

    scale = 0.8 if maskable else 1.0
    ex, ey = px / scale, py / scale
    r = math.hypot(ex, ey)

    if r <= 0.328:
        col = lerp(DISC_A, DISC_B, min(1.0, max(0.0, (ex + ey + 0.46) / 0.92)))
    if r <= 0.246:
        col = BALL
    if in_pentagon(ex, ey):
        col = INK
    if 0.085 <= r <= 0.247:
        for ax, ay, bx, by in SEAMS:
            if seg_dist(ex, ey, ax, ay, bx, by) <= 0.0095:
                col = INK
                break
    return (col[0], col[1], col[2], 255)


def render(size, ss, maskable=False):
    big = size * ss
    rows = []
    for y in range(big):
        row = bytearray()
        ny = (y + 0.5) / big
        for x in range(big):
            nx = (x + 0.5) / big
            row.extend(color_at(nx, ny, maskable))
        rows.append(row)
    # box-downsample
    out = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            r = g = b = a = 0
            for sy in range(ss):
                source = rows[y * ss + sy]
                for sx in range(ss):
                    idx = (x * ss + sx) * 4
                    r += source[idx]
                    g += source[idx + 1]
                    b += source[idx + 2]
                    a += source[idx + 3]
            count = ss * ss
            row.extend((r // count, g // count, b // count, a // count))
        out.append(bytes(row))
    return out


def write_png(path, size, rows):
    raw = b"".join(b"\x00" + row for row in rows)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)
    print(f"wrote {path.name} ({size}x{size}, {len(png) // 1024} KB)")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size, ss in ((512, 2), (192, 3)):
        write_png(OUT / f"icon-{size}.png", size, render(size, ss))
    write_png(OUT / "icon-maskable-512.png", 512, render(512, 2, maskable=True))
    write_png(OUT / "icon-180.png", 180, render(180, 3))


if __name__ == "__main__":
    main()
