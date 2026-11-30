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
    links = [(section["href"], f'{section["title"]} overview' if section["id"] != "about" else "About the EKA")]
    links += [(c["href"], c["title"]) for c in live]
    items = "".join(
        f'<li><a href="{h}"{" aria-current=\"page\"" if h == current_href else ""}>{e(t)}</a></li>'
        for h, t in links
    )
    return f'''    <nav class="subnav" aria-label="{e(section["title"])}">
      <div class="wrap"><ul>{items}</ul></div>
    </nav>
'''


def render(href, meta, body):
    section_id = meta.get("section", "")
    section = next((s for s in SITE["sections"] if s["id"] == section_id), None)
    if "{{calendar_json}}" in body:
        body = body.replace("{{calendar_json}}", json.dumps(load_calendar(), ensure_ascii=False).replace("</", "<\\/"))
    if "{{targets_json}}" in body:
        rows = load_targets()
        keys = ["f", "s", "a", "l", "b", "w", "u", "n"]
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
  <link rel="icon" href="favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="apple-touch-icon.png">
  <link rel="preload" href="assets/fonts/public-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/css/site.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="index.html">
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
        <p>Contact: <a href="mailto:ekadatamanagement@gmail.com">ekadatamanagement@gmail.com</a></p>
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
    """data/clubs.xlsx, matched without worrying about capital letters (Clubs.xlsx, EKA_clubs.xlsx...)."""
    folder = ROOT / "data"
    if not folder.exists():
        return None
    for p in sorted(folder.iterdir()):
        if p.suffix.lower() == ".xlsx" and "club" in p.name.lower() and not p.name.startswith("~$"):
            return p
    return None


def load_clubs():
    """Read the clubs spreadsheet and return the clubs to show on the website."""
    path = find_clubs_file()
    if not path:
        print("WARNING: no clubs spreadsheet found in data/ - the Clubs page will be empty")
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
        if c["email"]: links.append(f'<a href="mailto:{e(str(c["email"]))}">{e(str(c["email"]))}</a>')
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
    folder = ROOT / "data"
    path = next((p for p in sorted(folder.glob("*.xlsx")) if "calendar" in p.name.lower() and not p.name.startswith("~$")), None) if folder.exists() else None
    if not path:
        print("WARNING: no calendar spreadsheet found in data/")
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
            "regOpen": rec.get("registration opens"), "regClose": rec.get("registration closes"),
            "track": (rec.get("selection track") or "TBC"), "qual": rec.get("qualification needed"),
            "ekaDeadline": rec.get("eka entry and payment deadline"), "ekaFee": rec.get("fee payable to the eka"),
            "ekaPay": rec.get("eka entry and payment link") or rec.get("eka payment link"), "link": rec.get("event link"),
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
    path = SRC / "assets" / "docs" / "eka-qualification-targets-2026.xlsx"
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
        if rec.get("event type"):
            lift = f'{lift} ({rec["event type"]})'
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
                    "f": rec["federation"], "s": sex, "a": age, "l": lift,
                    "b": str(rec.get("kettlebell") or "").strip(),
                    "w": bw_label(rec.get("bodyweight")),
                    "t": t, "u": rec.get("unit") or "",
                    "n": "; ".join(x for x in (str(rec.get("basis") or "").strip(), note) if x),
                })
    print(f"Targets: {len(out)} combinations for the Find your target tool")
    return out


def coming_soon(section):
    return {"title": section["title"], "lede": section["summary"], "section": section["id"],
            "description": section["summary"]}, '''    <section class="section">
      <div class="wrap prose">
        <h2>Coming soon</h2>
        <p>We’re building this part of the site. Follow the EKA on Facebook or Instagram to hear when it goes live.</p>
        <p><a href="index.html">Back to the home page</a></p>
      </div>
    </section>
'''


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SRC / "assets", OUT / "assets")
    for f in ("favicon.png", "apple-touch-icon.png", "CNAME", "googleb0145aa1e2ef999.html"):
        if (SRC / f).exists():
            shutil.copy(SRC / f, OUT / f)
    (OUT / ".nojekyll").touch()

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
    print(f"Built {len(built)} pages into {OUT}")


if __name__ == "__main__":
    main()
