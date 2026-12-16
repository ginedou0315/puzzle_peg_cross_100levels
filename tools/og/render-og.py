# Render tools/og/og-image.html to public/og-image.png (1200x630). Needs: pip install playwright && playwright install chromium
import pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.goto((root / "tools/og/og-image.html").as_uri())
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(root / "public/og-image.png"))
    b.close()
print("wrote public/og-image.png")
