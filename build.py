#!/usr/bin/env python3
"""Build the EKA website.

Pages live in src/pages/ as HTML fragments with a short header block:

    ---
    title: Membership
    lede: One-sentence introduction shown under the page title.
    description: Text for search engines.
    section: membership
    ---
    <section class="section">...</section>

site.json holds the menu and section structure. This script wraps every page in the
shared header, menu and footer and writes the finished site to _site/.
GitHub Actions runs it on every push, so you only need to run it yourself to preview:

    python3 build.py
    python3 -m http.server -d _site 8000     # then open http://localhost:8000
"""
import html
import json
import re
import pathlib
import shutil

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / "src"
CONTENT = ROOT / "content"   # everything routine editors touch: spreadsheets, documents, photos
OUT = ROOT / "_site"
SITE = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
SHOW_UPCOMING = SITE.get("show_upcoming", False)
SECTIONS = [s for s in SITE["sections"] if SHOW_UPCOMING or not s.get("upcoming")]

e = html.escape


def read_page(path):
    text = path.read_text(encoding="utf-8")
    meta = {}
    if text.startswith("---"):
        head, body = text[3:].split("\n---", 1)
        for line in head.strip().splitlines():
            key, _, value = line.partition(":")
            meta[key.strip()] = value.strip()
        text = body.lstrip("\n")
    return meta, text


def child_list(section):
    """Ruled list of a section's pages, used on section pages via {{children}}."""
    items = []
    for c in section.get("children", []):
        if c.get("upcoming") and not SHOW_UPCOMING:
            continue
        if c.get("upcoming"):
            title = f'<h3>{e(c["title"])}</h3>'
            status = '<span class="status">Coming soon</span>'
        else:
            title = f'<h3><a href="{c["href"]}">{e(c["title"])}</a></h3>'
            status = ""
        items.append(f'<li>{title}<p>{e(c.get("summary", ""))}</p>{status}</li>')
    return '<ul class="index-list">\n' + "\n".join(items) + "\n</ul>"


def nav_html(current_href, current_section):
    out = []
    for s in SECTIONS:
        cls = ' class="is-active"' if s["id"] == current_section else ""
        cur = ' aria-current="page"' if s["href"] == current_href else ""
        soon = ' <span class="soon">Coming soon</span>' if s.get("upcoming") else ""
        sub = []
        for c in s.get("children", []):
            if c.get("upcoming"):
                if SHOW_UPCOMING:
                    sub.append(f'<li><span class="nav-soon">{e(c["title"])} <span class="soon">Coming soon</span></span></li>')
                continue
            ccur = ' aria-current="page"' if c["href"] == current_href else ""
            sub.append(f'<li><a href="{c["href"]}"{ccur}>{e(c["title"])}</a></li>')
        subhtml = f'\n            <ul class="nav-sub">{"".join(sub)}</ul>' if sub else ""
        out.append(f'          <li{cls}><a href="{s["href"]}"{cur}>{e(s["title"])}{soon}</a>{subhtml}</li>')
    return "\n".join(out)


def subnav_html(section, current_href):
    live = [c for c in section.get("children", []) if not c.get("upcoming")]
    if not live:
        return ""
    links = [(section["href"], section.get("overview_title") or (f'{section["title"]} overview' if section["id"] != "about" else "About the EKA"))]
    links += [(c["href"], c["title"]) for c in live]
    items = "".join(
        f'<li><a href="{h}"{" aria-current=\"page\"" if h == current_href else ""}>{e(t)}</a></li>'
        for h, t in links
    )
    return f'''    <nav class="subnav" aria-label="{e(section["title"])}">
      <div class="wrap"><ul>{items}</ul></div>
    </nav>
'''


SITE_URL = SITE.get("site_url", "").rstrip("/")


def page_url(href):
    """The one official address for a page: the home page is the bare domain, not /index.html."""
    return SITE_URL + "/" + ("" if href == "index.html" else href)


def head_extra(href):
    """Tell search engines which address is the real one, and keep the 404 page out of results."""
    if href == "404.html":
        return '  <meta name="robots" content="noindex">'
    return f'  <link rel="canonical" href="{page_url(href)}">' if SITE_URL else ""


def protected_email(addr, label="Show email address"):
    """An email link that bots can't read: the address is put together only when someone clicks it.
    In a page, write {{email:name@example.com}} or {{email:name@example.com|link text}}."""
    user, _, domain = addr.strip().partition("@")
    return f'<a href="contact.html" data-u="{e(user)}" data-d="{e(domain)}" rel="nofollow">{e(label)}</a>'


