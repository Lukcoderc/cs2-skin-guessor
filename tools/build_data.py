#!/usr/bin/env python3
"""Erzeugt data.js aus tools/prices.tsv + Skin-Daten (ByMykel/CSGO-API).

prices.tsv: Name <TAB> Abnutzung <TAB> Preis (EUR). Pro Skin reicht EIN Preis in irgendeiner Abnutzung.
Die Preise der übrigen Abnutzungen werden über Faktoren je Seltenheitsstufe abgeleitet (Näherung).

Aufruf: python3 tools/build_data.py [pfad/zu/skins.json]   (ohne Argument wird die Datei geladen)"""
import json, sys, hashlib, urllib.request, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = sys.argv[1] if len(sys.argv) > 1 else None
data = json.load(open(src, encoding="utf-8")) if src else json.load(urllib.request.urlopen(
    "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json"))
idx = {s["name"]: s for s in data}
ORDER = ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle-Scarred"]
ABBR = {"FN": 0, "MW": 1, "FT": 2, "WW": 3, "BS": 4}
# Preisfaktor je Abnutzung relativ zu Field-Tested (FT = 1), nach Seltenheitsgruppe
R = {
    "low":     [3.2, 1.7, 1, .85, .70],   # Consumer, Industrial, Mil-Spec
    "res":     [2.6, 1.5, 1, .82, .65],   # Restricted
    "cls":     [2.1, 1.35, 1, .78, .60],  # Classified
    "cov":     [1.9, 1.3, 1, .72, .55],   # Covert (Waffen)
    "special": [1.6, 1.25, 1, .80, .65],  # Messer, Handschuhe, Contraband
}
def group(s):
    cat, r = s["category"]["name"], s["rarity"]["name"]
    if cat in ("Knives", "Gloves") or r in ("Contraband", "Extraordinary"): return "special"
    return {"Consumer Grade": "low", "Industrial Grade": "low", "Mil-Spec Grade": "low",
            "Restricted": "res", "Classified": "cls", "Covert": "cov"}.get(r, "cov")
def jitter(key):  # deterministisch, +-5 %
    return .95 + .10 * int(hashlib.md5(key.encode()).hexdigest()[:6], 16) / 0xffffff
def rnd(p):
    p = max(0.03, p)
    return round(p, 2) if p < 10 else round(p, 1) if p < 100 else int(round(p / (5 if p >= 500 else 1)) * (5 if p >= 500 else 1))

given, bad = {}, []
for line in (root / "tools" / "prices.tsv").read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"): continue
    name, w, p = line.split("\t")
    s = idx.get(name)
    if not s or ORDER[ABBR[w]] not in [x["name"] for x in s["wears"]]: bad.append(line); continue
    given.setdefault(name, (ABBR[w], float(p)))

imgs, img_i, defs = [], {}, []
for name, (wi, base) in given.items():
    s = idx[name]; g = group(s); r = R[g]
    cat = s["category"]["name"]
    kind = "knife" if name.startswith("★ ") and cat == "Knives" else "glove" if cat == "Gloves" else "gun"
    wp, sk = name.replace("★ ", "").split(" | ", 1)
    prices = {}
    for k, wname in enumerate(ORDER):
        if wname not in [x["name"] for x in s["wears"]]: continue
        prices[k] = base if k == wi else rnd(base / r[wi] * r[k] * jitter(name + wname))
    if s["image"] not in img_i: img_i[s["image"]] = len(imgs); imgs.append(s["image"])
    defs.append({"w": wp, "s": sk, "c": s["rarity"]["color"], "r": s["rarity"]["name"], "k": kind, "i": img_i[s["image"]],
                 "p": {ORDER[k]: v for k, v in prices.items()}})

js = ("// Generiert von tools/build_data.py aus tools/prices.tsv. Preise: ungefähre Marktpreise in EUR, keine Live-Daten.\n"
      "window.IMGS=" + json.dumps(imgs, separators=(",", ":")) + ";\n"
      "window.SKIN_DEFS=" + json.dumps(defs, ensure_ascii=False, separators=(",", ":")) + ";\n"
      "// Alle Abnutzungsgrade eines Skins als eigene Einträge ausfalten.\n"
      "window.SKINS=[];\n"
      "for (const d of window.SKIN_DEFS) for (const [wear, p] of Object.entries(d.p))\n"
      "  window.SKINS.push({ key: d.w + '|' + d.s, w: d.w, s: d.s, wear, p, c: d.c, r: d.r, k: d.k, img: window.IMGS[d.i] });\n")
(root / "data.js").write_text(js, encoding="utf-8")
n = sum(len(d["p"]) for d in defs)
print(len(defs), "Skins,", n, "Varianten;", len(bad), "übersprungen")
import collections
print(collections.Counter(d["r"] for d in defs)); print(collections.Counter(w for d in defs for w in d["p"]))
for b in bad: print("  FEHLT:", b.replace("\t", " / "))
