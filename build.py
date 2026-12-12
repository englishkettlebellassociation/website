"""Builds the Grassroots Kettlebell League website into _site/.

Pages are in src/pages (the words) and content/ (photos and news). GitHub runs this automatically
whenever something changes; see content/README.md for how to add photos and news.

Placeholders you can use in a page:
  {{photos:jerk}}                     a photo from content/photos/jerk, a different one on each visit
  {{photos:jerk|hero}}                the same, with a style (hero, card-photo)
  {{photos:jerk/Ed.jpg}}              always that photo
  {{photo_credit}}                    the text in content/photos/credit.txt
  {{news:2}}                          the latest 2 news posts, as cards
  {{news}}                            every news post in full (the news page)
"""
import html, pathlib, re, shutil, sys
from datetime import date

ROOT = pathlib.Path(__file__).parent
SITE_URL = 'https://grassrootskettlebells.co.uk/'   # the site's address, used for the sitemap and search engines
NOT_IN_SITEMAP = {'enter.html'}                      # pages that only work from a link (enter.html?c=...)
SRC, CONTENT, OUT = ROOT / 'src', ROOT / 'content', ROOT / '_site'
PHOTO_DIR = CONTENT / 'photos'
NEWS_DIR = CONTENT / 'news'
NAV = [('index.html', 'Home'), ('competitions.html', 'Competitions'), ('results.html', 'Results'), ('news.html', 'News'),
('lifters.html', 'For lifters'), ('hosts.html', 'For hosts'), ('join.html', 'Join the league'), ('contact.html', 'Contact')]
IMG_EXT = {'.jpg', '.jpeg', '.png', '.webp'}
warnings = []


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-') or 'photo'


def esc(s):
    return html.escape(str(s), quote=True)


# ---------------------------------------------------------------- photos

def load_sets():
    """Each folder in content/photos is a set, e.g. "jerk" or "home". A page shows one photo from a set,
    and a different one from the same set each time someone visits, so the site stays fresh."""
    sets = {}
    if not PHOTO_DIR.exists():
        return sets
    for d in sorted(PHOTO_DIR.iterdir()):
        if d.is_dir() and not d.name.startswith('.'):
            files = sorted([f for f in d.iterdir() if f.suffix.lower() in IMG_EXT], key=lambda f: f.name.lower())
            sets[d.name.lower()] = {'name': d.name, 'slug': slug(d.name), 'photos': [{'src': f, 'slug': slug(f.stem)} for f in files]}
    return sets


def process_photos(sets):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        sys.exit('Pillow is needed: pip install pillow')
    for st in sets.values():
        out = OUT / 'assets' / 'img' / 'photos' / st['slug']
        out.mkdir(parents=True, exist_ok=True)
        for p in st['photos']:
            im = ImageOps.exif_transpose(Image.open(p['src'])).convert('RGB')   # also drops location and camera data
            im.thumbnail((1400, 1400))
            im.save(out / f"{p['slug']}.jpg", quality=82, optimize=True, progressive=True)
            p['url'] = f"assets/img/photos/{st['slug']}/{p['slug']}.jpg"
            p['w'], p['h'] = im.size


def photo_slot(sets, ref, cls):
    """{{photos:set}} shows a photo from the set, picked at random on each visit. {{photos:set/file.jpg}} shows that photo."""
    name, _, file = ref.strip().partition('/')
    st = sets.get(name.strip().lower())
    if not st or not st['photos']:
        warnings.append(f'No photos in content/photos/{name.strip()}')
        return ''
    pool = st['photos']
    if file:
        pool = [p for p in pool if p['src'].name.lower() == file.strip().lower()]
        if not pool:
            warnings.append(f'Photo not found: content/photos/{ref}'); return ''
    first = pool[0]
    data = '' if len(pool) == 1 else ' data-rotate="' + esc(' '.join(p['url'] for p in pool)) + '"'
    return (f'<figure class="photo {esc(cls)}"{data}><img src="{first["url"]}" alt="" width="{first["w"]}" height="{first["h"]}" loading="lazy"></figure>')


# ---------------------------------------------------------------- news