def render(href, meta, body):
    section_id = meta.get("section", "")
    section = next((s for s in SITE["sections"] if s["id"] == section_id), None)
    # {{include:name}} inserts src/partials/name.html, e.g. the competition entry form shared by every entry page
    body = re.sub(r"\{\{include:([\w-]+)\}\}", lambda m: (SRC / "partials" / f"{m.group(1)}.html").read_text(encoding="utf-8"), body)
    body = re.sub(r"\{\{photos:([\w-]+)(?:\|(\w+))?\}\}", lambda m: photo_figure(m.group(1), m.group(2) or "portrait"), body)
    body = re.sub(r"\{\{email:([^}|]+)(?:\|([^}]*))?\}\}", lambda m: protected_email(m.group(1), m.group(2) or "Show email address"), body)
    body = body.replace("{{calendar_csv}}", SITE.get("calendar_sheet_csv", ""))
    if "{{athletes" in body:
        slim = [{"name": a["name"], "slug": a["slug"], "certs": a["certs"]} for a in ATHLETES]
        body = body.replace("{{athletes_json}}", json.dumps(slim, ensure_ascii=False).replace("</", "<\\/"))
        body = body.replace("{{athletes_cards}}", athlete_cards())
        body = body.replace("{{athletes_count}}", str(len(ATHLETES)))
    if "{{entry_event_json}}" in body:   # an entry page's own row in the calendar (matched by its page name)
        own = next((ev for ev in load_calendar() if href in (ev["ekaPay"], ev["link"])), None)
        body = body.replace("{{entry_event_json}}", json.dumps(own, ensure_ascii=False).replace("</", "<\\/"))
    if "{{calendar_json}}" in body:
        body = body.replace("{{calendar_json}}", json.dumps(load_calendar(), ensure_ascii=False).replace("</", "<\\/"))
    if "{{targets_json}}" in body:
        rows = load_targets()
        keys = ["f", "s", "a", "l", "e", "b", "w", "u", "n"]
        lookup = {k: [] for k in keys}
        index = {k: {} for k in keys}
        packed = []
        for r in rows:
            item = []
            for k in keys:
                v = r[k]
                if v not in index[k]:
                    index[k][v] = len(lookup[k]); lookup[k].append(v)
                item.append(index[k][v])
            item.append(r["t"])
            packed.append(item)
        data = {"k": keys, "v": lookup, "r": packed}
        body = body.replace("{{targets_json}}", json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/"))
    if "{{ranks_json}}" in body:
        body = body.replace("{{ranks_json}}", json.dumps(load_ranks(), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/"))
    if "{{clubs" in body:
        clubs = load_clubs()
        body = body.replace("{{clubs_json}}", json.dumps(clubs, ensure_ascii=False).replace("</", "<\\/"))
        body = body.replace("{{clubs_list}}", club_cards(clubs))
        body = body.replace("{{clubs_count}}", str(len(clubs)))
    if section and "{{children}}" in body:
        body = body.replace("{{children}}", child_list(section))

    is_home = meta.get("layout") == "home"
    title = "English Kettlebell Association" if is_home else f'{meta["title"]} | English Kettlebell Association'
    head = ""
    if not is_home:
        lede = f'\n        <p>{meta["lede"]}</p>' if meta.get("lede") else ""
        head = f'''    <header class="page-head">
      <div class="wrap">
        <h1>{e(meta["title"])}</h1>{lede}
      </div>
    </header>
'''
    sub = subnav_html(section, href) if section else ""

    footer_links = "\n".join(
        f'          <li><a href="{s["href"]}">{e(s["title"])}</a></li>' for s in SECTIONS if not s.get("upcoming")
    )

    return f'''<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{e(title)}</title>
  <meta name="google-site-verification" content="7sBmbyAP_0UXdQGi2bc2g3AXxcszT0C58m7RP-GwuXo">
  <meta name="description" content="{e(meta.get("description", ""))}">
{head_extra(href)}
  <link rel="icon" href="favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="apple-touch-icon.png">
  <link rel="preload" href="assets/fonts/public-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/css/site.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="./">
        <img src="assets/img/eka-logo.png" alt="" width="56" height="56">
        <span>English Kettlebell Association</span>
      </a>
      <nav class="site-nav" id="site-nav" aria-label="Main">
        <ul class="nav-top">
{nav_html(href, section_id)}
        </ul>
      </nav>
      <div class="header-actions">
        <a class="btn btn-primary btn-small" href="membership.html">Join</a>
        <button class="nav-toggle" aria-expanded="false" aria-controls="site-nav">Menu</button>
      </div>
    </div>
  </header>

  <main id="main">
{head}{sub}{body}
  </main>

  <footer class="site-footer">
    <div class="wrap">
      <div>
        <h2>English Kettlebell Association</h2>
        <p>The national governing body for kettlebell sport in England, recognised by the IKMF, IUKL and WKSF.</p>
        <p><a href="contact.html">Contact us</a></p>
      </div>
      <div>
        <h2>Sections</h2>
        <ul>
{footer_links}
          <li><a href="terms.html">Terms and refunds</a></li>
          <li><a href="privacy.html">Privacy notice</a></li>
        </ul>
      </div>
      <div>
        <h2>Kettlebell sport</h2>
        <ul>
          <li><a href="https://www.ikmf-world.com/">IKMF</a></li>
          <li><a href="https://giri-iukl.com/">IUKL</a></li>
          <li><a href="https://wksf.site/">WKSF</a></li>
          <li><a href="https://www.facebook.com/GrassrootsKettlebells">Grassroots League</a></li>
          <li><a href="https://www.facebook.com/groups/TOKCC/">Online Kettlebell Challenge Cup</a></li>
          <li><a href="https://wolverson-fitness.co.uk/">Wolverson Fitness</a></li>
        </ul>
      </div>
      <div>
        <h2>Follow us</h2>
        <ul>
          <li><a href="https://www.facebook.com/EnglishKettlebellAssociation">Facebook</a></li>
          <li><a href="https://www.instagram.com/englishkettlebells/">Instagram</a></li>
        </ul>
      </div>
    </div>
    <div class="wrap"><p class="small">&copy; <span id="yr">2026</span> English Kettlebell Association. This is the EKA’s only official website.<br>Most photos by Del Wilson Photography, used with thanks.</p></div>
  </footer>

  <script>
    (function () {{
      var btn = document.querySelector('.nav-toggle');
      var nav = document.getElementById('site-nav');
      btn.addEventListener('click', function () {{
        var open = nav.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? 'Close' : 'Menu';
        document.body.classList.toggle('menu-open', open);
      }});
      document.getElementById('yr').textContent = new Date().getFullYear();
      // Open a question when someone follows a link straight to it (e.g. membership.html#licence)
      if (location.hash) {{ var q = document.getElementById(location.hash.slice(1)); if (q && q.tagName === 'DETAILS') q.open = true; }}
      // Photo rotators: show a different photo from each set on every visit
      document.querySelectorAll('[data-rotate]').forEach(function (fig) {{
        try {{
          var set = JSON.parse(fig.getAttribute('data-rotate'));
          var p = set[Math.floor(Math.random() * set.length)];
          var img = fig.querySelector('img');
          img.src = p.src; img.alt = p.alt; img.style.objectPosition = p.pos || '';
        }} catch (e) {{}}
      }});
      // Email addresses are built only when someone clicks, so bots reading the page can't collect them
      document.querySelectorAll('a[data-u]').forEach(function (a) {{
        a.addEventListener('click', function (ev) {{
          var addr = a.getAttribute('data-u') + '@' + a.getAttribute('data-d');
          if (!a.getAttribute('data-shown')) {{ ev.preventDefault(); a.setAttribute('data-shown', '1'); a.textContent = addr; }}
          a.href = 'mailto:' + addr;
        }});
      }});
      // On a phone, scroll the section tabs so the current page's tab is in view
      var tab = document.querySelector('.subnav [aria-current="page"]');
      if (tab) {{ var ul = tab.closest('ul'); ul.scrollLeft = tab.parentElement.offsetLeft - 16; }}
    }})();
  </script>
</body>
</html>
'''


def open_in_new_tab(page):
    """Documents (PDF, Word, Excel) and links to other websites open in a new tab,
    so the EKA site stays open behind them. Downloads are left alone."""
    def fix(m):
        tag = m.group(0)
        href = m.group(1)
        if "target=" in tag or " download" in tag:
            return tag
        is_doc = re.search(r"\.(pdf|docx?|xlsx?)($|[?#])", href, re.I)
        is_external = href.startswith("http") and not re.match(r"https?://(www\.)?englishkettlebellassociation\.(co\.uk|com)", href)
        if not (is_doc or is_external):
            return tag
        return tag[:-1] + ' target="_blank" rel="noopener">'
    page = re.sub(r'<a\s[^>]*href="([^"]+)"[^>]*>', fix, page)
    # tell screen-reader users the link opens a new tab
    return re.sub(r'(<a\s[^>]*target="_blank"[^>]*>)(.*?)(</a>)',
                  lambda m: m.group(1) + m.group(2) + ('' if 'new tab' in m.group(2) else '<span class="sr-only"> (opens in a new tab)</span>') + m.group(3),
                  page, flags=re.S)


UK_BOUNDS = (49.8, 60.9, -8.7, 1.8)   # lat min, lat max, lng min, lng max


def in_uk(lat, lng):
    return lat is not None and lng is not None and UK_BOUNDS[0] <= lat <= UK_BOUNDS[1] and UK_BOUNDS[2] <= lng <= UK_BOUNDS[3]


def geocode(postcode, town_only):
    """Look up a postcode with postcodes.io (free, no key). Town-only clubs get the centre of
    their postcode district (e.g. SO22), so a private or home venue isn't pinpointed."""
    import urllib.request, urllib.parse
    pc = re.sub(r"\s+", "", str(postcode)).upper()
    if len(pc) < 2:
        return None
    outcode = pc[:-3] if len(pc) > 4 else pc
    url = ("https://api.postcodes.io/outcodes/" + urllib.parse.quote(outcode)) if town_only \
        else ("https://api.postcodes.io/postcodes/" + urllib.parse.quote(pc))
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            res = json.load(r).get("result") or {}
        if res.get("latitude") is not None:
            return float(res["latitude"]), float(res["longitude"])
    except Exception as ex:
        print(f"  postcode lookup failed for {postcode}: {ex}")
    return None


def find_clubs_file():
    """content/clubs.xlsx, matched without worrying about capital letters (Clubs.xlsx, EKA_clubs.xlsx...)."""
    return find_sheet("club")


PHOTO_TYPES = (".jpg", ".jpeg", ".png", ".webp")
PHOTOS = {}   # set name -> list of {"src", "alt"}


def build_photos():
    """Every folder in content/photos is a photo set. Each photo is resized, turned the right way up and
    stripped of hidden details such as GPS location, then published. The file name becomes the
    description read out by screen readers, so name photos in plain words, e.g.
    'Hannah lifting for England at the IKMF Games.jpg'."""
    root = CONTENT / "photos"
    if not root.exists():
        return
    try:
        from PIL import Image, ImageOps
    except ImportError:
        import subprocess, sys
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "pillow"], check=False)
        from PIL import Image, ImageOps
    out_root = OUT / "assets" / "img" / "photos"
    for folder in sorted(p for p in root.iterdir() if p.is_dir()):
        items = []
        for f in sorted(folder.iterdir()):
            if f.suffix.lower() not in PHOTO_TYPES or f.name.startswith("."):
                continue
            slug = re.sub(r"[^a-z0-9]+", "-", f.stem.lower()).strip("-")[:80] or "photo"
            dest = out_root / folder.name.lower() / (slug + ".jpg")
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                with Image.open(f) as im:
                    im = ImageOps.exif_transpose(im).convert("RGB")
                    im.thumbnail((1400, 1400), Image.LANCZOS)
                    im.save(dest, "JPEG", quality=80, optimize=True, progressive=True)   # saved without EXIF/GPS data
            except Exception as ex:
                print(f"  photo skipped, couldn't open {folder.name}/{f.name}: {ex}")
                continue
            alt = f.stem if " " in f.stem else re.sub(r"[-_]+", " ", f.stem)   # "hannah-at-games" -> "hannah at games"
            alt = re.sub(r"\s+", " ", alt).strip()
            items.append({"src": f"assets/img/photos/{folder.name.lower()}/{slug}.jpg", "alt": alt})
        PHOTOS[folder.name.lower()] = items
        print(f"Photos: {len(items)} in '{folder.name}'")


POSTERS = {}   # lower-case file name (with and without extension) -> published path


def build_posters():
    """Event posters in content/posters are resized and published at assets/img/posters/.
    Put the poster's file name in the calendar's Poster column to show it on the event."""
    root = CONTENT / "posters"
    if not root.exists():
        return
    from PIL import Image, ImageOps
    out = OUT / "assets" / "img" / "posters"
    out.mkdir(parents=True, exist_ok=True)
    for f in sorted(root.iterdir()):
        if f.suffix.lower() not in PHOTO_TYPES or f.name.startswith("."):
            continue
        slug = re.sub(r"[^a-z0-9]+", "-", f.stem.lower()).strip("-")[:80] or "poster"
        try:
            with Image.open(f) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((1600, 1600), Image.LANCZOS)
                im.save(out / (slug + ".jpg"), "JPEG", quality=85, optimize=True, progressive=True)
        except Exception as ex:
            print(f"  poster skipped, couldn't open {f.name}: {ex}")
            continue
        POSTERS[f.name.lower()] = POSTERS[f.stem.lower()] = f"assets/img/posters/{slug}.jpg"
    print(f"Posters: {len(POSTERS) // 2}")


def poster_for(v):
    """The Poster column: a file in content/posters, or a full web address of an image."""
    if not v:
        return None
    v = str(v).strip()
    if re.match(r"^https://", v, re.I):
        return v
    hit = POSTERS.get(v.lower())
    if not hit:
        print(f"  WARNING: poster '{v}' is not in content/posters - federation logo shown instead")
    return hit


ATHLETES = []   # filled by build_certificates()

# Words that mark a rank certificate (in the file name, or a subfolder such as "Ranks")
RANK_WORDS = re.compile(r"\brank|\bmswc\b|\bmsic\b|\bmsec\b|\bcms\b|\bms\b|master of sport|candidate", re.I)


def cert_kind(rel_path):
    """'record', 'rank' or '' for a certificate, from its subfolder and file name."""
    text = " ".join(rel_path.parts)
    if re.search(r"record", text, re.I):
        return "record"
    if RANK_WORDS.search(text):
        return "rank"
    return ""


BADGES = {
    # a rosette for ranks; a trophy for records (both drawn here, no images needed)
    "rank": ('Ranked', '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M15 27 9 44l7-3 4 6 5-17zM33 27l6 17-7-3-4 6-5-17z" fill="#c8102e"/>'
             '<circle cx="24" cy="19" r="15" fill="#0c3b5e"/><circle cx="24" cy="19" r="10.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="2 2.2"/>'
             '<path d="m24 12 2.1 4.4 4.8.6-3.5 3.3.9 4.7L24 22.7 19.7 25l.9-4.7-3.5-3.3 4.8-.6z" fill="#fff"/></svg>'),
    "record": ('Record holder', '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 7h20v10c0 7-4.5 12-10 12S14 24 14 17z" fill="#c9971c"/>'
               '<path d="M14 10H7c0 7 3 10 8 10.5M34 10h7c0 7-3 10-8 10.5" fill="none" stroke="#c9971c" stroke-width="3" stroke-linecap="round"/>'
               '<path d="M21 28h6v6h-6z" fill="#a87a10"/><rect x="15" y="34" width="18" height="6" rx="1.5" fill="#0c3b5e"/>'
               '<path d="m24 11 1.6 3.3 3.6.5-2.6 2.5.6 3.6L24 19.2l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#fff"/></svg>'),
}
FEDS = ("IKMF", "IUKL", "WKSF")


def build_certificates():
    """Every folder in content/certificates is one athlete, named after the folder
    (e.g. content/certificates/Simon Tarrant). Every image in it is a certificate; its file name is
    the caption, e.g. 'WKSF World Record, one arm snatch 30, 2025.jpg'. Start a file name with a
    number ('1 ...', '2 ...') to set the order; the number isn't shown.
    Optional extras in the folder: a photo of the athlete named 'photo.jpg' (or 'profile.jpg'),
    and 'about.txt' with one short line such as their club."""
    root = CONTENT / "certificates"
    if not root.exists():
        return
    from PIL import Image, ImageOps
    out_root = OUT / "assets" / "img" / "certificates"
    for folder in sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith(".")):
        name = re.sub(r"\s+", " ", folder.name.replace("_", " ")).strip()
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "athlete"
        certs, photo, about = [], None, ""
        files = sorted((f for f in folder.rglob("*") if f.is_file() and not any(p.startswith(".") for p in f.relative_to(folder).parts)),
                       key=lambda f: [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", str(f.relative_to(folder)))])
        for f in files:
            if f.name.startswith((".", "~$")):
                continue
            if f.name.lower() == "about.txt":
                about = f.read_text(encoding="utf-8", errors="ignore").strip().splitlines()[0][:140] if f.stat().st_size else ""
                continue
            if f.suffix.lower() not in PHOTO_TYPES:
                continue
            is_photo = f.stem.lower() in ("photo", "profile", "headshot")
            rel = f.relative_to(folder).with_suffix("")
            fslug = re.sub(r"[^a-z0-9]+", "-", str(rel).lower()).strip("-")[:80] or "certificate"
            dest = out_root / slug / (fslug + ".jpg")
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                with Image.open(f) as im:
                    im = ImageOps.exif_transpose(im).convert("RGB")
                    if is_photo:
                        im = ImageOps.fit(im, (320, 320), Image.LANCZOS, centering=(0.5, 0.35))
                    else:
                        im.thumbnail((1800, 1800), Image.LANCZOS)   # big enough to read the small print
                    im.save(dest, "JPEG", quality=82, optimize=True, progressive=True)
                    w, h = im.size
            except Exception as ex:
                print(f"  certificate skipped, couldn't open {folder.name}/{f.name}: {ex}")
                continue
            src = f"assets/img/certificates/{slug}/{fslug}.jpg"
            if is_photo:
                photo = src
                continue
            caption = re.sub(r"^\s*\d+\s*[-_.)]?\s*", "", f.stem)          # drop an ordering number
            caption = caption if " " in caption else re.sub(r"[-_]+", " ", caption)
            caption = re.sub(r"\s+", " ", caption).strip()
            up = caption.upper()
            certs.append({"src": src, "w": w, "h": h, "caption": caption, "kind": cert_kind(rel),
                          "fed": next((x for x in FEDS if x in up), ""),
                          "record": "World record" if "WORLD RECORD" in up else ("European record" if "EUROPEAN RECORD" in up else "")})
        if not certs:
            print(f"  athlete '{name}' has no certificates yet - not shown")
            continue
        parts = name.split()
        ATHLETES.append({"name": name, "slug": slug, "photo": photo, "about": about, "certs": certs,
                         "feds": [x for x in FEDS if any(c["fed"] == x for c in certs)],
                         "records": sorted({c["record"] for c in certs if c["record"]}),
                         "kinds": [k for k in ("rank", "record") if any(c["kind"] == k for c in certs)],
                         "sort": (parts[-1].lower(), name.lower())})
    ATHLETES.sort(key=lambda a: a["sort"])
    print(f"Certificates: {len(ATHLETES)} athletes, {sum(len(a['certs']) for a in ATHLETES)} certificates")


def athlete_cards():
    """The athlete grid: each lifter's name with a rank and/or record badge (initials if neither).
    Written into the page so it works without JavaScript and search engines see it."""
    out = []
    for i, a in enumerate(ATHLETES):
        if a["kinds"]:
            face = '<span class="ath-badges">' + "".join(
                f'<span class="ath-badge ath-badge-{k}" title="{BADGES[k][0]}">{BADGES[k][1]}<span class="sr-only">{BADGES[k][0]}</span></span>'
                for k in a["kinds"]) + '</span>'
        else:
            initials = "".join(w[0] for w in a["name"].split()[:1] + a["name"].split()[-1:]).upper()
            face = f'<span class="ath-photo ath-initials" aria-hidden="true">{e(initials)}</span>'
        out.append(f'''<li class="ath" data-search="{e(a["name"].lower())}">
            <a class="ath-card" id="{a["slug"]}" href="{a["certs"][0]["src"]}" data-i="{i}">
              <span class="ath-name">{e(a["name"])}</span>
              {face}
            </a>
          </li>''')
    key = ('<p class="ath-key">' + " ".join(f'<span class="ath-key-item"><span class="ath-badge ath-badge-{k}">{BADGES[k][1]}</span>'
           f'{"Holds an official rank" if k == "rank" else "Holds a European or World record"}</span>' for k in ("rank", "record")) + '</p>')
    return key + '\n        <ul class="ath-grid" id="ath-grid">\n' + "\n".join(out) + "\n        </ul>"


def photo_figure(name, shape):
    """HTML for a rotating photo from one set; a different photo is picked on each visit."""
    items = PHOTOS.get(name.lower(), [])
    if not items:
        print(f"  WARNING: no photos in content/photos/{name} - photo left out")
        return ""
    data = html.escape(json.dumps(items, ensure_ascii=False), quote=True)
    first = items[0]
    return (f'<figure class="rotator {shape}" data-rotate="{data}">\n'
            f'          <img src="{first["src"]}" alt="{e(first["alt"])}" loading="lazy">\n'
            f'        </figure>')


def find_sheet(word):
    """The first spreadsheet in content/ (or the old data/ folder) whose name contains `word`."""
    for folder in (CONTENT, ROOT / "data"):
        if folder.exists():
            for p in sorted(folder.glob("*.xlsx")):
                if word in p.name.lower() and not p.name.startswith("~$"):
                    return p
    return None


def load_clubs():
    """Read the clubs spreadsheet and return the clubs to show on the website."""
    path = find_clubs_file()
    if not path:
        print("WARNING: no clubs spreadsheet found in content/ - the Clubs page will be empty")
        return []
    try:
        from openpyxl import load_workbook
    except ImportError:
        import subprocess, sys
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "openpyxl"], check=False)
        from openpyxl import load_workbook
    wb = load_workbook(path, data_only=True)
    ws = next((s for s in wb.worksheets if s.title.strip().lower() == "clubs"), wb.worksheets[0])
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h).strip().lower() if h else "" for h in rows[0]]

    def num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    clubs = []
    for r in rows[1:]:
        rec = {h: (None if v is None or str(v).strip().upper() in ("", "TBC") else (v.strip() if isinstance(v, str) else v))
               for h, v in zip(head, r)}
        name = rec.get("club name")
        if not name or str(rec.get("show on website") or "").strip().lower() not in ("yes", "y", "true"):
            continue
        town_only = str(rec.get("map location") or "").strip().lower() != "exact"
        lat, lng = None, None
        if rec.get("postcode"):
            found = geocode(rec["postcode"], town_only)
            if found:
                lat, lng = found
        if lat is None:
            lat, lng = num(rec.get("latitude")), num(rec.get("longitude"))
            if lat is not None and lng is not None and not in_uk(lat, lng) and in_uk(lat, -lng):
                print(f"  {name}: longitude {lng} looks like it is missing a minus sign - using {-lng}")
                lng = -lng
            if not in_uk(lat, lng):
                if lat is not None or lng is not None:
                    print(f"  {name}: location {lat}, {lng} is outside the UK - not shown on the map")
                lat, lng = None, None
        if lat is None:
            print(f"  {name}: no map location (add a postcode, or latitude and longitude)")
        clubs.append({
            "name": str(name),
            "town": rec.get("town or city"), "county": rec.get("county"),
            "venue": None if town_only else rec.get("venue / address"),
            "postcode": None if town_only else (str(rec["postcode"]).upper() if rec.get("postcode") else None),
            "lat": lat, "lng": lng,
            "website": rec.get("website"), "email": rec.get("email"), "social": rec.get("facebook / instagram"),
            "coaches": rec.get("coaches"), "summary": rec.get("summary of offering"),
            "sessions": rec.get("session times"), "juniors": rec.get("juniors welcome"),
        })
    clubs.sort(key=lambda c: c["name"].lower())
    print(f"Clubs: {len(clubs)} listed from {path.name}, {sum(c['lat'] is not None for c in clubs)} on the map")
    return clubs


