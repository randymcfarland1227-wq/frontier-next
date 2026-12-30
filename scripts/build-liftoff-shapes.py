#!/usr/bin/env python3
"""Build app/sticker/theme-liftoff-shapes.css (Randy 2026-12-30: "every box, container and button needs to be themed").

Colour alone leaves a theme looking like the old site, so this goes through every style file of the app and finds each
rule that gives something a rounded shape (border-radius of 6px or more), then sorts what it styles into Mission
Control hardware and writes its new shape under html[data-pack="liftoff"]:
  - frames:   pop-outs, dialogs, drawers, sheets, panels, cards, boards: a gunmetal console bezel with a corner screw
              in each corner (a 9-slice border image, drawn just outside the box, so no layout moves)
  - wells:    groups, blocks, boxes, lists, notes, tiles: a recessed sub-panel with an engraved edge
  - rows:     rows, items, lines, entries: squared, like the ruled lines of a flight plan
  - keys:     buttons, tabs, segments, options: a square console key with a black rim and a hardware lip
  - legends:  chips, pills, badges, tags, counts, flags: a small engraved legend plate
  - readouts: inputs, selects, text areas, fields: a recessed readout window
Lamps, dots, rings, knobs, tracks, meters, avatars and pictures keep their round shape. Colours come from
theme-liftoff-recolor.css; theme-liftoff.css loads after both and has the last word on the parts it draws by hand.

Run after changing any app stylesheet:  python3 scripts/build-liftoff-shapes.py
"""
import glob, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "app/sticker/theme-liftoff-shapes.css")
SKIP = {"themes.css", "theme-deco.css", "theme-deco-recolor.css", "theme-liftoff.css", "theme-liftoff-recolor.css", "theme-liftoff-shapes.css"}
FILES = sorted(glob.glob(os.path.join(ROOT, "app/*.css")) + glob.glob(os.path.join(ROOT, "app/sticker/*.css"))
               + glob.glob(os.path.join(ROOT, "app/components/*.css")))
FILES = [f for f in FILES if os.path.basename(f) not in SKIP and not os.path.basename(f).startswith("theme-") and not os.path.basename(f).startswith("camelot-")]  # never read another look's files
PACK = 'html[data-pack="liftoff"]'

# names that keep their round shape: lamps, dots, rings, knobs, tracks, meters, pictures, the scene itself
KEEP = re.compile(r"(^|-)(dot|dots|orb|ring|rings|knob|thumb|track|bar|bars|meter|minibar|progress|spinner|swatch|avatar|img|"
                  r"photo|pic|icon|ico|grip|petal|led|gauge|dial|mark|marks|marker|scroll|breath|sky|canvas|stage|cap|"
                  r"circle|check|tick|sun|moon|star|pulse|glow|halo|fx|load|fill|wave|bead|pip|ctr|sq|cell|day)($|-)")
HAND = re.compile(r"^(sk-navi|sk-ro|sk-hero|sk-circle|sk-side|sk-app|frontier-shell|tp-sky|ml-.*|ol-.*|hb-olympus|sk-meter|"
                  r"plan-panel-compact|plan-panel-header|plan-panel-(name|site|where|detail|property|help-tip)|qa-pop|mqa-pop|sk-dialog|sk-section|sk-group)$")
INPUT = re.compile(r"^(input|select|textarea)$|(^|-)(input|field|select|search|textbox|fd-box)($|-)")
KEY = re.compile(r"^(button)$|(^|-)(btn|button|tab|tabs|seg|segs|opt|option|toggle|act|action|go|add|del|x|close|cancel|"
                 r"done|save|pick|tool|filter|filters|mode|plus|choice|key|cta|switch|undo|edit|more|move|later|pay|"
                 r"open|back|refresh|gear|ghost|qbtn|feel|ctl|turn|tuck|read|reset|nav|chunk|tile)($|-)")
LEGEND = re.compile(r"(^|-)(chip|pill|badge|tag|count|flag|kind|num|n|status|stat|when|due|date|letter|label|scope|need|"
                    r"source|from|units|made|step|phase|zone|meta|hint|notice|toast|fs)($|-)")
