"""Render phone and desktop previews of the built site into previews/ (needs playwright)."""
import pathlib
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "_site"
OUT = ROOT / "previews"; OUT.mkdir(exist_ok=True)
SHOTS = [("Home", "index.html", False), ("Menu open", "index.html", True),
         ("Compete", "compete.html", False), ("Qualify", "qualification.html", False), ("Online", "online-qualification.html", False),
         ("Membership", "membership.html", False)]

def font(size):
    for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]:
        try: return ImageFont.truetype(f, size)
        except OSError: pass
    return ImageFont.load_default()

with sync_playwright() as p:
    b = p.chromium.launch()
    phone = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    tiles = []
    for label, page, menu in SHOTS:
        phone.goto((SITE / page).as_uri()); phone.wait_for_timeout(600)
        if menu: phone.click(".nav-toggle"); phone.wait_for_timeout(200)
        path = OUT / f"phone-{label.lower().replace(' ', '-')}.png"
        phone.screenshot(path=path)
        tiles.append((label, Image.open(path)))
    desk = b.new_page(viewport={"width": 1280, "height": 800})
    desk.goto((SITE / "index.html").as_uri()); desk.wait_for_timeout(600)
    desk.screenshot(path=OUT / "desktop-home.png")
    b.close()

# Contact sheet of phone screens, each in a simple device frame
w, h = 390, 844; pad, bez, top = 40, 14, 70
sheet = Image.new("RGB", (pad + len(tiles) * (w + 2 * bez + pad), top + h + 2 * bez + pad), "#e7ebef")
d = ImageDraw.Draw(sheet)
for i, (label, img) in enumerate(tiles):
    x = pad + i * (w + 2 * bez + pad)
    d.text((x + bez, 25), label, fill="#0c3b5e", font=font(24))
    d.rounded_rectangle([x, top, x + w + 2 * bez, top + h + 2 * bez], radius=46, fill="#1b1f24")
    screen = img.resize((w, h), Image.LANCZOS)
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, w, h], radius=34, fill=255)
    sheet.paste(screen, (x + bez, top + bez), m)
sheet.save(OUT / "phone-previews.png")
print("previews written to", OUT)