def club_cards(clubs):
    out = []
    for i, c in enumerate(clubs):
        # build "venue, town, county, postcode" without repeating anything already in the venue text
        parts = []
        for x in (c["venue"], c["town"], c["county"], c["postcode"]):
            if not x:
                continue
            for bit in str(x).split(","):
                bit = bit.strip()
                if bit and bit.lower() not in ("united kingdom", "uk", "england") and \
                        bit.lower() not in [p.lower() for p in parts]:
                    parts.append(bit)
        place = ", ".join(parts)
        rows = []
        if c["coaches"]: rows.append(f'<p class="club-meta"><strong>Coaches:</strong> {e(str(c["coaches"]))}</p>')
        if c["sessions"]: rows.append(f'<p class="club-meta"><strong>Sessions:</strong> {e(str(c["sessions"]))}</p>')
        if str(c["juniors"] or "").lower() == "yes": rows.append('<p class="club-meta"><strong>Juniors welcome</strong></p>')
        links = []
        if c["website"]: links.append(f'<a href="{e(str(c["website"]))}">Website</a>')
        if c["email"]: links.append(protected_email(str(c["email"]), "Email"))
        if c["social"]: links.append(f'<a href="{e(str(c["social"]))}">Social media</a>')
        out.append(f'''<li class="club" id="club-{i}" data-i="{i}">
            <div class="club-head"><h3>{e(c["name"])}</h3><span class="club-distance" hidden></span></div>
            {f'<p class="club-place">{e(place)}</p>' if place else ''}
            {f'<p>{e(str(c["summary"]))}</p>' if c["summary"] else ''}
            {"".join(rows)}
            {f'<p class="club-links">{" · ".join(links)}</p>' if links else ''}
          </li>''')
    return '<ul class="club-list" id="club-list">\n' + "\n".join(out) + "\n</ul>"


