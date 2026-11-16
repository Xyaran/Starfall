"""Translate the drawn labels of an Aurora sheet template (D&D 2014 rules, terms of the French SRD 5.1).

The page's text operators are removed and every label is written again in French at the same place, size, colour
and alignment, in Source Sans 3 (SIL OFL 1.1; embedded as WinAnsi subsets). Aurora's Scala Sans subsets cannot be
reused: they only carry the glyphs the English labels need (no accents, J, Q or ’). Words set one glyph at a time
along an arc are laid out again on the same arc. The form fields and annotations are not touched; check with
compare_fields.py. See README.md.

usage: translate_page.py <in.pdf> <out.pdf> <table module>   (FONT_DIR: the folder with SourceSans3-{Regular,Bold}.ttf)
"""
import importlib, io, math, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pikepdf
import pymupdf
from fontTools.ttLib import TTFont
from pdftext import Decoder

src, dst, table_name = sys.argv[1:4]
table = importlib.import_module(table_name)

# --- geometry of the English labels, from PyMuPDF (top-left origin) ---
mdoc = pymupdf.open(src)
mpage = mdoc[0]
H = mpage.rect.height
spans = []
for b in mpage.get_text("dict")["blocks"]:
    for l in b.get("lines", []):
        for s in l["spans"]:
            if s["text"].strip():
                spans.append(s)

pdf = pikepdf.open(src)
page = pdf.pages[0]
fonts = page.Resources.Font
dec = Decoder(page)

# --- the French labels' fonts: Source Sans 3 (SIL OFL 1.1), cut down to WinAnsi and embedded as simple TrueType fonts.
# Scala Sans, the template's own font, only carries the glyphs its English labels use (no accents, J, Q or ’).
from fontTools import subset as ftsubset

FONT_DIR = os.environ.get("FONT_DIR", "fonts")
WINANSI = [bytes([c]).decode("cp1252", "replace") for c in range(32, 256)]

def cap_height(prog):
    """The height of H, in 1000ths of the em (subsets often carry no usable OS/2 cap height)."""
    tt = TTFont(io.BytesIO(prog))
    g = (tt.getBestCmap() or {}).get(ord("H"))
    if not g:
        return None
    glyph = tt["glyf"][g]
    glyph.recalcBounds(tt["glyf"])
    return glyph.yMax * 1000 / tt["head"].unitsPerEm if glyph.numberOfContours else None

def embed(path, tag, scala):
    opts = ftsubset.Options(); opts.name_IDs = ["*"]; opts.notdef_outline = True; opts.hinting = False
    tt = TTFont(path)
    sub = ftsubset.Subsetter(opts)
    sub.populate(unicodes=[ord(c) for c in WINANSI if c != "\ufffd"])
    sub.subset(tt)
    buf = io.BytesIO(); tt.save(buf); prog = buf.getvalue()
    tt = TTFont(io.BytesIO(prog))
    cmap, hmtx, upm, head, hhea = tt.getBestCmap(), tt["hmtx"].metrics, tt["head"].unitsPerEm, tt["head"], tt["hhea"]
    k = 1000 / upm
    widths = [round(hmtx[cmap[ord(c)]][0] * k) if ord(c) in cmap else 0 for c in WINANSI]
    ps = tt["name"].getDebugName(6)
    bold = "Bold" in ps
    ff = pdf.make_stream(prog); ff.Length1 = len(prog)
    desc = pikepdf.Dictionary(Type=pikepdf.Name.FontDescriptor, FontName=pikepdf.Name("/" + tag + "+" + ps), Flags=32,
        FontBBox=[round(head.xMin * k), round(head.yMin * k), round(head.xMax * k), round(head.yMax * k)], ItalicAngle=0,
        Ascent=round(hhea.ascent * k), Descent=round(hhea.descent * k), CapHeight=round(tt["OS/2"].sCapHeight * k),
        StemV=140 if bold else 80, FontFile2=ff)
    font = pdf.make_indirect(pikepdf.Dictionary(Type=pikepdf.Name.Font, Subtype=pikepdf.Name.TrueType,
        BaseFont=pikepdf.Name("/" + tag + "+" + ps), FirstChar=32, LastChar=255, Widths=widths,
        Encoding=pikepdf.Name.WinAnsiEncoding, FontDescriptor=desc))
    ours = tt["OS/2"].sCapHeight * k
    theirs = cap_height(scala.FontDescriptor.FontFile2.read_bytes()) or ours
    return font, widths, theirs / ours

