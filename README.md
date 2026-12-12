# English Kettlebell Association website

> **Routine updates (clubs, calendar, qualification targets, documents, photos) all happen in the
> [`content`](content/) folder.** See the guide in that folder. Everything else is the website's code.

Hosted free on GitHub Pages. Every push to `main` rebuilds and republishes the site
automatically (see `.github/workflows/deploy.yml`), so committee members can edit pages
in GitHub's web editor without installing anything.

## How it's organised

| Path | What it is |
|---|---|
| `site.json` | The menu and section structure. Add a section or page here. |
| `src/pages/*.html` | Page content. Each starts with a short `---` block (title, lede, section). |
| `src/assets/` | Stylesheet and images |
| `build.py` | Wraps every page in the shared header, menu and footer, writes `_site/` |
| `tools/previews.py` | Renders phone and desktop screenshots into `previews/` |

The header, menu, section tabs and footer are generated, so they never need editing page by page.

## Adding a page

1. Add an entry to the right section's `children` in `site.json`
   (set `"upcoming": true` to list it as "Coming soon" before it exists).
2. Create `src/pages/<name>.html` with the `---` block, using `section:` to say which
   section it belongs to. It then appears in the menu, the section tabs and the section page.
3. Remove `"upcoming": true` when the page is ready.

Set `"show_upcoming": false` in `site.json` to hide every "Coming soon" item at once.

## Outstanding placeholders

Content still to be confirmed is marked TBC. List it with:

    grep -n 'TBC' src/pages/*.html

## Preview locally

    python3 build.py
    python3 -m http.server -d _site 8000

## Going live

1. Push to `main` of `englishkettlebellassociation/website`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. Enter the primary domain under **Settings → Pages → Custom domain**. (No CNAME file is
   needed when publishing through GitHub Actions.)
4. At the registrar: `A` records for the apex domain pointing to GitHub Pages
   (check GitHub's documentation for the current addresses) and a `CNAME` for `www`
   pointing to `englishkettlebellassociation.github.io`.
5. Forward the second domain to the primary one (301 redirect) at the registrar.
6. Tick **Enforce HTTPS** once the certificate is issued, and verify the domain in the
   organisation's Pages settings so nobody else can claim it.

## Kettlebell graphics

Any kettlebell drawn on the site must be a competition (GS) kettlebell, not a fitness or
hard-style bell. `src/assets/img/gs-kettlebell.svg` holds the outline, traced from a
Wolverson 16 kg GS bell. Reuse it rather than drawing a new one.

## Photos

Confirm that people shown are happy to appear, and avoid photos of under-18s unless a
parent or guardian has consented in line with the safeguarding policy.

## Clubs

The Clubs page is built from `content/clubs.xlsx` (any .xlsx in `content/` with "club" in its name).
Each club's map position comes from its postcode (looked up with postcodes.io when the site
builds). "Town only" clubs are placed at the centre of their postcode district. The build log
in the Actions tab lists any club that couldn't be placed on the map.
