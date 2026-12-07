#!/usr/bin/env python3
"""Erzeugt data.js aus tools/prices.tsv + Skin-Daten (ByMykel/CSGO-API).
Aufruf: python3 tools/build_data.py [pfad/zu/skins.json]   (ohne Argument wird die Datei geladen)"""
import json, sys, urllib.request, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = sys.argv[1] if len(sys.argv) > 1 else None
if src: data = json.load(open(src, encoding="utf-8"))
else: data = json.load(urllib.request.urlopen("https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json"))
idx = {s["name"]: s for s in data}
WEAR = {"FN": "Factory New", "MW": "Minimal Wear", "FT": "Field-Tested", "WW": "Well-Worn", "BS": "Battle-Scarred"}
out, bad = [], []
for line in (root / "tools" / "prices.tsv").read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"): continue
    name, w, p = line.split("\t")
    s = idx.get(name)
    if not s or WEAR[w] not in [x["name"] for x in s["wears"]]: bad.append(line); continue
    wp, sk = name.replace("★ ", "").split(" | ", 1)
    cat = s["category"]["name"]
    kind = "knife" if name.startswith("★ ") and cat == "Knives" else "glove" if cat == "Gloves" else "gun"
    out.append(dict(w=wp, s=sk, wear=WEAR[w], p=float(p), c=s["rarity"]["color"], r=s["rarity"]["name"], img=s["image"], k=kind))
(root / "data.js").write_text("// Generiert von tools/build_data.py aus tools/prices.tsv. Preise: ungefähre Marktpreise in EUR, keine Live-Daten.\nwindow.SKINS = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print(len(out), "Skins geschrieben;", len(bad), "übersprungen")
for b in bad: print("  FEHLT:", b.replace("\t", " / "))
