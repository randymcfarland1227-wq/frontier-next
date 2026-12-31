#!/usr/bin/env python3
"""Daylight for the newer looks (Randy 2026-12-31: "the daytime displays for all the new themes retain mostly dark
theming… they need to be lighter and day time bound").

Reads the hand-written files of The Magician, The Sword in the Stone, Art Deco 1927 and Mission liftoff and writes
app/sticker/theme-daylight-generated.css: the same rules, day only, with every dark surface turned to light glass, pale
words to dark ink, pale accents to deep ones and black shadows to soft ones. Bright fills (buttons, the chosen tab) keep
their colours. The Magician and the Sword are converted whole; Deco and liftoff already had light panels, so only their
sidebar, header, phone bar and dark title plates are. Hand touches go in theme-daylight.css, which loads after this.

Run after editing any of those files:  python3 scripts/build-daylight.py
"""
import colorsys, re
from pathlib import Path

D = Path(__file__).resolve().parent.parent / "app/sticker"
FRAME = re.compile(r"sk-side\b|sk-navi|sk-brand|sk-hero|sk-sidefoot|sk-tabbar|sk-dl\b|sk-slimtoggle|ml-seat|sk-shead|sk-todaybar|sk-ro\b")
# surface hue / saturation, main ink, second ink, line colour, hues that count as "the look's own dark"
PACKS = {
    "magician": dict(files=["theme-magician.css"], only=None, hue=(50, 1.0), ink="#2b1550", ink2="#54407a", own=(235, 285)),
    "camelot": dict(files=["theme-camelot.css"], only=None, hue=(212, 0.85), ink="#0c2350", ink2="#38517f", own=(205, 260)),
    "deco": dict(files=["theme-deco.css"], only=FRAME, hue=(40, 0.62), ink="#1d2132", ink2="#544e5e", own=(205, 250)),
    "liftoff": dict(files=["theme-liftoff.css", "theme-liftoff-system.css"], only=FRAME, hue=(212, 0.8), ink="#0b1733", ink2="#34456b", own=(205, 250)),
}
SCENE = re.compile(r"\.tp-|\.cm-|\.cmw|\.mg-(window|stand|card|table)|\.ml-(window|chapter|tv|fly)|\.tpm-|\.ol-")
COL = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([\d.,\s/%]+\)")


def parse(c):
    if c[0] == "#":
        x = c[1:]
        if len(x) < 5: x = "".join(ch * 2 for ch in x)
        return [int(x[i:i + 2], 16) / 255 for i in (0, 2, 4)] + [int(x[6:8], 16) / 255 if len(x) == 8 else 1]
    p = [float(v.rstrip("%")) / (100 if v.endswith("%") else 1) for v in re.split(r"[\s,/]+", c[c.index("(") + 1:-1].strip())]
    return [v / 255 for v in p[:3]] + [p[3] if len(p) > 3 else 1]


def out(r, g, b, a):
    h = "#" + "".join(f"{round(max(0, min(1, v)) * 255):02x}" for v in (r, g, b))
    return h if a >= 0.995 else h + f"{round(max(0, min(1, a)) * 255):02x}"


def hls(c):
    h, l, s = colorsys.rgb_to_hls(*c[:3])
    return h * 360, l, s


def make(h, l, s, a):
    return out(*colorsys.hls_to_rgb((h % 360) / 360, l, s), a)


def is_dark(c, P):
    h, l, s = hls(c)
    return l < 0.2 or (l < 0.43 and P["own"][0] <= h <= P["own"][1] and s > 0.15)


def role(prop, name):
    if not prop.startswith("--"):
        if prop in ("color", "fill", "stroke", "-webkit-text-fill-color", "caret-color"): return "text"
        if prop == "text-shadow": return "glow"
        if prop == "box-shadow": return "shadow"
        if prop.startswith("border") or prop.startswith("outline"): return "line"
        return "bg" if prop.startswith("background") else None
    n = prop[2:]
    if re.search(r"gild|gilt|metal|primary|-dl-(dawn|day|dusk)|swatch|-sw-|fan$|dc-(tr|bl|br|step|flourish)", n): return None
    if re.search(r"greet-glow|head-glow", n): return "glow"
    if re.search(r"shadow|glow|lift$|drop", n): return "shadow"
    if re.search(r"ink|-tx$|type$|-on$(?<!nav-on)|dl-(ahead|line)", n): return "text"
    if re.search(r"line|edge|hair|rim|border|rule", n): return "line"
    if re.search(r"glass|paper|page|grid|side|-bg$|base|hero|wash|group-[ab]$|plate|sheet|field|neutral|part$|disc|track|deep|paint|sheen|hover|soft|nav-on", n): return "bg"
    return "accent"