def load_calendar():
    """Read the competition calendar spreadsheet (data/*calendar*.xlsx) into a list of events."""
    import datetime as dt
    path = find_sheet("calendar")
    if not path:
        print("WARNING: no calendar spreadsheet found in content/")
        return []
    try:
        from openpyxl import load_workbook
    except ImportError:
        import subprocess, sys
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "openpyxl"], check=False)
        from openpyxl import load_workbook
    wb = load_workbook(path, data_only=True)
    ws = next((s for s in wb.worksheets if s.title.strip().lower() == "calendar"), wb.worksheets[0])
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h or "").strip().lower() for h in rows[0]]

    def val(v):
        if v is None:
            return None
        if isinstance(v, (dt.datetime, dt.date)):
            return (v.date() if isinstance(v, dt.datetime) else v).isoformat()
        s = str(v).strip()
        return None if s == "" or s.upper() == "TBC" else s

    events = []
    for r in rows[1:]:
        rec = {h: val(v) for h, v in zip(head, r)}
        if not rec.get("event name") or str(rec.get("show on website") or "").lower() not in ("yes", "y", "true"):
            continue
        if not rec.get("start date"):
            print(f"  {rec['event name']}: no start date - not shown")
            continue
        events.append({
            "name": rec["event name"], "status": rec.get("status") or "Confirmed",
            "type": rec.get("type") or "Other international", "fed": rec.get("federation or series"),
            "start": rec["start date"], "end": rec.get("end date"),
            "venue": rec.get("venue"), "town": rec.get("town or city"), "country": rec.get("country"),
            "lifts": rec.get("lifts / events"), "fees": rec.get("entry fees (short summary)"),
            "timetable": rec.get("timetable"),
            "tbc": bool(re.search(r"follow|tbc|to be confirmed", str(rec.get("details") or ""), re.I)),
            "regOpen": rec.get("registration opens"), "regClose": rec.get("registration closes"),
            "track": (rec.get("selection track") or "TBC"), "qual": rec.get("qualification needed"),
            "ekaDeadline": rec.get("eka entry and payment deadline"), "ekaFee": rec.get("fee payable to the eka"),
            "ekaPay": rec.get("eka entry and payment link") or rec.get("eka payment link"), "link": rec.get("event link"),
            "poster": poster_for(rec.get("poster")),
        })
    events.sort(key=lambda e: e["start"])
    print(f"Calendar: {len(events)} events from {path.name}")
    return events


