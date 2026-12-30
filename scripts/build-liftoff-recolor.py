#!/usr/bin/env python3
"""Build app/sticker/theme-liftoff-recolor.css (Mission liftoff look, Randy 2026-12-30: "the whole site needs to be themed").

Same method as scripts/build-deco-recolor.py: every fixed colour (hex, rgb(), rgba()) in the app's own style files is
written again under html[data-pack="liftoff"], moved onto the Mission liftoff palette, where each colour has one meaning:
abort red (needs you), gold foil (done and progress; amber and orange go here, so there is no orange at night), console
teal (press me; greens and the old violet accent), LOX frost (habits; cyans and pinks) and wall-screen blue (where you
are). Navy and indigo darks become hull navy, bluish whites become flight-plan cream, muted mid tones console steel.
Black, white and transparency stay. theme-liftoff-shapes.css and theme-liftoff.css load after it.

Design audit (Randy, Dec 30): true greys become hull steel (no plain grey boxes); a dark gold turns to hull navy as a fill and
bronze as ink, never khaki; a pale colour used as a FILL becomes sunlit capsule white-blue while the same colour used as TEXT stays cream (day
was turning beige); a gradient painted inside text keeps its clip (site page numbers were solid blocks); and the wide
sticker display face becomes Jost, so titles, clocks and totals speak the Apollo lettering too; and sticker outlines and hard
offset shadows become fine lines and soft depth.

Run after changing any app stylesheet:  python3 scripts/build-liftoff-recolor.py
"""
import colorsys, glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "app/sticker/theme-liftoff-recolor.css")
SKIP = {"themes.css", "theme-deco.css", "theme-deco-recolor.css", "theme-liftoff.css", "theme-liftoff-recolor.css", "theme-liftoff-shapes.css"}
FILES = sorted(glob.glob(os.path.join(ROOT, "app/*.css")) + glob.glob(os.path.join(ROOT, "app/sticker/*.css"))
               + glob.glob(os.path.join(ROOT, "app/components/*.css")))
FILES = [f for f in FILES if os.path.basename(f) not in SKIP and not os.path.basename(f).startswith("theme-") and not os.path.basename(f).startswith("camelot-")]  # never read another look's files

PROPS = re.compile(r"^(--[\w-]+|color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-start|-end)?)?(-color)?|"
                   r"box-shadow|text-shadow|outline(-color)?|fill|stroke|caret-color|accent-color|text-decoration(-color)?|"
                   r"column-rule(-color)?|filter|-webkit-text-fill-color|-webkit-text-stroke(-color)?|scrollbar-color)$")
COLOR = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^()]*\)")

# The 1960s space programme palette (Randy 2026-12-30: "so many 60s space theme references", not the same colours as the
# other looks). Each band of the app's own hues lands on one colour of the period, so Money, Role Hub and every list keep
# as many different colours as Classic has, instead of five. One colour, one meaning: red is late and nothing else.
# ML_OPT picks a palette while Randy chooses (a = Flight Plan, b = Mission Control, c = Space Age); a is the default.
OPTS = {
    # Flight Plan: NASA blue, Kapton gold, GO green, LOX violet, lunar teal, sky, Mercury silver, abort red
    "a": {"red": (4, .78), "amber": (42, .86), "lime": (96, .58), "green": (148, .62), "teal": (174, .64), "cyan": (196, .82),
          "blue": (222, .86), "violet": (252, .78), "purple": (272, .62), "pink": (196, .82), "ink": (220, .28)},
    # Mission Control: console lamps (amber, white, green), CRT phosphor green, plot cyan, status blue, abort red
    "b": {"red": (2, .80), "amber": (46, .95), "lime": (88, .72), "green": (138, .72), "teal": (160, .66), "cyan": (188, .86),
          "blue": (212, .90), "violet": (236, .70), "purple": (236, .70), "pink": (188, .86), "ink": (150, .16)},
    # Space Age: 1965 airline and World's Fair colour (ultramarine, turquoise, lemon, lime, cerulean, violet), red for late
    "c": {"red": (356, .80), "amber": (50, .96), "lime": (84, .70), "green": (160, .70), "teal": (178, .82), "cyan": (200, .86),
          "blue": (232, .86), "violet": (262, .80), "purple": (282, .62), "pink": (200, .86), "ink": (230, .32)},
}
OPT = OPTS[os.environ.get("ML_OPT", "a")]
INK_H, INK_S = OPT["ink"]

def jewel_for(h):
    """Bands of the app's own hues, each onto one period colour. Orange joins amber (no orange at night)."""
    if h < 12 or h >= 345: return OPT["red"]
    if h < 70: return OPT["amber"]
    if h < 110: return OPT["lime"]
    if h < 160: return OPT["green"]
    if h < 185: return OPT["teal"]
    if h < 205: return OPT["cyan"]
    if h < 245: return OPT["blue"]
    if h < 275: return OPT["violet"]
    if h < 310: return OPT["purple"]
    return OPT["pink"]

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

