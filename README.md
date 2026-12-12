# Grassroots Kettlebell League website

A website for GitHub Pages, built by `build.py` (GitHub runs it for you): no costs. Competitions, entries, memberships,
results and the league table all come from one Google Sheet in the grassrootskettlebell@gmail.com
account, through the script in `tools/grassroots-league.gs`.

## Setting it up (once)

**A. Make the Google Sheet** (about 10 minutes)
1. Sign in to Google as **grassrootskettlebell@gmail.com**. A separate Chrome profile or a private window stops it mixing with your own account.
2. Go to sheets.google.com and start a **Blank spreadsheet**. Name it **Grassroots League**.
3. In the sheet: **Extensions › Apps Script**. A code editor opens in a new tab.
4. Delete the few lines already there. On GitHub, open `tools/grassroots-league.gs`, click the **Copy raw file** button (two overlapping squares), and paste it into the editor. Click the **Save** icon. Name the project "Grassroots League" if asked.
5. In the toolbar's function menu, choose **setup**, then click **Run**.
6. Google asks for permission: **Review permissions**, choose grassrootskettlebell@gmail.com, then on "Google hasn't verified this app" click **Advanced › Go to Grassroots League (unsafe)** › **Allow**. This is normal for a script you've written yourself: it only gets access to this account's sheets, Drive and email.
7. Go back to the sheet tab and reload it. You'll see the tabs (Settings, Competitions, Lifts, Members, Entries…) and a **Grassroots** menu.

**B. Fill in the Settings tab.** Only change the Value column:
- **Annual fee**, e.g. £10, and the two "covers" lines, which explain the two payments to lifters.
- **League account name**, **League sort code**, **League account number**: Winchester Kettlebell Club's details. These only ever go out in emails.
- **Membership reference**: what lifters put on the bank transfer (max 18 characters).
- Check **Organiser email** is grassrootskettlebell@gmail.com. Leave the rest for now.

Hover over a column heading in Competitions or Lifts for a tip on what to type. Dates are day/month/year (15/01/2027) and times are 24-hour (10:00), though 10am or 2:30pm work too. Don't change the heading text itself: the script relies on it.

**C. Tidy the other tabs**
- **Competitions** has an example row (WIN27). Delete the row, or overwrite it with a real competition and keep **Status** as `Planned` until the date is fixed.
- **Lifts** has the eight lifts and their score factors. Check them.

**D. Put the sheet online** (the website talks to this)
1. Back in the Apps Script tab: **Deploy › New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Description: "Website". **Execute as: Me**. **Who has access: Anyone**. Click **Deploy** (approve permissions again if asked).
4. Copy the **Web app URL** (ends in `/exec`).

**E. Connect the website**
1. On GitHub, open `src/assets/js/config.js` and click the pencil.
2. Paste the URL between the quotes of `scriptUrl: ''`, so it reads `scriptUrl: 'https://script.google.com/macros/s/…/exec',`.
3. **Commit changes**. After the Actions tab shows a green tick (a couple of minutes), the site reads the sheet: the yellow "dates being arranged" banner goes, and competitions come from your Competitions tab.

**F. Test it once**
1. In Competitions, add a test row: ID `TEST`, name "Test", a date next month, Entries close a week before, Platforms 4, Lifting starts 10:00, ends 15:00, Kettlebells `8x4, 12x4, 16x4`, Host email your own address, Host fee £1, Status `Open`.
2. Wait 5 minutes (the website keeps its copy for 5 minutes), then on the website enter yourself, join the league, and send a named and an anonymous message from the contact page.
3. Check the emails arrive and rows appear in Entries, Entry lifts, Members and Messages. Click the TEST row, then **Grassroots › Make flight list**, and open the sheet it shares.
4. Delete the test rows from every tab, and the test flight-list sheet from Google Drive.

**If you change the script later:** paste the new version, save, run `setup` once (it only adds missing headers and settings),
then **Deploy › Manage deployments › pencil › Version: New version › Deploy**. The web address stays the same.

## Running a season

