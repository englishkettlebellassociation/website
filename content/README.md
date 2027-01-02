# EKA website: things you can update

**This folder is the only place you need for routine updates.** Change a file here, commit,
and the website rebuilds itself within a couple of minutes (watch for the green tick in the
**Actions** tab). Please leave everything outside this folder alone unless you know the website code.

## Spreadsheets

| File | What it updates |
|---|---|
| `clubs.xlsx` | The **Clubs** page and map. One row per club; set "Show on website" to Yes. A postcode puts the club on the map. |
| `calendar.xlsx` | The **Competition calendar** and the **Coming up** box on the home page. One row per event; past events tidy themselves away. Events that organisers submit through the EKA's Google Form appear as well, once approved in the form's Google Sheet, so this file is mainly for England team events. |
| `qualification-targets.xlsx` | The **Find your target** tool on the Qualify page, and the spreadsheet people can download. |
| `eka-ranks.xlsx` | The **Find your ranks** tool on the EKA ranks page, and its download. One table per lift in IKMF points, with Amateur, Pro, Vet and Para pathways. Edit only the blue and yellow cells: **National (points)** on All ranks, the multipliers on **Rank steps**, and the **Minimum kettlebells** table. |

Each spreadsheet has a **How to use** tab explaining its columns.

**To update one:** download it (click the file, then the download button), edit it in Excel,
then come back to this folder, click **Add file → Upload files**, drop it in **with exactly the
same name**, and click **Commit changes**. Close it in Excel first.

## Documents

Files in `documents/` are published on the website as they are, for example the qualification
policy and the constitution. **To replace a document, upload the new version with exactly the same
file name** and every link to it keeps working. A document with a new name won't be linked
from any page until someone adds the link.

## Competition and England team entries

Entry pages let lifters choose each lift and kettlebell, see their target for each category, tick what
they want to enter, and send their details to a Google Sheet. They get a confirmation email.

- **enter.html** is the Southern Qualifier (a qualifying competition): the host fee is paid by bank
  transfer, with the details sent by email only, and the EKA qualification fee in the EKA store.
- **enter-ikmf-europeans.html**, **enter-ikmf-worlds.html** and **enter-wksf-world-cup.html** are England team events: after entering, lifters are taken to the
  EKA store to pay their entry fee. For another team event, copy one of these pages, give the copy a new name
  (e.g. `enter-iukl-worlds.html`) and change the settings block at the top: event, dates, closing date,
  fees, federation and the lifts on offer.
- **Entry deadlines for international events** are one week before the organiser's early bird (lowest) rate ends. Set the date
  once, in **EKA entry and payment deadline** in `calendar.xlsx`: the calendar and the event's entry page both use it.
- **Every England team event has an entry page** (the `enter-*.html` pages). Until its deadline is filled in, lifters can enter
  and are told they'll pay later. Once it is, the page sends them to the EKA store to pay, and closes after that date.
  All entries go to the same Google Sheet; filter the **Competition** column to see one event.
- **IUKL events** also ask for what the IUKL's team entry form needs (`teamForm` on the page): passport name, coach, IUKL rank,
  best results, and whether biathlon and all-round results count separately too. In the Google Sheet, **England team > Make IUKL
  entry form** turns the entries into lines to copy into the IUKL's form (Asian form for Haining, European form for the rest).
- **Setting up the sheet and emails:** follow the steps at the top of `tools/competition-entry-webapp.gs`.
  Team events use one sheet and one web app in the EKA's Google account; paste its address into
  `scriptUrl` on every team entry page. Without an address, a page shows the lifts and targets but
  doesn't take entries.
- **Linking from the calendar:** put the page name (e.g. `enter-ikmf-europeans.html`) in the event's
  **EKA entry and payment link** column in `calendar.xlsx` for team events, so **Enter and pay** opens it,
  or in the **Event link** column for a qualifier, which shows an **Enter online** button.

## Payments

All payments to the EKA go through Membermojo, including bank transfers (BACS), so they can be matched to
membership records and competition entries. Link to the Membermojo store or joining page, never to a separate
Stripe payment link, and don't publish the EKA's bank details here. Lifters are asked to pay by bank transfer
because the fees are lower than for cards. The full explanation is on `membership.html` under "How to pay the EKA";
other pages link to it.

## Ranked athletes' certificates

Each folder in `certificates/` is one athlete, and the **folder name is the name shown on the
website**, e.g. `certificates/Simon Tarrant`. Every image in the folder is one of their certificates.
Nothing else needs changing: new athletes and certificates appear on the **Ranked athletes** page
automatically.

**To add an athlete:** open `certificates`, click **Add file → Upload files**, and drag in a folder
named after the athlete with their certificates inside (Chrome or Edge on a computer). Commit.
**To add a certificate to an existing athlete:** open their folder, **Add file → Upload files**, commit.

- **Name each certificate file to describe it**, as it's shown as the caption, e.g.
  `IKMF World Record, Games double strict push press, 2026.jpg`.
- **Badges on the lifter's card are added automatically.** A trophy appears if any certificate is a
  record, and a rosette if any is a rank. The website decides from the file name (or subfolder name):
  - **Record:** the word `record`, e.g. `WKSF World Record, one arm snatch 30, 2025.jpg`
  - **Rank:** the word `rank`, or `CMS`, `MS`, `MSIC`, `MSWC`, `MSEC`, `Master of Sport` or `Candidate`,
    e.g. `IUKL CMS long cycle 2026.jpg`
  - Or simply put certificates in subfolders named `Records` and `Ranks` inside the lifter's folder.
  - A lifter with neither shows their initials instead.
- **To set the order**, start file names with a number: `1 WKSF ...`, `2 IKMF ...`. The number isn't shown.
  Without numbers, certificates are in alphabetical order.
- JPG or PNG, straight from a scan or phone; the website resizes them. Keep a certificate's name
  readable: a phone photo taken square-on in good light works fine.
- Only add certificates that athletes have sent or agreed to, and remove them if asked.

## Photos

Each folder in `photos/` is a set. The website shows a different photo from the set each time
someone visits the page.

| Folder | Where it appears |
|---|---|
| `team` | Home page ("Representing England") and Kit page |
| `lifting` | Membership page |
| `podium` | Compete page |
| `judging` | Qualify page |

**To add a photo:** open the folder, click **Add file → Upload files**, drop in the photo, commit.
**To remove one:** open the photo, click the **…** menu and choose **Delete file**.

- **Name each photo in plain words describing it**, e.g. `Hannah lifting for England at the IKMF Games.jpg`.
  The name is what blind and partially sighted visitors hear read out, so say who and what.
- Upload straight from the camera or phone: the website resizes photos itself and removes hidden
  details such as GPS location. JPG or PNG, under 25MB each (GitHub's upload limit).
  iPhone HEIC photos need converting to JPG first (most phones can share "as JPG").
- Landscape photos work best in `team`; portrait photos work best in the others.
- Only upload photos the people in them are happy to have online, and never photos of
  under-18s without a parent or guardian's consent.
