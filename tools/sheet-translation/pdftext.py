"""Decode text-showing operators of a page content stream (shared helper)."""
import re, sys
import pikepdf

def tounicode_map(font):
    m = {}
    tu = font.get("/ToUnicode")
    if tu is None:
        return None
    data = tu.read_bytes().decode("latin1")
    for block in re.findall(r"beginbfchar(.*?)endbfchar", data, re.S):
        for a, b in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            m[int(a, 16)] = bytes.fromhex(b).decode("utf-16-be")
    for block in re.findall(r"beginbfrange(.*?)endbfrange", data, re.S):
        for a, b, c in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            base = int(c, 16)
            for i, code in enumerate(range(int(a, 16), int(b, 16) + 1)):
                m[code] = chr(base + i)
    return m

class Decoder:
    def __init__(self, page):
        self.fonts = {}
        for name, f in page.Resources.Font.items():
            two = str(f.Subtype) == "/Type0"
            self.fonts[name] = (two, tounicode_map(f))

    def text(self, fontname, s):
        two, m = self.fonts[fontname]
        b = bytes(s)
        if two:
            codes = [int.from_bytes(b[i:i + 2], "big") for i in range(0, len(b), 2)]
            return "".join((m or {}).get(c, "?") for c in codes)
        return "".join((m or {}).get(c) or bytes([c]).decode("cp1252", "replace") for c in b)

    def op_text(self, fontname, operands, op):
        if op in ("Tj", "'"):
            return self.text(fontname, operands[0])
        if op == '"':
            return self.text(fontname, operands[2])
        if op == "TJ":
            return "".join(self.text(fontname, x) for x in operands[0] if isinstance(x, pikepdf.String))
        return ""
