#!/usr/bin/env python3
"""Build app/sticker/theme-camelot-recolor.css for The Sword in the Stone look (Randy 2026-12-30).

Same method as scripts/build-deco-recolor.py: reads every app style file (not the theme packs), and writes each
declaration that names a fixed colour again under html[data-pack="camelot"], moved onto the dawn palette: navy and
grey darks become night navy, pale fills become clear sky white, accents move to the nearest dawn colour (crimson,
sunrise gold, green, teal, sky blue). Corners are left as the app draws them, so the
whole site keeps its own corners. theme-camelot.css loads after it and sets the glass.

Run after changing any app stylesheet:  python3 scripts/build-camelot-recolor.py
"""
import colorsys, glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "app/sticker/theme-camelot-recolor.css")
SKIP = {"themes.css", "theme-deco.css", "theme-deco-recolor.css", "theme-camelot.css", "theme-camelot-recolor.css", "camelot-story.css"}
FILES = sorted(glob.glob(os.path.join(ROOT, "app/*.css")) + glob.glob(os.path.join(ROOT, "app/sticker/*.css"))
               + glob.glob(os.path.join(ROOT, "app/components/*.css")))
FILES = [f for f in FILES if os.path.basename(f) not in SKIP and not os.path.basename(f).startswith("theme-") and not os.path.basename(f).startswith("camelot-")]  # never read another look's files

PROPS = re.compile(r"^(--[\w-]+|color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-start|-end)?)?(-color)?|"
                   r"box-shadow|text-shadow|outline(-color)?|fill|stroke|caret-color|accent-color|text-decoration(-color)?|"
                   r"column-rule(-color)?|filter|-webkit-text-fill-color|-webkit-text-stroke(-color)?|scrollbar-color)$")
COLOR = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^()]*\)")

# Deco palette hues (degrees) and how saturated each runs. Randy 2026-12-30 ("you took the gold and ran with it"):
# wine, copper, Gatsby gold, the green light, parlor teal, cover cobalt and a blush rose, from his Gatsby palettes.
# Sword in the stone: tapestry crimson, Morris-glass gold, Round Table/tapestry leaf green, eagle-shield teal,
# banner blue (the window's sky). One meaning each: crimson needs you, green done, gold highlight, teal habits, blue where you are.
JEWELS = [(356, .62), (38, .80), (42, .82), (145, .52), (177, .58), (212, .72), (356, .50)]  # dawn: crimson, sunrise gold, green, teal, sky blue

def jewel_for(h):
    """The app's own violet and periwinkle accent becomes parlor teal; pinks and magentas become blush rose."""
    if h < 10 or h >= 340: return JEWELS[0]
    if h < 28: return JEWELS[1]
    if h < 70: return JEWELS[2]
    if h < 170: return JEWELS[3]
    if h < 205: return JEWELS[4]
    if h < 245: return JEWELS[5]
    if h < 296: return JEWELS[5]
    return JEWELS[6]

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
            nh, ns = 222 / 360, min(max(s * 0.5, 0.12), 0.32)
        else:
            jh, js = jewel_for(hd)
            nh, ns = jh / 360, min(s, js)
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if l > 0.86:
        # pale fills and light ink: bluish whites become champagne pearl, pale tints keep a hint of their colour
        if 190 <= hd <= 300 or s < 0.35:
            nh, ns = 212 / 360, min(0.45, max(0.25, s * 0.5))
        else:
            jh, js = jewel_for(hd)
            nh, ns = jh / 360, min(s, js)
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if s < 0.16:
        # muted mid tones: warm taupe
        rr, gg, bb = colorsys.hls_to_rgb(212 / 360, l, s)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    jh, js = jewel_for(hd)
    ns = max(js * 0.85, min(s, js + 0.12))
    nl = min(max(l, 0.3), 0.74)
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

DECO = 'html[data-pack="camelot"]'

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
        # corners stay as the app draws them (the 2px "forged" corners read as dated, Randy 2026-12-30)
        # the sticker look's heavy ink outlines and hard offset shadows read as dated under glass (Randy 2026-12-30:
        # "looks like a website made in 2001"): outlines become one fine line, hard shadows a soft drop shadow
        if "var(--sk-edge" in val:
            imp = " !important" if "!important" in val else ""
            if re.fullmatch(r"border(-(top|right|bottom|left))?", prop) and re.search(r"\d(\.\d+)?px\s+solid", val):
                out.append(f"{prop}: 1px solid var(--sk-edge){imp}")
                continue
            if prop == "box-shadow" and re.search(r"-?\d+px\s+-?\d+px\s+0\s+var\(--sk-edge", val):
                out.append(f"box-shadow: 0 6px 18px #00000040{imp}")
                continue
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
    out = ["/* Generated by scripts/build-camelot-recolor.py: do not edit by hand. Every fixed colour and every soft rounded corner in the app's own style",
           "   files, moved onto the Sword in the stone palette while that look is on. theme-camelot.css loads after it. */"]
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
