"""Compare the form fields and widgets of two templates: a translation must leave them exactly as they were."""
import os, sys
import pikepdf
def snap(path):
    pdf = pikepdf.open(path)
    root = pdf.Root.AcroForm
    out = {"acroform_keys": sorted(str(k) for k in root.keys()), "DA": str(root.get("/DA")), "nfields": len(root.Fields)}
    annots = []
    for a in pdf.pages[0].get("/Annots") or []:
        name = []
        n = a
        while n is not None:
            if "/T" in n: name.append(str(n.T))
            n = n.get("/Parent")
        def g(k):
            v = a.get(k)
            if v is None and "/Parent" in a: v = a.Parent.get(k)
            return None if v is None else repr(v)
        annots.append((".".join(reversed(name)), [round(float(x), 3) for x in a.Rect], g("/FT"), g("/DA"), g("/Q"), g("/Ff"), g("/MK"), str(a.get("/F")), sorted(str(k) for k in a.keys())))
    out["annots"] = sorted(annots)
    out["mediabox"] = [float(x) for x in pdf.pages[0].MediaBox]
    return out
a, b = snap(sys.argv[1]), snap(sys.argv[2])
print("fields:", a["nfields"], "->", b["nfields"], "| widgets:", len(a["annots"]), "->", len(b["annots"]))
print("identical form + widgets:", a == b)
if a != b:
    for x, y in zip(a["annots"], b["annots"]):
        if x != y: print("DIFF", x, "\n    ", y)
print("size:", os.path.getsize(sys.argv[1]), "->", os.path.getsize(sys.argv[2]))