ROW = re.compile(r"^(li|tr)$|(^|-)(row|rows|item|items|line|lines|entry|event|ev|prow|srow|r|planline)($|-)")
FRAME = re.compile(r"(^|-)(pop|popup|dialog|dlg|drawer|sheet|panel|modal|card|board|page|journal|glance|rail|wrap|menu|"
                   r"catchmenu|form|overview|answer|reader|shelf|island|stand|drw|windows|settings|gate|hero|toolbar)($|-)")

def radius(v):
    m = re.search(r"([\d.]+)(px|%|rem|em)?", v)
    if not m: return None
    n = float(m.group(1)); u = m.group(2) or "px"
    if u in ("rem", "em"): return n * 16
    if u == "%": return 999 if n >= 50 else n * 4
    return n

def strip_comments(s): return re.sub(r"/\*.*?\*/", "", s, flags=re.S)

def blocks(s):
    out, i, n = [], 0, len(s)
    while i < n:
        j = s.find("{", i); k = s.find("}", i)
        if j < 0 or (0 <= k < j): break
        depth, q = 1, j + 1
        while q < n and depth:
            if s[q] == "{": depth += 1
            elif s[q] == "}": depth -= 1
            q += 1
        out.append((s[i:j].strip(), s[j + 1:q - 1])); i = q
    return out

def split_sel(sel):
    parts, depth, cur = [], 0, ""
    for ch in sel:
        if ch in "([": depth += 1
        elif ch in ")]": depth -= 1
        if ch == "," and depth == 0: parts.append(cur); cur = ""
        else: cur += ch
    parts.append(cur)
    return [" ".join(p.split()) for p in parts if p.strip()]

def last_compound(s):
    depth, cut = 0, 0
    for i, ch in enumerate(s):
        if ch in "([": depth += 1
        elif ch in ")]": depth -= 1
        elif depth == 0 and ch in " >+~": cut = i + 1
    return s[cut:]

def names_of(comp):
    bare = re.sub(r"\([^()]*\)", "", comp)           # :not(...), :is(...) say nothing about what the thing is
    cls = re.findall(r"\.([\w-]+)", bare)
    tag = re.match(r"^([a-z][a-z0-9]*)", bare)
    return cls, (tag.group(1) if tag else None)

SEG = {
    "frame": "pop popup dialog dlg drawer drw sheet panel modal card board page journal glance menu catchmenu reader shelf island stand overview gate",
    "well": "tabs filters segs box group block wrap list form rail note notes tip col section sec body gbody grp strip toolbar answer callout empty bucket stack tree hero",
    "row": "row rows item items line lines entry event ev prow srow r planline",
    "key": "btn button tab seg opt option toggle act action go add del x close cancel done save pick tool filter mode plus "
           "choice key cta switch undo edit more move later pay open back refresh gear ghost qbtn ctl turn tuck read reset nav chunk tile",
    "legend": "chip pill badge tag count flag kind num n status stat when due date letter label scope need source from units made step "
              "phase zone meta hint notice toast fs chipcount",
    "readout": "input field select search textbox",
}
SEGMAP = {w: k for k, ws in SEG.items() for w in ws.split()}

def cat_of(name):
    """What a class name is, by its last meaningful word (row-menu is a menu, row-menu-item is a row)."""
    words = [w for w in name.split("-") if w and not re.fullmatch(r"sk|is|has|lp|mr|mq|mqa|hb|mb|mny|mnx|bal|bg|fc|gr|lg|cs|dc|ar|plan|pv|pk|ob|frl|mfc|mm|bt|mv|hr|lw|dbt|cc|sub", w)]
    for w in reversed(words):
        if w in SEGMAP: return SEGMAP[w]
        for suf in ("count", "chip", "pill", "btn", "pop", "card", "row", "box", "menu", "tag", "badge"):
            if w.endswith(suf) and len(w) > len(suf): return SEGMAP[suf]
    return None

def visible(body):
    """Only something you can see as a box: it has a fill, an edge or a shadow of its own."""
    for prop, val in re.findall(r"(?:^|;)\s*(background(?:-color|-image)?|border(?:-(?:top|bottom|left|right))?(?:-width)?|box-shadow)\s*:\s*([^;]+)", body):
        v = val.replace("!important", "").strip().lower()
        if v in ("none", "transparent", "0", "inherit", "unset", "initial", "0 0", "none 0"): continue
        if prop.startswith("border") and (v.startswith("0 ") or "none" in v.split()): continue
        return True
    return False