def bw_label(v):
    """Make bodyweight categories read the same way everywhere: 'Up to 74kg', 'Over 87kg', '70–77kg'."""
    s = re.sub(r"\s+", " ", str(v or "")).strip()
    m = re.match(r"^(?:\+|over|Over)\s*(\d+(?:\.\d+)?)\s*kg$", s)
    if m:
        return f"Over {m.group(1)}kg"
    m = re.match(r"^(?:Under|under|-)\s*(\d+(?:\.\d+)?)\s*kg$", s)
    if m:
        return f"Up to {m.group(1)}kg"
    m = re.match(r"^(\d+(?:\.\d+)?)\s*kg$", s)
    if m:
        return f"Up to {m.group(1)}kg"
    if s == "Absolute":
        return "Any bodyweight"
    return s


def load_targets():
    """Read the qualification targets spreadsheet into a compact list for the 'Find your target' tool.
    One row per federation / sex / category / lift / kettlebell / bodyweight."""
    import decimal
    path = find_sheet("target")
    if not path.exists():
        print("WARNING: qualification targets spreadsheet not found")
        return []
    try:
        from openpyxl import load_workbook
    except ImportError:
        import subprocess, sys
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "openpyxl"], check=False)
        from openpyxl import load_workbook
    ws = load_workbook(path, data_only=True)["All targets"]
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h or "").strip().lower() for h in rows[0]]
    out = []

    def rhu(x):
        return int(decimal.Decimal(str(x)).quantize(decimal.Decimal("1"), rounding=decimal.ROUND_HALF_UP))

    for r in rows[1:]:
        rec = dict(zip(head, r))
        if not rec.get("federation"):
            continue
        sexes = ["Male", "Female"] if "&" in str(rec.get("sex") or "") else [rec.get("sex")]
        ages = [a.strip() for a in str(rec.get("age group") or "").split(" / ") if a.strip()]
        if len(ages) > 1:
            ages = [a for a in ages if a != "Open"] or ages   # WKSF "Open" and "Elite" lead to the same targets
        lift = str(rec.get("lift") or "").strip()
        target = rec.get("target")
        for sex in sexes:
            for age in ages:
                factor, note = 1, ""
                m = re.search(r"\s*\((\d+)%\)$", age)
                if m:
                    factor = int(m.group(1)) / 100
                    age = age[:m.start()].strip()
                    note = f"{m.group(1)}% of the Veteran 2 target"
                t = None
                if target is not None:
                    if str(rec.get("unit") or "") == "minutes":
                        t = float(target)                  # time standards can be half minutes (7.5)
                        t = int(t) if t.is_integer() else t
                    else:
                        t = rhu(float(target) * factor) if factor != 1 else rhu(float(target))
                out.append({
                    "f": rec["federation"], "s": sex, "a": age, "l": lift, "e": rec.get("event type") or "",
                    "b": str(rec.get("kettlebell") or "").strip(),
                    "w": bw_label(rec.get("bodyweight")),
                    "t": t, "u": rec.get("unit") or "",
                    "n": "; ".join(x for x in (str(rec.get("basis") or "").strip(), note) if x),
                })
    print(f"Targets: {len(out)} combinations for the Find your target tool")
    return out


