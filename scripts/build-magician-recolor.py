#!/usr/bin/env python3
"""Build app/sticker/theme-magician-recolor.css (Randy 2026-12-30: "the whole site needs to be themed").

Same method as build-deco-recolor.py: reads every style file of the app (not the theme packs), finds each declaration
that names a fixed colour and writes it again under html[data-pack="magician"], moved onto the Magician's palette
(the 1909 card): darks become violet-black, pale fills lily, each accent the nearest card colour (crimson, scarlet,
gold, leaf, quicksilver, lapis, violet); pinks become crimson, never pink. Greys, black, white and transparency stay.
theme-magician.css loads after this file and has the last word.

Run after changing any app stylesheet:  python3 scripts/build-magician-recolor.py
"""
import colorsys, glob, os, re, sys

ROOT = os.environ.get("ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("OUT") or os.path.join(ROOT, "app/sticker/theme-magician-recolor.css")
SKIP = {"themes.css"}
FILES = sorted(glob.glob(os.path.join(ROOT, "app/*.css")) + glob.glob(os.path.join(ROOT, "app/sticker/*.css"))
               + glob.glob(os.path.join(ROOT, "app/components/*.css")))
FILES = [f for f in FILES if os.path.basename(f) not in SKIP and not os.path.basename(f).startswith("theme-") and not os.path.basename(f).startswith("camelot-")]

PROPS = re.compile(r"^(--[\w-]+|color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-start|-end)?)?(-color)?|"
                   r"box-shadow|text-shadow|outline(-color)?|fill|stroke|caret-color|accent-color|text-decoration(-color)?|"
                   r"column-rule(-color)?|filter|-webkit-text-fill-color|-webkit-text-stroke(-color)?|scrollbar-color)$")
COLOR = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^()]*\)")

# Deco palette hues (degrees) and how saturated each runs. Randy 2026-12-30 ("you took the gold and ran with it"):
# wine, copper, Gatsby gold, the green light, parlor teal, cover cobalt and a blush rose, from his Gatsby palettes.
# The Magician palette (1909 card + Dulac 1908), one meaning per colour: fire red (Wands, action), Mercury gold
# (the Magician's own light: done, current, primary), leaf emerald (Pentacles, money), quicksilver (Swords, needs
# you), lapis (Cups, habits), Mercury violet (direction), rose red (the card's roses: a deeper red, never pink).
JEWELS = [(350, .74), (8, .78), (44, .86), (150, .66), (192, .72), (224, .76), (300, .0), (262, .68)]

def jewel_for(h):
    if h < 10 or h >= 300: return JEWELS[0]   # reds and pinks: crimson rose (never pink)
    if h < 28: return JEWELS[1]               # oranges: scarlet (no orange at night)
    if h < 70: return JEWELS[2]
    if h < 170: return JEWELS[3]
    if h < 205: return JEWELS[4]
    if h < 245: return JEWELS[5]
    return JEWELS[7]

def parse(c):
    c = c.strip()
    if c.startswith("#"):
        x = c[1:]
        if len(x) in (3, 4): x = "".join(ch * 2 for ch in x)
        r, g, b = (int(x[i:i + 2], 16) for i in (0, 2, 4))
        a = int(x[6:8], 16) / 255 if len(x) == 8 else 1.0
        return r, g, b, a
    inner = c[c.index("(") + 1:-1]
    if "var(" in inner or "calc(" in inner: return None
    parts = re.split(r"[\s,/]+", inner.strip())
    try:
        def ch(v): return float(v[:-1]) * 2.55 if v.endswith("%") else float(v)
        r, g, b = (ch(p) for p in parts[:3])
        a = 1.0
        if len(parts) > 3:
            a = float(parts[3][:-1]) / 100 if parts[3].endswith("%") else float(parts[3])
        return r, g, b, a
    except (ValueError, IndexError):
        return None

def fmt(r, g, b, a):
    r, g, b = (max(0, min(255, round(v))) for v in (r, g, b))
    if a >= 0.999: return f"#{r:02x}{g:02x}{b:02x}"
    return f"rgba({r}, {g}, {b}, {round(a, 3)})"