def load_news(sets):
    try:
        import markdown
        md = lambda t: markdown.markdown(t, extensions=['extra'])
    except ImportError:
        md = lambda t: ''.join(f'<p>{esc(p)}</p>' for p in t.split('\n\n') if p.strip())
    posts = []
    if not NEWS_DIR.exists():
        return posts
    for f in NEWS_DIR.glob('*.md'):
        m = re.match(r'(\d{4})-(\d{2})-(\d{2})-?(.*)', f.stem)
        if not m:
            warnings.append(f'News file name should start with a date, like 2027-01-31-title.md: {f.name}')
            continue
        text = f.read_text(encoding='utf-8')
        meta = {}
        fm = re.match(r'---\s*\n(.*?)\n---\s*\n', text, re.S)
        if fm:
            for line in fm.group(1).splitlines():
                if ':' in line:
                    k, v = line.split(':', 1); meta[k.strip().lower()] = v.strip()
            text = text[fm.end():]
        d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        title = meta.get('title') or m.group(4).replace('-', ' ').capitalize()
        body = md(text.strip())
        first = re.sub(r'<[^>]+>', '', re.search(r'<p>(.*?)</p>', body, re.S).group(1)) if '<p>' in body else ''
        photo = photo_slot(sets, meta['photo'], 'news-photo') if meta.get('photo') else ''
        posts.append({'date': d, 'title': title, 'body': body, 'summary': first, 'photo': photo, 'slug': f"{d.isoformat()}-{slug(title)}"})
    posts.sort(key=lambda p: p['date'], reverse=True)
    return posts


def nice_date(d):
    return f'{d.day} {d.strftime("%B %Y")}'


def news_cards(posts, n):
    if not posts:
        return ''
    cards = ''.join(f'<li class="card news-card"><p class="news-date">{nice_date(p["date"])}</p><h3><a href="news.html#{p["slug"]}">{esc(p["title"])}</a></h3>'
                    f'<p>{esc(p["summary"][:220])}{"…" if len(p["summary"]) > 220 else ""}</p></li>' for p in posts[:n])
    return f'<ul class="news-cards">{cards}</ul>'


def news_full(posts):
    if not posts:
        return '<p>News will appear here.</p>'
    return '\n'.join(f'<article class="post" id="{p["slug"]}"><p class="news-date">{nice_date(p["date"])}</p><h2>{esc(p["title"])}</h2>'
                     f'{p["photo"]}<div class="post-body">{p["body"]}</div></article>' for p in posts)


# ---------------------------------------------------------------- pages

def build():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SRC / 'assets', OUT / 'assets')
    sets = load_sets()
    process_photos(sets)
    posts = load_news(sets)
    credit_file = PHOTO_DIR / 'credit.txt'
    credit = esc(credit_file.read_text(encoding='utf-8').strip()) if credit_file.exists() else ''
    head = (SRC / 'partials' / 'head.html').read_text(encoding='utf-8')
    foot = (SRC / 'partials' / 'foot.html').read_text(encoding='utf-8')
    nav = '\n'.join(f'        <li><a href="{h}">{n}</a></li>' for h, n in NAV)
    count, pages = 0, []
    for f in sorted((SRC / 'pages').glob('*.html')):
        t = f.read_text(encoding='utf-8')
        m = re.match(r'<!--\s*title:(.*?)\n\s*desc:(.*?)\n(?:\s*scripts:(.*?)\n)?\s*-->\n', t, re.S)
        if not m:
            warnings.append(f'{f.name}: missing the title/desc comment at the top'); continue
        title, desc, scripts = m.group(1).strip(), m.group(2).strip(), (m.group(3) or '').split()
        body = t[m.end():]
        body = re.sub(r'\{\{photos:([^}|]+)(?:\|([^}]*))?\}\}', lambda x: photo_slot(sets, x.group(1), x.group(2) or ''), body)
        body = body.replace('{{photo_credit}}', credit)
        body = re.sub(r'\{\{news:(\d+)\}\}', lambda x: news_cards(posts, int(x.group(1))), body)
        body = body.replace('{{news}}', news_full(posts))
        sc = '\n'.join(f'<script src="assets/js/{s}"></script>' for s in scripts)
        canonical = SITE_URL + ('' if f.name == 'index.html' else f.name)
        page = head.replace('{title}', esc(title)).replace('{desc}', esc(desc)).replace('{canonical}', canonical).replace('{nav}', nav) + body + foot.replace('{scripts}', sc)
        if f.name not in NOT_IN_SITEMAP:
            pages.append(canonical)
        (OUT / f.name).write_text(page, encoding='utf-8')
        count += 1
    (OUT / '.nojekyll').write_text('')
    # A sitemap and robots.txt, so search engines find every page (submit sitemap.xml in Google Search Console)
    today = date.today().isoformat()
    (OUT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'  <url><loc>{u}</loc><lastmod>{today}</lastmod></url>\n' for u in pages) + '</urlset>\n', encoding='utf-8')
    (OUT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n', encoding='utf-8')
    for w in warnings:
        print('WARNING:', w)
    print(f'Built {count} pages, {sum(len(st["photos"]) for st in sets.values())} photos in {len(sets)} sets, {len(posts)} news posts into {OUT}')


if __name__ == '__main__':
    build()