# Aurora's simple (WinAnsi) Scala Sans fonts by style; their resource names differ from page to page
SCALA = {}
for name, f in fonts.items():
    if str(f.get("/Subtype")) == "/TrueType" and "ScalaSans" in str(f.BaseFont):
        SCALA["bold" if "Bold" in str(f.BaseFont) else "regular"] = name

metrics, scale = {}, {}
for res, path, tag, scala in (("/FR0", os.path.join(FONT_DIR, "SourceSans3-Regular.ttf"), "STFRRG", SCALA["regular"]),
                              ("/FR1", os.path.join(FONT_DIR, "SourceSans3-Bold.ttf"), "STFRBD", SCALA["bold"])):
    font, widths, ratio = embed(path, tag, fonts[scala])
    fonts[res] = font
    metrics[res], scale[res] = widths, ratio
    print(res, "size ratio to Scala Sans", ratio)

def width(font, text, size):
    if font not in metrics:
        return 0
    return sum(metrics[font][b - 32] for b in text.encode("cp1252")) * size / 1000

def scala_width(font, text, size):
    """The English text's width in Aurora's font; None where the font's widths lack one of its characters."""
    f = fonts[font]
    first, w = int(f.FirstChar), f.Widths
    ws = [float(w[b - first]) if 0 <= b - first < len(w) else 0 for b in text.encode("cp1252", "replace")]
    return None if 0 in ws else sum(ws) * size / 1000

FONT_OF = {"ScalaSans-Regular": (SCALA["regular"], "/FR0"), "ScalaSans-Bold": (SCALA["bold"], "/FR1")}

# --- rewrite the content stream ---
ops = pikepdf.parse_content_stream(page)
out = []
font = None; fsize = 1
curved = []  # (index in out of Tm, index in out of Tj, letter) for single-glyph arc text
for operands, op in ops:
    o = str(op)
    if o == "Tf":
        font = str(operands[0]); fsize = float(operands[1])
    if o in ("Tj", "TJ", "'", '"'):
        text = dec.op_text(font, operands, o)
        if len(text) == 1 and font == SCALA["bold"] and out and str(out[-1][1]) == "Tm":
            curved.append((len(out) - 1, len(out), text, fsize))
            out.append((operands, op))
        continue  # every other label is drawn again below
    out.append((operands, op))

# arc words: group consecutive single glyphs into words and replace them in place
words, cur = [], []
for item in curved:
    if cur and item[0] != cur[-1][1] + 1:
        words.append(cur); cur = []
    cur.append(item)
if cur:
    words.append(cur)
drop = set()
for w in words:
    en = "".join(x[2] for x in w); fs = w[0][3]
    fr = table.CURVED.get(en, en)
    if fr == en:
        continue
    mats = [[float(v) for v in out[tm][0]] for tm, *_ in w]
    n, m = len(mats), len(fr)
    # the circle the English glyph origins sit on (least squares), and each glyph's angle on it
    pts = [(a[4], a[5]) for a in mats]
    A = [[x, y, 1] for x, y in pts]
    bvec = [-(x * x + y * y) for x, y in pts]
    # normal equations for x^2 + y^2 + D x + E y + F = 0
    ata = [[sum(A[r][i] * A[r][j] for r in range(n)) for j in range(3)] for i in range(3)]
    atb = [sum(A[r][i] * bvec[r] for r in range(n)) for i in range(3)]
    def solve(M, v):
        M = [row[:] + [v[i]] for i, row in enumerate(M)]
        for c in range(3):
            p = max(range(c, 3), key=lambda r: abs(M[r][c])); M[c], M[p] = M[p], M[c]
            for r in range(3):
                if r != c:
                    k = M[r][c] / M[c][c]; M[r] = [M[r][i] - k * M[c][i] for i in range(4)]
        return [M[i][3] / M[i][i] for i in range(3)]
    D, E, F = solve(ata, atb)
    cx, cy = -D / 2, -E / 2
    r = math.sqrt(cx * cx + cy * cy - F)
    phis = [math.atan2(y - cy, x - cx) for x, y in pts]
    for i in range(1, n):  # unwrap
        while phis[i] - phis[i - 1] > math.pi: phis[i] -= 2 * math.pi
        while phis[i] - phis[i - 1] < -math.pi: phis[i] += 2 * math.pi
    d = 1 if phis[-1] > phis[0] else -1
    sc = math.hypot(mats[0][0], mats[0][1])
    delta = math.atan2(mats[0][1], mats[0][0]) - phis[0]  # glyph rotation relative to its position angle
    w_en = [scala_width(SCALA["bold"], x[2], fs) * sc for x in w]
    track = sum(r * abs(phis[i + 1] - phis[i]) - w_en[i] for i in range(n - 1)) / (n - 1)
    mid = (phis[0] + phis[-1] + d * w_en[-1] / r) / 2
    fsz = fs * scale["/FR1"]
    w_fr = [width("/FR1", ch, fsz) * sc for ch in fr]
    total = sum(w_fr) + track * (m - 1)
    pos = -total / 2
    for j, ch in enumerate(fr):
        phi = mid + d * pos / r
        ang = phi + delta
        e, f_ = cx + r * math.cos(phi), cy + r * math.sin(phi)
        pos += w_fr[j] + track
        tm_i, tj_i, *_ = w[j]
        out[tm_i] = ([sc * math.cos(ang), sc * math.sin(ang), -sc * math.sin(ang), sc * math.cos(ang), e, f_], pikepdf.Operator("Tm"))
        out[tj_i] = [([pikepdf.Name("/FR1"), fsz], pikepdf.Operator("Tf")),
                     ([pikepdf.String(ch.encode("cp1252"))], pikepdf.Operator("Tj")),
                     ([pikepdf.Name(SCALA["bold"]), fs], pikepdf.Operator("Tf"))]
    for tm_i, tj_i, *_ in w[m:]:
        drop.update((tm_i, tj_i))