def remap(c, fill=False):
    p = parse(c)
    if not p: return c
    r, g, b, a = p
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    hd = h * 360
    if (l > 0.985) or (l < 0.015):
        return c  # black and white stay
    if s < 0.06:
        # true greys: hull steel, bluer the darker it is
        ns = 0.46 if l < 0.3 else 0.24 if l < 0.9 else 0.6
        rr, gg, bb = colorsys.hls_to_rgb((222 if l < 0.9 else 214) / 360, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if l < 0.24:
        # dark glass and ink: navy, indigo, plum and grey darks become hull navy; deep reds and greens keep a tint
        if 190 <= hd <= 300 or s < 0.3:
            nh, ns = 222 / 360, min(max(s * 1.1, 0.46), 0.62)  # clearly navy: thinner tints read as grey
        else:
            jh, js = jewel_for(hd)
            if jh == OPT["amber"][0]: jh, js = (222, 0.5) if fill and l < 0.4 else (26, 0.5)  # dark gold reads as khaki: hull navy as a fill, bronze as ink
            nh, ns = jh / 360, min(s, js)
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if l > 0.86:
        # pale fills and light ink: bluish whites become flight-plan cream, pale tints keep a hint of their colour
        if 190 <= hd <= 300 or s < 0.35 or (fill and 18 <= hd <= 58):
            nh, ns = (214 / 360, 0.8) if fill else (INK_H / 360, INK_S)
        else:
            jh, js = jewel_for(hd)
            nh, ns = jh / 360, min(s, js)
        rr, gg, bb = colorsys.hls_to_rgb(nh, l, ns)
        return fmt(rr * 255, gg * 255, bb * 255, a)
    if s < 0.16:
        # muted mid tones: cool console steel
        rr, gg, bb = colorsys.hls_to_rgb(218 / 360, l, max(s, 0.24))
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

DECO = 'html[data-pack="liftoff"]'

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

FILL = re.compile(r"^background|^--[\w-]*(bg|paper|page|surface|fill|soft|wash|side|card|panel|glass)")
BG_EXTRA = re.compile(r"(?:^|;)\s*((?:-webkit-)?background-(?:clip|size|position|repeat|origin|attachment|blend-mode))\s*:\s*([^;]+)")
FONT = re.compile(r"^(font|font-family|--[\w-]+)$")
WIDE = re.compile(r"[\"']?Unbounded[\"']?|[\"']LH Title[\"']")
BODY = re.compile(r"[\"']DM Sans[\"']")

def fonts(body):
    """The wide sticker face (and the old Barlow titles) become Jost. Jost draws smaller, so sizes go up a tenth to look the same."""
    out, hit = [], False
    for d in re.split(r";(?![^(]*\))", body):
        if ":" not in d: continue
        prop, val = (x.strip() for x in d.split(":", 1))
        if FONT.match(prop) and WIDE.search(val):
            hit = "Unbounded" in val
            v = WIDE.sub("var(--ml-font-title)", val)
            if hit:
                v = re.sub(r"\b[78]00\b", "600", v, count=1)
                v = re.sub(r"(\d+(?:\.\d+)?)px", lambda m: f"{round(float(m.group(1)) * 2.2) / 2:g}px" if float(m.group(1)) <= 24 else m.group(0), v, count=1)
            out.append(f"{prop}: {v}")
        elif FONT.match(prop) and BODY.search(val):
            out.append(f"{prop}: {BODY.sub('var(--ml-font-body)', val)}")
    if hit:
        m = re.search(r"(?:^|;)\s*font-size\s*:\s*([\d.]+)px", body)
        if m and float(m.group(1)) <= 24: out.append(f"font-size: {round(float(m.group(1)) * 2.2) / 2:g}px")
        if re.search(r"letter-spacing\s*:\s*-", body): out.append("letter-spacing: 0")
    return out

HARD = re.compile(r"(?:^|,)\s*-?\d+(?:\.\d+)?px -?[1-9]\d*(?:\.\d+)?px 0(?:px)? (?:0 )?(?:var\(--sk-(?:edge|ink)\)|#000\b)")
OUTLINE = re.compile(r"\b(?:2|2\.5|3)px solid var\(--sk-edge\)")

def soften(body):
    """Classic's sticker outlines (2px ink lines, hard offset shadows) read as dated here: fine lines and soft depth."""
    out = []
    for d in re.split(r";(?![^(]*\))", body):
        if ":" not in d: continue
        prop, val = (x.strip() for x in d.split(":", 1))
        imp = " !important" if "!important" in val else ""
        if prop == "box-shadow" and HARD.search(val):
            out.append("box-shadow: inset 0 1px 0 #ffffff1a, 0 4px 14px #02081a47" + imp)
        elif prop.startswith("border") and OUTLINE.search(val):
            out.append(f"{prop}: {OUTLINE.sub('1px solid var(--sk-edge)', val)}")
    return out

def decls(body):
    out = fonts(body) + soften(body)
    for d in re.split(r";(?![^(]*\))", body):
        if ":" not in d: continue
        prop, val = d.split(":", 1)
        prop = prop.strip(); val = val.strip()
        if not PROPS.match(prop) or not COLOR.search(val): continue
        if prop.startswith("--") and not COLOR.fullmatch(val.replace("!important", "").strip()) and "gradient" not in val and "rgb" not in val and "#" not in val:
            continue
        new = COLOR.sub(lambda m: remap(m.group(0), bool(FILL.match(prop))), val)
        if new != val:
            out.append(f"{prop}: {new}")
            if prop == "background":  # the shorthand resets these, so say them again
                out.extend(f"{k}: {v.strip()}" for k, v in BG_EXTRA.findall(body))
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
    out = ["/* Generated by scripts/build-liftoff-recolor.py (Mission liftoff palette): do not edit by hand. Every fixed colour in the app's own style",
           "   files, moved onto the Mission liftoff palette while that look is on. theme-liftoff.css loads after it. */"]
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