def load_ranks():
    """Read the EKA ranks spreadsheet (content/eka-ranks.xlsx) for the 'Find your ranks' tool.
    Only the inputs are read: National (Amateur) and National (Pro) points, the multipliers on 'Rank steps'
    and the 'Minimum kettlebells' table. The other ranks and the reps are worked out on the page."""
    path = find_sheet("rank")
    if not path:
        print("WARNING: EKA ranks spreadsheet not found")
        return {}
    from openpyxl import load_workbook
    wb = load_workbook(path, data_only=True)
    steps = {"regional": 0.8, "cms": 1.25, "ms": 1.5}
    for name, mult, *_ in wb["Rank steps"].iter_rows(min_row=2, values_only=True):
        n = str(name or "").strip().lower()
        if n in steps and isinstance(mult, (int, float)):
            steps[n] = float(mult)
    minkb = {}
    for r in wb["Minimum kettlebells"].iter_rows(min_row=2, values_only=True):
        if r[0] and "|" in str(r[0]):
            minkb[str(r[0])] = [int(v) if isinstance(v, (int, float)) else None for v in r[6:10]]
    rows = list(wb["All ranks"].iter_rows(values_only=True))
    head = [str(h or "").strip().lower() for h in rows[0]]
    col = {h: i for i, h in enumerate(head)}
    keys = ["lift", "sex", "age group", "pathway", "bodyweight", "kettlebell rule", "how national was set", "key"]
    lookup = {k: [] for k in keys}
    index = {k: {} for k in keys}
    packed = []
    for r in rows[1:]:
        nat = r[col["national (points)"]]
        if not r[col["lift"]] or not isinstance(nat, (int, float)):
            continue
        item = []
        for k in keys:
            v = str(r[col[k]] or "").strip()
            if v not in index[k]:
                index[k][v] = len(lookup[k]); lookup[k].append(v)
            item.append(index[k][v])
        packed.append(item + [int(round(nat))])
    print(f"Ranks: {len(packed)} lift / age group / pathway / bodyweight tables for the Find your ranks tool")
    return {"v": [lookup[k] for k in keys], "r": packed, "steps": steps, "minkb": minkb}