flat = []
for i, x in enumerate(out):
    if i in drop:
        continue
    flat.extend(x if isinstance(x, list) else [x])
out = flat

# --- the French labels ---
new = [([], pikepdf.Operator("q")), ([], pikepdf.Operator("BT"))]
placed = {}  # baseline y -> (x end, text) of the last French label on that line
missing = []
def draw(fr, font, size, color, x, y, tz=100):
    r, g, b = ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255
    new.extend([
        ([pikepdf.Name(font), size], pikepdf.Operator("Tf")),
        ([r, g, b], pikepdf.Operator("rg")),
        ([tz], pikepdf.Operator("Tz")),
        ([1, 0, 0, 1, x, H - y], pikepdf.Operator("Tm")),
        ([pikepdf.String(fr.encode("cp1252"))], pikepdf.Operator("Tj")),
    ])

report = []
for s in sorted(spans, key=lambda s: (round(s["origin"][1], 1), s["origin"][0])):
    en = s["text"]
    if len(en.strip()) == 1 and s["font"].endswith("Bold") and s["size"] < 3:
        continue  # arc glyphs, handled in place
    key = en.strip()
    scala_font, font = FONT_OF[s["font"].split("+")[-1]]
    x0, y = s["origin"]
    # text in a CID copy of the font (the footer of some pages) is measured by its box instead
    w_en = scala_width(scala_font, en, s["size"]) or (s["bbox"][2] - s["bbox"][0])
    size = s["size"] * scale[font]
    if key in table.ABBREV:
        x, label = placed[round(y, 1)]
        fr = table.SKILL_ABILITY[label.strip()]
        draw(fr, font, size, s["color"], x, y)
        report.append((en, fr, "after", w_en, width(font, fr, size), 100))
        continue
    if key not in table.LABELS:
        missing.append(en); continue
    fr, align, maxw = table.LABELS[key]
    if en.endswith(" "):
        fr += " "
    w_fr = width(font, fr, size)
    tz = 100
    if maxw and w_fr > maxw:
        tz = max(75, math.floor(100 * maxw / w_fr))
    w_draw = w_fr * tz / 100
    if align == "l":
        x = x0
    elif align == "r":
        x = x0 + w_en - w_draw
    else:
        x = x0 + (w_en - w_draw) / 2
    draw(fr, font, size, s["color"], x, y, tz)
    placed[round(y, 1)] = (x + w_draw, fr)
    report.append((en, fr, align, w_en, w_draw, tz))
new.extend([([], pikepdf.Operator("ET")), ([], pikepdf.Operator("Q"))])

body = [([], pikepdf.Operator("q"))] + out + [([], pikepdf.Operator("Q"))] + new
page.obj.Contents = pdf.make_stream(pikepdf.unparse_content_stream(body))
pdf.save(dst)

for en, fr, al, a, b, tz in report:
    flag = "  <-- wider" if b > a * 1.12 + 1 else ""
    print(f"{en.strip()[:34]:34} -> {fr.strip()[:38]:38} {al:5} {a:6.1f} {b:6.1f} tz={tz}{flag}")
if missing:
    print("NOT TRANSLATED:", missing)