def turn(c, kind, P, soft):
    rgba = parse(c); h, l, s = hls(rgba); a = rgba[3]
    if a == 0: return c
    if kind == "text":
        if l > 0.72 and (s < 0.62 or l > 0.93 or P["own"][0] - 30 <= h <= P["own"][1]):
            r = parse(P["ink2"] if l < 0.9 else P["ink"]); return out(*r[:3], max(a, .8) if a > .5 else a)
        if l > 0.34: return make(h, 0.27 if 30 <= h <= 200 else 0.36, min(1, max(s, .55)), a)
        return c
    if kind == "accent":
        if l > 0.44: return make(h, 0.36 if 30 <= h <= 200 else 0.48, max(s, .6), a)
        return c
    if kind == "bg":
        if l > 0.88 and a < 0.4: return out(1, 1, 1, min(.86, .34 + 2.2 * a))
        if is_dark(rgba, P):
            hh, ss = P["hue"]
            return make(hh, 0.988 - 0.06 * min(1, l / .4), ss, a if a < .16 else min(.97, .5 + .47 * a))
        return c
    if kind == "line":
        if l > 0.88 and s < .7 or l > .96: r = parse(P["ink"]); return out(*r[:3], min(.5, .05 + .8 * a))
        if l > 0.5: return make(h, 0.42 if 30 <= h <= 200 else .5, s, a)
        return c
    if kind == "shadow":
        if l < 0.25: r = parse(P["ink"]); return out(*r[:3], a * .34)
        if l > 0.88 and a < .5: return out(1, 1, 1, min(.95, .5 + a))
        return out(*rgba[:3], a * .6)
    if kind == "glow":
        return out(1, 1, 1, min(.8, a)) if l < 0.3 else out(*rgba[:3], a * .35)
    return c


def split(css):
    css = re.sub(r"/\*[\s\S]*?\*/", "", css); i = 0; res = []
    while True:
        o = css.find("{", i)
        if o < 0: return res
        sel = css[i:o].strip().split(";")[-1].strip(); d, j = 1, o + 1
        while j < len(css) and d: d += (css[j] == "{") - (css[j] == "}"); j += 1
        res.append((sel, css[o + 1:j - 1])); i = j


def decls(body):
    d = st = 0; q = ""
    for i, ch in enumerate(body + ";"):
        if q: q = "" if ch == q else q; continue
        if ch in "\"'": q = ch
        elif ch == "(": d += 1
        elif ch == ")": d -= 1
        elif ch == ";" and d == 0:
            p = body[st:i].strip(); st = i + 1
            if ":" in p: yield [x.strip() for x in p.split(":", 1)]


def commas(sel):
    d = st = 0
    for i, ch in enumerate(sel + ","):
        if ch in "([": d += 1
        elif ch in ")]": d -= 1
        elif ch == "," and d == 0: yield sel[st:i].strip(); st = i + 1


def bright(ds, P):
    """A rule that paints its own strong fill (a green button, the chosen tab) keeps its words and colours."""
    for k, v in ds:
        if not k.startswith("background"): continue
        v = re.sub(r"color-mix\((?:[^()]|\([^()]*\))*\)", "", v)
        n = [parse(c) for c in COL.findall(v)]
        n = [c for c in n if c[3] > .7 and hls(c)[2] > .3 and .24 <= hls(c)[1] <= .85 and not is_dark(c, P)]
        if n and "90deg" not in v: return True
    return False


def rule(sel, body, pack, P):
    if sel.startswith("@"):
        if not sel.startswith(("@media", "@supports")): return ""
        inner = "".join(rule(s, b, pack, P) for s, b in split(body))
        return f"{sel} {{\n{inner}}}\n" if inner else ""
    keep = []
    for s in commas(sel):
        if SCENE.search(re.sub(r':(?:has|not)\([^()]*\)', "", s)) or 'data-mode="night"' in s: continue
        if 'data-color-mode="dark"' in s and ":not([data-color-mode" not in s:
            if P["only"]: continue
            s = s.replace('[data-color-mode="dark"]', "")
        if P["only"] and not P["only"].search(s): continue
        tag = f'html[data-pack="{pack}"]'; day = tag + '[data-theme="light"]'
        s = s.replace('[data-theme="light"]', "")
        s = s.replace(tag, day) if tag in s else f"{day} {s}"
        keep.append(s)
    if not keep: return ""
    ds = list(decls(body))
    if bright(ds, P): return ""
    res = []
    for k, v in ds:
        if k == "color-scheme": res.append(f"{k}: {v.replace('dark', 'light')}"); continue
        kind = role(k, k)
        if not kind or "url(" in v: continue
        n = COL.sub(lambda m: turn(m[0], kind, P, False), v)
        if n != v: res.append(f"{k}: {n}")
        # a later rule already moved by an earlier one still has to win, so repeat plain token values too
        elif "var(--" in v and kind in ("bg", "text") and not k.startswith("--"): res.append(f"{k}: {v}")
    return f"{', '.join(keep)} {{ {'; '.join(res)}; }}\n" if res else ""


text = "/* Generated by scripts/build-daylight.py: do not edit by hand. Day versions of the newer looks' own rules.\n   Hand touches live in theme-daylight.css, which loads after this. */\n"
for pack, P in PACKS.items():
    for f in P["files"]:
        text += f"\n/* {f} */\n" + "".join(rule(s, b, pack, P) for s, b in split((D / f).read_text()))
(D / "theme-daylight-generated.css").write_text(text)
print(len(text.splitlines()), "lines")
