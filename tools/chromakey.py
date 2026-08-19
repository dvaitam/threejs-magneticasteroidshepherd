#!/usr/bin/env python3
"""Flood-fill chroma-key of magenta #FF00FF from image edges, then trim."""
import sys
from collections import deque
from pathlib import Path
from PIL import Image


def is_magenta(r, g, b, a=255):
    if a < 8:
        return True
    return r > 175 and b > 175 and g < 130 and abs(r - b) < 70 and (min(r, b) - g) > 55


def flood_key(src, dst=None, pad=10):
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    px = im.load()
    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if visited[i]:
            continue
        visited[i] = 1
        r, g, b, a = px[x, y]
        if not is_magenta(r, g, b, a):
            continue
        px[x, y] = (0, 0, 0, 0)
        if x + 1 < w:
            q.append((x + 1, y))
        if x > 0:
            q.append((x - 1, y))
        if y + 1 < h:
            q.append((x, y + 1))
        if y > 0:
            q.append((x, y - 1))
    # Soften remaining near-magenta fringe
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if r > 210 and b > 210 and g < 70:
                px[x, y] = (0, 0, 0, 0)
            elif r > 190 and b > 190 and g < 100 and abs(r - b) < 40:
                dist = min(r, b) - g
                fade = max(0, min(255, int(255 * (1 - dist / 140))))
                px[x, y] = (r, g, b, min(a, fade) if dist > 45 else 0)
    bbox = im.getbbox()
    if bbox:
        l, t, r, b = bbox
        l = max(0, l - pad)
        t = max(0, t - pad)
        r = min(w, r + pad)
        b = min(h, b + pad)
        im = im.crop((l, t, r, b))
    if dst is None:
        dst = src
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    im.save(dst)
    print(f"keyed {src} -> {dst} {im.size}")


if __name__ == "__main__":
    flood_key(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
