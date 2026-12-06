"""Render contact sheets of the levels in src/levels.generated.json (needs: pip install pillow).
   python3 tools/render-preview.py [outdir]"""
import json, sys, os
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1] if len(sys.argv) > 1 else "."
d = json.load(open("src/levels.generated.json")); L = d["levels"]; W = d["worlds"]
cols = [((255,154,168),(255,61,90)),((255,226,122),(255,183,3)),((125,240,196),(18,184,134)),((143,194,255),(47,109,246)),((255,163,221),(241,91,181)),((201,168,255),(143,61,240))]
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"; FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
try: f = ImageFont.truetype(F, 13); fs = ImageFont.truetype(FR, 11); ft = ImageFont.truetype(F, 18)
except Exception: f = fs = ft = ImageFont.load_default()
CELL, PAD, TW, TH, NC = 14, 6, 150, 170, 10
pegs = [sum(r.count("2") for r in l["r"]) for l in L]
def sheet(lo, hi, path, title):
    n = hi - lo + 1; nr = (n + NC - 1) // NC
    img = Image.new("RGB", (NC * TW, nr * TH + 50), (255, 244, 224)); dr = ImageDraw.Draw(img)
    dr.text((14, 12), title, fill=(74, 47, 209), font=ft)
    for k in range(n):
        i = lo - 1 + k; l = L[i]; rows = l["r"]; h = len(rows); w = len(rows[0])
        x0 = (k % NC) * TW + 10; y0 = (k // NC) * TH + 50
        dr.text((x0, y0), f"Level {i+1} · {pegs[i]} pegs", fill=(43, 37, 89), font=f)
        bw = w * CELL + 2 * PAD; bh = h * CELL + 2 * PAD; ox = x0 + (TW - 20 - bw) // 2; oy = y0 + 22
        dr.rounded_rectangle([ox, oy, ox + bw, oy + bh], radius=9, fill=(50, 38, 140), outline=(255, 255, 255), width=2)
        for r, row in enumerate(rows):
            for c, ch in enumerate(row):
                cx = ox + PAD + c * CELL + CELL // 2; cy = oy + PAD + r * CELL + CELL // 2
                if ch == "0": dr.rounded_rectangle([cx-6, cy-6, cx+6, cy+6], radius=3, fill=(70, 60, 160)); continue
                if ch == "1": dr.ellipse([cx-4, cy-4, cx+4, cy+4], fill=(26, 18, 87), outline=(80, 70, 170)); continue
                a, b = cols[(r * 2 + c * 3) % 6]; dr.ellipse([cx-6, cy-6, cx+6, cy+6], fill=b); dr.ellipse([cx-4, cy-5, cx-1, cy-2], fill=(255, 255, 255))
        dr.text((x0, oy + bh + 5), f"W{l['w']+1} {W[l['w']]['theme']}"[:22], fill=(107, 101, 145), font=fs)
    img.save(path)
half = min(50, len(L))
sheet(1, half, os.path.join(out, "levels-1-50.png"), f"Levels 1-{half}: pegs {pegs[0]} -> {pegs[half-1]}, a new pattern every world (real level data)")
if len(L) > half:
    sheet(half + 1, len(L), os.path.join(out, "levels-51-100.png"), f"Levels {half+1}-{len(L)}: pegs {pegs[half]} -> {pegs[-1]} (real level data)")