def kind(sel, r, body):
    if not visible(body): return None
    if "::" in sel or re.search(r":(hover|active|focus|checked|disabled)", sel) or "data-pack" in sel: return None
    if re.search(r"checkbox|radio|range|color\]", sel): return None
    comp = last_compound(sel)
    if comp.count("(") != comp.count(")"): return None
    cls, tag = names_of(comp)
    if tag in ("svg", "img", "path", "circle", "canvas", "video", "b", "i", "em", "span", "small", "hr", "body", "html", "a", "h3", "p", "time") and not cls:
        return None
    if not cls and not tag: return None
    if any(HAND.match(c) for c in cls): return None
    if any(KEEP.search(c) for c in cls): return None
    if re.search(r"(^|;)\s*width\s*:\s*\d", body) and re.search(r"(^|;)\s*height\s*:\s*\d", body) and r >= 99: return None  # a round disc
    if tag in ("input", "select", "textarea") and not cls: return "readout"
    for c in reversed([c for c in cls if not re.match(r"(is|has)-", c)] or cls):
        k = cat_of(c)
        if k: return k
    if tag == "button": return "key"
    if tag in ("li", "tr"): return "row"
    if tag in ("input", "select", "textarea"): return "readout"
    if r >= 999: return "legend"
    return "well" if r >= 6 else None

def collect(css, ctx, buckets):
    for pre, body in blocks(css):
        if pre.startswith("@"):
            if re.match(r"@(media|supports|container|layer)\b", pre): collect(body, ctx + (pre,), buckets)
            continue
        m = re.search(r"(?:^|;)\s*border-radius\s*:\s*([^;]+)", body)
        if not m: continue
        r = radius(m.group(1))
        if r is None or r < 6: continue
        for s in split_sel(pre):
            k = kind(s, r, body)
            if not k: continue
            p = f"{PACK} {s}" if not s.startswith(":root") and not s.startswith("html") else None
            if p: buckets.setdefault((ctx, k), []).append(p)

DECL = {
    "frame":   "border-radius: 4px !important; border-image: var(--ml-frame)",
    "well":    "border-radius: 3px !important; border-image: var(--ml-well)",
    "row":     "border-radius: 2px !important",
    "key":     "border-radius: 3px !important; outline: 1px solid var(--ml-rim); outline-offset: 0; filter: drop-shadow(0 2px 0 var(--ml-lip)); font-family: var(--ml-font-title); letter-spacing: .03em",
    "legend":  "border-radius: 2px !important; font-family: var(--ml-font-title); letter-spacing: .06em",
    "readout": "border-radius: 3px !important; border-image: var(--ml-readout)",
}

def main():
    buckets = {}
    for f in FILES:
        collect(strip_comments(open(f, encoding="utf-8").read()), (), buckets)
    out = ["/* Generated by scripts/build-liftoff-shapes.py: do not edit by hand. Every rounded box, container and button",
           "   in the app's own style files, given its Mission Control hardware shape while that look is on. */"]
    counts = {}
    for order in ("frame", "well", "row", "legend", "key", "readout"):
        for (ctx, k), sels in sorted(buckets.items(), key=lambda x: len(x[0][0])):
            if k != order: continue
            sels = sorted(set(sels))
            counts[k] = counts.get(k, 0) + len(sels)
            rule = ",\n".join(sels) + f" {{ {DECL[k]}; }}"
            if ctx:
                rule = "\n".join(f"{c} {{" for c in ctx) + "\n" + rule + "\n" + "}" * len(ctx)
            out.append(f"\n/* {k} */\n{rule}")
    # focus stays visible on every key
    out.append(f"\n{PACK} .sk-app :is(button, [role=button], a):focus-visible {{ outline: 2px solid var(--ml-teal) !important; outline-offset: 2px !important; }}")
    open(OUT, "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"wrote {os.path.relpath(OUT, ROOT)}: " + ", ".join(f"{v} {k}s" for k, v in counts.items()) + f", {os.path.getsize(OUT)} bytes")

if __name__ == "__main__":
    main()