| When | What you do | Where |
|---|---|---|
| A club offers to host | They use the form on the hosts page, giving platforms, lifting hours, break and kettlebells. You get an email | |
| Date agreed | In **Host requests**, click their row, then Grassroots › **Add competition from host request**. Fill in the date, town, closing date and how lifters pay the host (bank details **or** a payment link) | Master sheet |
| Entries open | Set Status to `Open`. Lifters can only pick kettlebells the host has; entries close by themselves when the lifting slots are 90% full | Master sheet |
| Lifters enter | Automatic: rows in **Entries** and **Entry lifts**, and emails explaining both payments and judging | |
| Annual fees arrive | Tick **Paid** in **Members** | Master sheet |
| About a week before | Click the competition's row, then Grassroots › **Make flight list**. It works out flights, platforms, times, judges and kettlebells, and emails the host their own sheet | Master sheet |
| Late entries | Grassroots › **Add late entries to flight list**. Fits them into gaps or new flights at the end, without moving anyone | Master sheet |
| On the day | The host ticks check-in and payments and types reps; points appear automatically. They can't change anything else | Host's sheet |
| Afterwards | Grassroots › **Import results**. Check the **Results** tab, then set Status to `Results published`. The website updates within 5 minutes | Master sheet |

**How the flight list works.** Flights start every 10 minutes (5 lifting, 5 changeover; change the gap in Settings).
Each flight sticks to one lift where possible, with similar kettlebells, and never needs more kettlebells of a weight than
the host listed (a pair counts as two). Each lifter judges on their own platform two flights after they lift, so their lifts
are at least four flights apart (rest, judge, rest). The rotation wraps round: the lifters in the last two flights judge
flights 1 and 2, so everyone judges once per lift. Under-16s don't judge; the sheet says "Host judge" wherever a gap needs covering. The break goes at the host's chosen time, or halfway on a long day.

**Scoring.** Points = reps × the IKMF coefficient for one kettlebell of that weight × the lift's **Score factor** (Lifts tab).
Factors: one arm jerk 1 (multi-switch) or 1.5 (single switch), double jerk 3; snatch 1 (multi-switch) or 2 (single switch);
one arm long cycle 1.5 (multi-switch) or 2.5 (single switch), double long cycle 5. Change a factor in the Lifts tab,
then Grassroots › Recalculate points. Places at each
competition are by points within each lift, level and sex. The league tables (one per level, women and men) add up each lifter's points,
optionally just their best few competitions (Settings); the club table adds up every member's points.

- **Changing a lifter's lift or kettlebell:** edit their row in **Entry lifts**, then rebuild (before the day) or edit the host's sheet yourself (you own it).
- **Withdrawals:** tick **Withdrawn** in **Entry lifts**.
- **Changing the lifts on offer:** edit the **Lifts** tab (code, name, group, minutes, kettlebell weights, order, Active). One lift per Group per lifter. A competition can offer only some lifts: list their codes in its **Lifts offered** column.
- **Levels:** Beginner, Intermediate and Advanced (Settings › Levels). Lifters choose one level per competition. Anyone who says they've represented England can only choose Advanced; anyone who says they've won Beginner can't choose it. The **Level check** column in **Entries** (and an email to you) flags anyone entering Beginner whose Grassroots results show a Beginner win without a year's break. To move someone up, change **Level** in both **Entries** and **Entry lifts**.
- **Messages:** the contact form adds rows to the **Messages** tab and emails you. Anonymous messages keep no name or email. Tick **Done** when dealt with.
- **Bank details** are only ever sent by email to the address the lifter gives, never shown on the website or returned to the browser, so a bot filling in forms can't collect them.
- **Photos and news:** see `content/README.md`.

## Files

- `src/pages/*.html`: the words on each page. Edit them directly on GitHub.
- `src/partials/`: the header and footer shared by every page.
- `content/`: rotating photos and news (see `content/README.md`).
- `src/assets/js/config.js`: the web app URL, email and Facebook link.
- `src/assets/js/sample-data.json`: example data shown until the sheet is connected.
- `build.py` and `.github/workflows/deploy.yml`: build and publish the site. The build also makes `sitemap.xml` and `robots.txt` for search engines; if the domain ever changes, update `SITE_URL` at the top of `build.py`.
- `tools/grassroots-league.gs`: the Google Apps Script. It isn't used by the website directly; it's kept here so there's a copy.
