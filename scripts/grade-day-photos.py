#!/usr/bin/env python3
"""Turns two real photos into real daytime (Randy 2026-12-31). Same photos, only regraded:
  deco-day.webp (dusk) -> deco-noon.webp      the violet dusk sky becomes clear blue, the buildings are sunlit
  camelot-day.webp     -> camelot-morning.webp the black headland lifts to green, the sky opens to blue and gold
Usage: python3 scripts/grade-day-photos.py <folder with the two originals> (they are in git before this change)."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

src, dst = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "public/themes"
load = lambda n: np.asarray(Image.open(src / n).convert("RGB")).astype(np.float32) / 255
def save(a, n): Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(dst / n, quality=84, method=6)
def blur(m, r): return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
def ramp(h, stops):
    y = np.linspace(0, 1, h); xs = [s[0] for s in stops]
    return np.stack([np.interp(y, xs, [s[1][k] / 255 for s in stops]) for k in range(3)], 1)[:, None, :]
def sat(a, k): g = a.mean(2, keepdims=True); return g + (a - g) * k

# Art Deco: the sky is everything above the first pixel in each column that differs from the smooth dusk
a = load("deco-day.webp"); h, w, _ = a.shape
g = np.asarray(Image.open(src / "deco-day.webp").convert("RGB").filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255
far = np.zeros((h, w), bool)
far[14:] = np.abs(g[14:] - g[:-14]).sum(2) > .10
far[:int(h * .15)] = False
far[int(h * .72):] = True
sky = (np.cumsum(far, 0) == 0).astype(np.float32)
sky = blur(sky, 1.1)[..., None]
blue = ramp(h, [(0, (58, 150, 232)), (.22, (120, 194, 246)), (.42, (206, 234, 252)), (.55, (255, 240, 208)), (1, (255, 240, 208))])
lum = a.mean(2, keepdims=True)
city = np.power(np.clip(a, 0, 1), .56) * np.array([1.05, 1.02, .98]) + .05
haze = np.clip((np.linspace(0, 1, h)[:, None, None] - .3) * 1.2, 0, 1)
city = sat(city, 1.12) * (1 - .12 * (1 - haze)) + np.array([.80, .90, 1.0]) * .12 * (1 - haze)
save(city * (1 - sky) + np.broadcast_to(blue, a.shape) * sky, "deco-noon.webp")

# The Sword in the Stone: lift the land to grass green, open the sky
c = load("camelot-day.webp"); h, w, _ = c.shape
lum = c.mean(2)
low = (np.arange(h)[:, None] > h * .44)
mask = Image.fromarray((((lum < .17) & low) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9))
mask = mask.filter(ImageFilter.MinFilter(15)).filter(ImageFilter.MinFilter(15)).filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.MaxFilter(15))
land = blur(np.asarray(mask).astype(np.float32) / 255, 2)[..., None]
seaish = blur(np.broadcast_to((np.arange(h)[:, None] > h * .74), (h, w)).astype(np.float32), 6)[..., None] * (1 - land)
base = np.power(np.clip(c, 0, 1), .62)
skyc = ramp(h, [(0, (70, 160, 240)), (.35, (150, 208, 250)), (.6, (255, 226, 160)), (.75, (255, 214, 140)), (1, (90, 170, 220))])
L = base.mean(2, keepdims=True)
skyp = np.where(L > .5, 1 - 2 * (1 - L) * (1 - skyc), 2 * L * skyc) * .62 + sat(base, 1.25) * .38 + .03
# turf: the photo's own faint detail, plus fine uneven growth, lit from the sun's side and along the crest
rng = np.random.default_rng(7)
def grain(sx, sy, blurr=0):
    n = Image.fromarray((rng.random((h // sy + 1, w // sx + 1)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(n).astype(np.float32) / 255 - .5
turf = grain(90, 16) * .5 + grain(26, 6) * .4 + grain(7, 2) * .42 + grain(2, 1) * .3
det = np.clip((lum - blur(lum, 14)) / .05, -1, 1)
top = np.argmax(land[..., 0] > .5, 0); depth = np.clip((np.arange(h)[:, None] - top[None, :]) / (h * .3), 0, 1)
sun = np.exp(-((np.arange(w)[None, :] / w - .43) / .34) ** 2)
lit = np.clip(.40 + .26 * turf + .16 * det + .34 * sun * (1 - depth) ** 2 + .16 * (1 - depth) ** 7 - .16 * depth, 0, 1)[..., None]
grass = np.array([.10, .20, .08]) * (1 - lit) + np.array([.66, .74, .34]) * lit
seac = np.array([.20, .55, .74]) * .55 + sat(base, 1.1) * .62
res = skyp * (1 - seaish) + seac * seaish
save(res * (1 - land) + grass * land, "camelot-morning.webp")