def remap(c):
    p = parse(c)
    if not p: return c
    r, g, b, a = p
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    hd = h * 360
    if s < 0.06 or (l > 0.985) or (l < 0.015):
        return c  # black, white and true greys stay
    if l < 0.24:
        # dark glass and ink: navy, indigo, plum and grey darks become Deco midnight navy; deep reds and greens keep a tint
        if 190 <= hd <= 300 or s < 0.3:
            nh, ns = 252 / 360, min(max(s * 0.5, 0.10), 0.30); l = l * 0.55
        else:
            jh, js = jewel_for(hd)
            nh, ns = jh / 360, min(s, js); l = l * 0.75
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if l > 0.86:
        # pale fills and light ink: bluish whites become champagne pearl, pale tints keep a hint of their colour
        if 190 <= hd <= 300 or s < 0.35:
            nh, ns = 46 / 360, min(0.55, max(0.30, s * 0.5))
        else:
            jh, js = jewel_for(hd)
            nh, ns = jh / 360, min(s, js)
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if s < 0.16:
        # muted mid tones: warm taupe
        rr, gg, bb = colorsys.hls_to_rgb(252 / 360, l, s)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    jh, js = jewel_for(hd)
    ns = max(js * 0.85, min(s, js + 0.12))
    nl = min(max(l, 0.32), 0.68)
    rr, gg, bb = colorsys.hls_to_rgb(jh / 360, nl, ns)
    return fmt(rr * 255, gg * 255, bb * 255, a)

def strip_comments(s):
    return re.sub(r"/\*.*?\*/", "", s, flags=re.S)

def blocks(s, i=0):
    """Yield (prelude, body, is_rule) at one nesting level, starting at i; nested at-rules are returned with their raw body."""
    out = []
    n = len(s)
    while i < n:
        j = s.find("{", i)
        k = s.find("}", i)
        if j < 0 or (0 <= k < j):
            break
        prelude = s[i:j].strip()
        depth, q = 1, j + 1
        while q < n and depth:
            if s[q] == "{": depth += 1
            elif s[q] == "}": depth -= 1
            q += 1
        body = s[j + 1:q - 1]
        out.append((prelude, body))
        i = q
    return out

DECO = 'html[data-pack="magician"]'

def prefix(sel):
    parts, depth, cur = [], 0, ""
    for ch in sel:
        if ch in "([": depth += 1
        elif ch in ")]": depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur); cur = ""
        else:
            cur += ch
    parts.append(cur)
    res = []
    for p in parts:
        p = " ".join(p.split())
        if not p: continue
        if "data-pack" in p: return None
        if p.startswith(":root"): res.append(DECO + p[5:])
        elif re.match(r"^html\b", p): res.append(DECO + p[4:])
        elif p.startswith("["):
            # an attribute that may sit on <html> itself (data-theme) or on an element inside it: cover both
            res.append(DECO + p); res.append(f"{DECO} {p}")
        else: res.append(f"{DECO} {p}")
    return ", ".join(res)

def decls(body):
    out = []
    for d in re.split(r";(?![^(]*\))", body):
        if ":" not in d: continue
        prop, val = d.split(":", 1)
        prop = prop.strip(); val = val.strip()
        if not PROPS.match(prop) or not COLOR.search(val): continue
        if prop.startswith("--") and not COLOR.fullmatch(val.replace("!important", "").strip()) and "gradient" not in val and "rgb" not in val and "#" not in val:
            continue
        new = COLOR.sub(lambda m: remap(m.group(0)), val)
        if new != val:
            out.append(f"{prop}: {new}")
    return out

def walk(css, indent=""):
    lines = []
    for prelude, body in blocks(css):
        if prelude.startswith("@"):
            if re.match(r"@(media|supports|container|layer)\b", prelude):
                inner = walk(body, indent + "  ")
                if inner:
                    lines.append(f"{indent}{prelude} {{")
                    lines.extend(inner)
                    lines.append(f"{indent}}}")
            continue  # keyframes, font-face, property: left alone
        sel = prefix(prelude)
        if not sel: continue
        ds = decls(body)
        if ds:
            lines.append(f"{indent}{sel} {{ {'; '.join(ds)}; }}")
    return lines

def main():
    out = ["/* Generated by scripts/build-magician-recolor.py: do not edit by hand. Every fixed colour in the app's own style",
           "   files, moved onto The Magician palette while that look is on. theme-magician.css loads after it. */"]
    total = 0
    for f in FILES:
        css = strip_comments(open(f, encoding="utf-8").read())
        lines = walk(css)
        if lines:
            out.append(f"\n/* {os.path.relpath(f, ROOT)} */")
            out.extend(lines)
            total += len(lines)
    open(OUT, "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"wrote {os.path.relpath(OUT, ROOT)}: {total} rules, {os.path.getsize(OUT)} bytes")

if __name__ == "__main__":
    main()
