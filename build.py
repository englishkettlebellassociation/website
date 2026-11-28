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
        <h2>Follow us</h2>
        <ul>
          <li><a href="https://www.facebook.com/EnglishKettlebellAssociation">Facebook</a></li>
          <li><a href="https://www.instagram.com/englishkettlebells/">Instagram</a></li>
        </ul>
      </div>
    </div>
    <div class="wrap"><p class="small">&copy; <span id="yr">2026</span> English Kettlebell Association. This is the EKA’s only official website.</p></div>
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
    for f in ("favicon.png", "apple-touch-icon.png", "CNAME"):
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
