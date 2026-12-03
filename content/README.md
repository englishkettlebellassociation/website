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

Each spreadsheet has a **How to use** tab explaining its columns.

**To update one:** download it (click the file, then the download button), edit it in Excel,
then come back to this folder, click **Add file → Upload files**, drop it in **with exactly the
same name**, and click **Commit changes**. Close it in Excel first.

## Documents

Files in `documents/` are published on the website as they are, for example the qualification
policy and the constitution. **To replace a document, upload the new version with exactly the same
file name** and every link to it keeps working. A document with a new name won't be linked
from any page until someone adds the link.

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