def coming_soon(section):
    return {"title": section["title"], "lede": section["summary"], "section": section["id"],
            "description": section["summary"]}, '''    <section class="section">
      <div class="wrap prose">
        <h2>Coming soon</h2>
        <p>We’re building this part of the site. Follow the EKA on Facebook or Instagram to hear when it goes live.</p>
        <p><a href="./">Back to the home page</a></p>
      </div>
    </section>
'''


RECORDS_KEEP = ("id", "lift", "g", "name", "score", "unit", "kb", "kb2", "dur", "ikmf", "rpm", "parts", "pent", "bw", "bwop",
                "age", "ag", "agl", "club", "coach", "comp", "info", "year", "set", "fed", "rules", "hc", "hcm", "rat", "ratby",
                "rank", "rankraw", "video", "vlabels", "yt", "table", "flags", "from", "fromlift", "alsoin", "alias", "added")


def build_records():
    """England records page: the English results from the kettlebellrecords results sheet.
    The workflow runs tools/build_records.py first (the same script kettlebellrecords.org uses), which reads the
    sheet's published CSV and writes records-data/results.json. If that didn't run or failed, the page loads
    kettlebellrecords.org's copy instead, so it is never empty."""
    src = ROOT / "records-data" / "results.json"
    if not src.exists():
        print("records: no records-data/results.json (the page will use kettlebellrecords.org's data)")
        return
    data = json.loads(src.read_text(encoding="utf-8"))
    eng = [{k: r[k] for k in RECORDS_KEEP if k in r} for r in data["results"] if str(r.get("nat", "")).startswith("UK - England")]
    out = OUT / "assets" / "data"
    out.mkdir(parents=True, exist_ok=True)
    (out / "records.json").write_text(json.dumps({"meta": data.get("meta", {}), "results": eng}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"records: {len(eng)} English results")


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SRC / "assets", OUT / "assets")
    for f in ("favicon.png", "apple-touch-icon.png", "CNAME", "googleb0145aa1e2ef999.html"):
        if (SRC / f).exists():
            shutil.copy(SRC / f, OUT / f)
    (OUT / ".nojekyll").touch()

    # Documents (PDFs etc.) in content/documents are published at assets/docs/<same name>
    docs = OUT / "assets" / "docs"
    docs.mkdir(parents=True, exist_ok=True)
    if (CONTENT / "documents").exists():
        for f in sorted((CONTENT / "documents").iterdir()):
            if f.is_file() and not f.name.startswith((".", "~$")):
                shutil.copy(f, docs / f.name)
    targets = find_sheet("target")
    if targets:
        shutil.copy(targets, docs / "eka-qualification-targets.xlsx")   # the download link on the Qualify page
    ranks = find_sheet("rank")
    if ranks:
        shutil.copy(ranks, docs / "eka-ranks.xlsx")   # the download link on the EKA ranks page
    build_photos()
    build_posters()
    build_certificates()
    build_records()

    built = set()
    for path in sorted((SRC / "pages").glob("*.html")):
        meta, body = read_page(path)
        (OUT / path.name).write_text(open_in_new_tab(render(path.name, meta, body)), encoding="utf-8")
        built.add(path.name)

    # Placeholder pages for upcoming top-level sections, only while show_upcoming is on
    if SHOW_UPCOMING:
        for s in SITE["sections"]:
            if s.get("upcoming") and s["href"] not in built:
                meta, body = coming_soon(s)
                (OUT / s["href"]).write_text(open_in_new_tab(render(s["href"], meta, body)), encoding="utf-8")
                built.add(s["href"])
    # Sitemap and robots.txt so search engines find every page at its official address
    if SITE_URL:
        urls = sorted((h for h in built if h != "404.html"), key=lambda h: (h != "index.html", h))
        (OUT / "sitemap.xml").write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join(f"  <url><loc>{page_url(h)}</loc></url>\n" for h in urls) + "</urlset>\n", encoding="utf-8")
        (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n", encoding="utf-8")
    print(f"Built {len(built)} pages into {OUT}")


if __name__ == "__main__":
    main()
