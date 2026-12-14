#!/usr/bin/env python3
"""
Build the site's data files from the results Google Sheet.

    python3 scripts/build_data.py                       # uses the URLs in the environment (GitHub Action)
    python3 scripts/build_data.py --xlsx data/seed-results.xlsx   # uses a downloaded copy of the sheet
    python3 scripts/build_data.py --out some/folder              # writes the JSON files to another folder

Reads:
  RESULTS_CSV_URL   the published CSV link of the "Form responses 1" tab (every result lives here)
  ATHLETES_CSV_URL  the published CSV link of the "Ranked athletes" tab (optional: certificates and photos)

Writes:
  data/results.json   every published result, cleaned up, scored and sense-checked
  data/athletes.json  ranked athletes for the hall of fame (ranks from results + approved certificates)

Nothing in the Google Sheet is changed. Columns are found by their heading, so adding columns,
or reordering them, is safe. Renaming a heading may need a matching change in COLUMNS below.

Site status column (optional, add it to the sheet if you like):
  blank        the result is shown (sense-check warnings still appear)
  OK / Verified  shown, and any sense-check warnings are cleared (you've checked it)
  Hold...      hidden from the site (e.g. "Hold - checking reps")
"""
import csv, hashlib, io, json, math, os, re, sys, urllib.request
from datetime import datetime, date, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "data")

# ---------------------------------------------------------------- scoring tables
# IKMF coefficient per kettlebell weight (from the sheet's "Lookup Points" tab / IKMF 2020 method)
IKMF = {8: 1.0, 10: 1.3, 12: 1.63, 14: 1.98, 16: 2.37, 18: 2.77, 20: 3.22, 22: 3.69, 24: 4.2, 26: 4.74,
        28: 5.32, 30: 5.95, 32: 6.62, 34: 7.33, 36: 8.1, 38: 8.91, 40: 9.78, 42: 10.5682, 44: 11.4626,
        46: 12.3942, 48: 13.363}
def ikmf_coef(kg):
    if kg is None: return None
    if kg in IKMF: return IKMF[kg]
    if kg < 8: return round(kg / 8, 3)
    return None

# Lift names as they appear in the form, mapped to a short code
LIFTS = {
    "double long cycle":            ("LC",   "Long Cycle",              "Long Cycle", 2),
    "one arm long cycle":           ("OALC", "One Arm Long Cycle",      "Long Cycle", 1),
    "double jerks":                 ("J",    "Jerk",                    "Jerk",       2),
    "one arm jerks":                ("OAJ",  "One Arm Jerk",            "Jerk",       1),
    "one arm jerk":                 ("OAJ",  "One Arm Jerk",            "Jerk",       1),
    "one arm snatch":               ("SN",   "Snatch",                  "Snatch",     1),
    "double snatch":                ("DSN",  "Double Snatch",           "Snatch",     2),
    "one arm half snatch":          ("OAHS", "One Arm Half Snatch",     "Half Snatch", 1),
    "double half snatch":           ("DHS",  "Double Half Snatch",      "Half Snatch", 2),
    "double long cycle push press": ("LCPP", "Long Cycle Push Press",   "Push Press", 2),
    "double strict push press":     ("DSPP", "Double Strict Push Press", "Push Press", 2),
    "biathlon":                     ("BI",   "Biathlon",                "Biathlon",   2),
    "single bell biathlon":         ("SBI",  "Single Bell Biathlon",    "Biathlon",   1),
    "pentathlon":                   ("PEN",  "Pentathlon",              "Pentathlon", 1),
    "double bell pentathlon":       ("DPEN", "Double Bell Pentathlon",  "Pentathlon", 2),
    "marathlon":                    ("MAR",  "Marathlon",               "Biathlon",   2),
}
def lift_of(raw):
    s = re.sub(r"\s+", " ", (raw or "").strip().lower())
    for key in sorted(LIFTS, key=len, reverse=True):
        if s.startswith(key): return LIFTS[key]
    return None

# Reps per minute that a human can't sustain for the lift (a result above this is almost certainly
# a typo, or IKMF points typed into the reps box). Short = sets of 12 minutes or less.
RPM_CEILING = {  # (short, long) - set well above the best real paces, so only genuine mistakes trip them
    "LC": (19, 14), "OALC": (21, 19), "J": (27, 21), "OAJ": (35, 33), "SN": (33, 31), "DSN": (22, 19),
    "OAHS": (31, 27), "DHS": (17, 16), "LCPP": (15, 13), "DSPP": (17, 14),
}
# IKMF maximum average RPM for 30 and 60-minute sets (reps above it are annulled under IKMF rules)
IKMF_MAX_RPM = {"OAJ": 20, "OALC": 13, "OAHS": 18, "SN": 20}
# Pentathlon: 6 minutes per event; most reps that count in each
PENT_EVENTS = [("Cleans", 120), ("LC Press", 60), ("Jerks", 120), ("Half Snatch", 108), ("Push Press", 120)]
STD_DURATIONS = {3, 5, 6, 10, 12, 15, 20, 30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 1440}

FED_NAMES = {"ikmf": "IKMF", "iukl": "IUKL", "wksf": "WKSF", "aka": "AKA", "iko": "IKO", "waksc": "WAKSC",
             "ikff": "IKFF", "okc": "OKC", "ska": "SKA", "agatsu": "Agatsu", "gsaa": "GSAA", "cka": "CKA",
             "iklf": "IKLF", "ketacademy": "KetAcademy", "gsu": "GSU", "ngkf": "NGKF", "uksl": "USKSL",
             "usksl": "USKSL", "grassroots": "Grassroots", "gss": "GSS", "aklu": "AKLU", "igsf": "IGSF",
             "kswl": "KSWL", "fka": "FKA", "ckc": "CKC", "eka": "EKA", "okse": "OKSE", "used": "IKMF"}

# ---------------------------------------------------------------- columns, found by heading
COLUMNS = {
    "ts": "timestamp", "ratified": "record ratified", "ratified_by": "ratified by who",
    "gender": "gender", "dur": "duration (minutes)", "lift": "lift", "kb": "weight of each kettlebell",
    "hc": "hand changes", "hcm": "hand change method", "bw_op": "select one of the following",
    "bw": "bodyweight (kg)", "age_group": "age group (if age not given", "age": "age (at the time",
    "vet_min": "minimum age for veteran", "jun_max": "maximum age for junior", "reps": "reps",
    "jerk": "jerk reps", "snatch": "snatch reps", "bi_pts": "biathlon points with no breakdown",
    "nation": "nationality", "surname": "surname", "first": "first name", "club": "club", "coach": "coach",
    "year": "year (for this result)", "set": "competition or training", "comp": "name and location of competition",
    "fed": "federation rules applied", "info": "any other relevant info", "video": "video url",
    "table": "url for competition results", "doping": "antidoping", "rank": "rank achieved",
    "pen_pts": "pentathlon points with no breakdown", "status": "site status",
    "mj_reps": "reps of double jerks in 30", "ms_reps": "reps of snatch in 30",
    "mj_kb": "weight (kg) of each kb for double jerks", "ms_kb": "kb weight (kg) for snatch",
}
PENT_COLS = [("kb weight for cleans", "cleans - reps"), ("kb weight for long cycle press", "long cycle press - reps"),
             ("kb weight for jerks", "jerks - reps"), ("kb weight for half snatch", "half snatch - reps"),
             ("kb weight for push press", "push press - reps")]

def norm_head(h): return re.sub(r"\s+", " ", str(h or "")).strip().lower()

def column_finder(headers):
    H = [norm_head(h) for h in headers]
    def find(prefix, exact=False):
        for i, h in enumerate(H):
            if (h == prefix) if exact else h.startswith(prefix): return i
        return None
    idx = {k: find(v, exact=(k in ("reps", "gender", "lift", "club", "coach", "surname"))) for k, v in COLUMNS.items()}
    pent = [(find(a), find(b)) for a, b in PENT_COLS]
    return idx, pent

# ---------------------------------------------------------------- value helpers
def text(v):
    if v is None: return ""
    if isinstance(v, float) and v.is_integer(): v = int(v)
    return re.sub(r"\s+", " ", str(v)).strip()

def num(v):
    if v is None or v == "": return None
    if isinstance(v, (int, float)): return None if (isinstance(v, float) and math.isnan(v)) else float(v)
    m = re.search(r"-?\d+(?:[.,]\d+)?", str(v))
    return float(m.group(0).replace(",", ".")) if m else None

def clean_num(x):
    if x is None: return None
    return int(x) if float(x).is_integer() else round(x, 2)

def title_name(s):
    s = text(s)
    if s and (s.isupper() or s.islower()):
        s = " ".join(w[:1].upper() + w[1:].lower() for w in s.split(" "))
    return s

def nation_of(s):
    s = text(s).replace("–", "-").replace("—", "-")
    s = re.sub(r"\s*-\s*", " - ", s)
    if s.islower(): s = " ".join(w[:1].upper() + w[1:] for w in s.split(" "))
    s = {"Scotland": "UK - Scotland", "England": "UK - England", "Wales": "UK - Wales",
         "Northern Ireland": "UK - Northern Ireland", "Moldavia": "Moldova", "Usa": "United States"}.get(s, s)
    if s.lower() in ("uk", "united kingdom", "great britain"): return "United Kingdom"
    if s.lower() in ("usa", "us", "united states of america"): return "United States"
    return s

def federation_of(s):
    s = text(s)
    if not s or s.lower().replace(" ", "") in ("don'tknow", "dontknow", "unknown", "n/a"): return "", ""
    first = re.split(r"[\s/,(-]+", s.lower())[0]
    if first in FED_NAMES: return FED_NAMES[first], s
    return (s, s) if len(s) <= 8 and "known" not in s.lower() else ("", s)

def set_type_of(s):
    t = text(s).lower()
    if not t: return ""
    if "international" in t: return "International"
    if "national" in t: return "National"
    if "online" in t: return "Online"
    if "test" in t: return "Test set"
    if "training" in t: return "Training"
    return "Other event"

RANK_ORDER = ["MSWC", "MSIC", "MS", "CMS", "World Record", "Rank 1", "Rank 2", "Rank 3"]
def rank_of(s):
    t = text(s).lower()
    if not t: return ""
    if "world class" in t or re.search(r"\bmsw[ck]\b", t): return "MSWC"
    if "international class" in t or re.search(r"\bmsic\b|\bmsec\b|\bems\b", t): return "MSIC"
    if "candidate" in t or re.search(r"\bcms\b", t): return "CMS"
    if "master of sport" in t or re.search(r"\bms\b", t): return "MS"
    m = re.search(r"rank\s*(\d)", t)
    if m: return "Rank " + m.group(1)
    if t in ("1", "1.0"): return "Rank 1"
    return ""
RANK_LABEL = {"MSWC": "Master of Sport World Class", "MSIC": "Master of Sport International Class",
              "MS": "Master of Sport", "CMS": "Candidate for Master of Sport",
              "Rank 1": "1st Rank", "Rank 2": "2nd Rank", "Rank 3": "3rd Rank"}

URL_RE = re.compile(r"(https?://[^\s,;]+|(?:www\.)?(?:youtu\.be|youtube\.com|instagram\.com|facebook\.com|fb\.watch)/[^\s,;]+)", re.I)
def urls_in(s):
    out = []
    for u in URL_RE.findall(text(s)):
        u = u.rstrip(").")
        if not u.lower().startswith("http"): u = "https://" + u
        if u not in out: out.append(u)
    return out

def youtube_id(u):
    m = re.search(r"(?:youtu\.be/|v=|/shorts/|/live/|/embed/)([A-Za-z0-9_-]{11})", u)
    return m.group(1) if m else None

# ---------------------------------------------------------------- one row -> one result
def build_result(row, idx, pent, rownum):
    g = lambda k: row[idx[k]] if idx.get(k) is not None and idx[k] < len(row) else None
    lift = lift_of(text(g("lift")))
    first, last = title_name(g("first")), title_name(g("surname"))
    name = (first + " " + last).strip()
    if not lift or not name: return None
    code, lift_name, family, bells = lift

    status = text(g("status"))
    if status.lower().startswith("hold"): return None
    checked = status.lower().startswith(("ok", "verified", "checked"))

    r = {"lift": code, "g": "F" if text(g("gender")).lower().startswith("f") else
         ("M" if text(g("gender")).lower().startswith("m") else "X"), "name": name}
    kb = num(g("kb")); dur = num(g("dur")); reps = num(g("reps"))
    flags = []

    # --- score
    if family == "Biathlon":
        dur = None
        if code == "MAR":
            jr, sr, kb = num(g("mj_reps")), num(g("ms_reps")), kb or num(g("mj_kb"))
            if num(g("ms_kb")): r["kb2"] = clean_num(num(g("ms_kb")))
            r["parts"] = {"Jerk 30'": clean_num(jr), "Snatch 30'": clean_num(sr)}
        else:
            jr, sr = num(g("jerk")), num(g("snatch"))
            if jr is not None or sr is not None:
                r["parts"] = {"Jerk": clean_num(jr), "Snatch": clean_num(sr)}
        if jr is not None and sr is not None:
            score = jr + sr / 2
            if code in ("BI", "SBI"):
                lim_j = 24 if code == "BI" else 32
                if jr / 10 > lim_j or sr / 10 > 30:
                    flags.append(["rpm", "Jerk or snatch reps are faster than anyone can lift in 10 minutes: please check the numbers."])
        else:
            score = num(g("bi_pts"))
        r["unit"] = "pts"
    elif family == "Pentathlon":
        dur = None
        parts, total, complete = [], 0.0, True
        for (ki, ri), (ev, mx) in zip(pent, PENT_EVENTS):
            k = num(row[ki]) if ki is not None and ki < len(row) else None
            n = num(row[ri]) if ri is not None and ri < len(row) else None
            if k is None or n is None: complete = False; continue
            parts.append([ev, clean_num(k), clean_num(n)])
            total += n * k / 8
            if n > mx:
                flags.append(["pent", f"{ev}: {clean_num(n)} reps is more than the {mx} that can count in 6 minutes."])
        if parts: r["pent"] = parts
        score = total if (complete and parts) else num(g("pen_pts"))
        if kb is None and parts: kb = max(p[1] for p in parts)
        r["unit"] = "pts"
    else:
        score = reps
        r["unit"] = "reps"

    if score is None or score <= 0: return None   # no score, or 0: nothing to show
    r["score"] = clean_num(score)
    if kb is not None: r["kb"] = clean_num(kb)
    if dur is not None: r["dur"] = clean_num(dur)

    # --- IKMF points and pace for single-score lifts
    if family not in ("Biathlon", "Pentathlon") and kb:
        coef = ikmf_coef(kb)
        if coef: r["ikmf"] = round(score * coef, 1)
    if family not in ("Biathlon", "Pentathlon") and dur:
        rpm = score / dur
        r["rpm"] = round(rpm, 1)
        short = dur <= 12
        ceil = RPM_CEILING.get(code, (30, 24))[0 if short else 1]
        if rpm > ceil:
            coef = ikmf_coef(kb) if kb else None
            if coef and coef > 1.05 and (score / coef) / dur <= ceil:
                fixed = round(score / coef)
                flags.append(["points", f"{clean_num(score)} at {clean_num(rpm)} reps a minute is faster than humanly possible for this lift. "
                                        f"It looks like IKMF points: {clean_num(score)} ÷ {coef} ({clean_num(kb)}kg) = {fixed} reps."])
                r["likely_reps"] = fixed
            else:
                flags.append(["rpm", f"{clean_num(rpm)} reps a minute is faster than anyone can sustain for this lift: please check the reps and duration."])
        elif not short and code in IKMF_MAX_RPM and rpm > IKMF_MAX_RPM[code] and "IKMF" in text(g("fed")).upper():
            r["over_ikmf_rpm"] = IKMF_MAX_RPM[code]

    if kb is not None and (kb < 4 or kb > 48):
        flags.append(["kb", f"{clean_num(kb)}kg isn't a competition kettlebell weight: please check."])

    # --- lifter details
    bw_op, bw = text(g("bw_op")), num(g("bw"))
    if bw:
        r["bw"] = clean_num(bw); r["bwop"] = bw_op if bw_op in ("<", ">", "=") else "="
        if bw < 20 or bw > 220:
            flags.append(["bw", f"{clean_num(bw)}kg is an unusual bodyweight: please check."])

    age = num(g("age")); grp = text(g("age_group")).lower()
    vet_min, jun_max = num(g("vet_min")), num(g("jun_max"))
    if age: r["age"] = int(age)
    if "veteran" in grp or "master" in grp or (not grp and age and age >= 40):
        lo = int(vet_min) if vet_min else (int(age // 10 * 10) if age and age >= 40 else 40)
        r["ag"] = "Vet"; r["agl"] = f"Vet {lo}+" if lo < 70 else "Vet 70+"
        r["agb"] = lo
    elif "junior" in grp or (not grp and age and age < 18):
        hi = int(jun_max) if jun_max else (18 if not age else (16 if age < 16 else 18))
        r["ag"] = "Junior"; r["agl"] = f"Under {hi}"; r["agb"] = hi
    else:
        r["ag"] = "Open"; r["agl"] = "Open"

    for k in ("club", "coach", "comp", "info"):
        v = text(g(k))
        if v and v.lower() not in ("n/a", "na", "none", "-", "self", "no"): r[k] = v
    nat = nation_of(g("nation"))
    if nat: r["nat"] = nat
    yr = num(g("year"))
    if yr and 1950 < yr < 2100:
        r["year"] = int(yr)
        if yr > date.today().year:
            flags.append(["year", f"{int(yr)} is in the future."])
    st = set_type_of(g("set"))
    if st: r["set"] = st
    fed, fed_raw = federation_of(g("fed"))
    if fed: r["fed"] = fed
    if fed_raw and fed_raw != fed: r["rules"] = fed_raw
    hc = text(g("hc")).lower()
    if hc:
        r["hc"] = "Multi-switch" if "multi" in hc else ("One hand change" if "one hand" in hc else
                  ("One arm only" if "arm only" in hc or "one arm" in hc else text(g("hc"))))
    hcm = text(g("hcm"))
    if hcm and hcm.lower() != "unknown": r["hcm"] = hcm[:1].upper() + hcm[1:].lower()
    if text(g("ratified")).lower().startswith("y"):
        r["rat"] = 1
        by = text(g("ratified_by"))
        if by and "url" not in by.lower(): r["ratby"] = by
    dop = text(g("doping"))
    if dop.lower() in ("yes", "no"): r["dope"] = dop.lower()
    rk = rank_of(g("rank"))
    if rk: r["rank"] = rk
    raw_rank = text(g("rank"))
    if raw_rank and raw_rank != rk: r["rankraw"] = raw_rank

    vids = urls_in(g("video"))
    if vids:
        r["video"] = vids
        if family == "Biathlon" and len(vids) == 2: r["vlabels"] = ["Jerk video", "Snatch video"]
        yt = youtube_id(vids[0])
        if yt: r["yt"] = yt
    tables = urls_in(g("table"))
    if tables: r["table"] = tables[0]

    ts = g("ts")
    ts_full = ts.strftime("%Y-%m-%d %H:%M:%S") if isinstance(ts, datetime) else text(ts)
    if isinstance(ts, datetime): ts_s = ts.strftime("%Y-%m-%d")
    else:
        ts_s = text(ts)
        for fmt in ("%d/%m/%Y %H:%M:%S", "%m/%d/%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y"):
            try: ts_s = datetime.strptime(ts_s, fmt).strftime("%Y-%m-%d"); break
            except ValueError: pass
    if re.match(r"\d{4}-\d\d-\d\d", ts_s or ""): r["added"] = ts_s[:10]

    # The id stays the same when a score or detail is corrected later, so shared links keep working
    key = "|".join(str(x) for x in (name_key(name), code, ts_full, rownum if not ts_full else ""))
    r["id"] = hashlib.sha1(key.encode()).hexdigest()[:8]
    r["row"] = rownum
    if flags and not checked: r["flags"] = flags
    if checked: r["checked"] = 1
    return r

# ---------------------------------------------------------------- input
def rows_from_csv_url(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (kettlebellrecords.org data update)"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read().decode("utf-8-sig")
    return list(csv.reader(io.StringIO(raw)))

def rows_from_xlsx(path, sheet):
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    if sheet not in wb.sheetnames: return []
    return [list(r) for r in wb[sheet].iter_rows(values_only=True)]

def name_key(name):
    import unicodedata
    s = unicodedata.normalize("NFD", str(name)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]+", " ", s).strip()

MERGE_FIELDS = ["club", "coach", "comp", "nat", "bw", "bwop", "age", "ag", "agl", "agb", "year", "set", "fed", "rules", "hc", "hcm",
                "table", "rank", "rankraw", "info", "parts", "pent", "dope", "ratby", "added"]

def merge_into(base, other):
    """Fill gaps in base with details from a duplicate entry of the same result."""
    for k in MERGE_FIELDS:
        if base.get(k) in (None, "", "Open") and other.get(k) not in (None, ""):
            if k == "agl" and base.get("ag") not in (None, "Open"): continue
            base[k] = other[k]
    if other.get("video"):
        vids = base.get("video", []) + [v for v in other["video"] if v not in base.get("video", [])]
        base["video"] = vids
        if not base.get("yt") and other.get("yt"): base["yt"] = other["yt"]
    if other.get("rat"): base["rat"] = 1
    if other.get("checked"): base["checked"] = 1; base.pop("flags", None)
    if other.get("from") and not base.get("from"): base["alsoin"] = other["from"]   # also the snatch/jerk half of a biathlon
    base.setdefault("alias", []).extend([other["id"]] + other.get("alias", []))
    base.setdefault("dup_rows", []).append(other["row"])

PART_KEEP = ["g", "name", "nat", "club", "coach", "comp", "year", "set", "fed", "rules", "bw", "bwop", "age", "ag", "agl", "agb",
             "rat", "ratby", "dope", "video", "yt", "table", "added", "row", "flags", "checked", "info"]

def biathlon_parts(r):
    """The jerk half and the snatch half of a biathlon or marathlon, as results of their own."""
    if r["lift"] not in ("BI", "SBI", "MAR") or not r.get("parts"): return []
    vals = list(r["parts"].values())
    if len(vals) != 2 or any(v is None or v <= 0 for v in vals): return []
    jerk_lift = {"BI": "J", "SBI": "OAJ", "MAR": "J"}[r["lift"]]
    dur = 30 if r["lift"] == "MAR" else 10
    out = []
    for code, reps, kb, suffix in ((jerk_lift, vals[0], r.get("kb"), "j"), ("SN", vals[1], r.get("kb2") or r.get("kb"), "s")):
        p = {k: r[k] for k in PART_KEEP if k in r}
        p.update({"lift": code, "dur": dur, "score": reps, "unit": "reps", "id": r["id"][:7] + suffix})
        if r["lift"] == "MAR":
            # a marathlon isn't shown as a discipline of its own: its two 30' sets are ordinary jerk and snatch results
            p["info"] = ("Lifted as part of a marathlon (30' jerk + 30' snatch). " + r.get("info", "")).strip()
        else:
            p.update({"from": r["id"], "fromlift": r["lift"]})
        if code in ("SN", "OAJ"): p["hc"] = "One hand change"
        # two videos on a biathlon or marathlon: the jerk set first, then the snatch set (as lifters enter them)
        vids = r.get("video") or []
        if len(vids) == 2:
            v = vids[0] if suffix == "j" else vids[1]
            p["video"] = [v]
            yt = youtube_id(v)
            if yt: p["yt"] = yt
            else: p.pop("yt", None)
        if kb:
            p["kb"] = kb
            coef = ikmf_coef(kb)
            if coef: p["ikmf"] = round(reps * coef, 1)
        p["rpm"] = round(reps / dur, 1)
        out.append(p)
    return out

def build_results(rows):
    """Turn rows into results, and merge duplicates: the same lifter, lift, time, kettlebell and score
    (and the same year, or a year missing from one of them) counts as one result. The entry with the most
    details is kept and the gaps are filled from the others."""
    idx, pent = column_finder(rows[0])
    built = []
    for n, row in enumerate(rows[1:], start=2):
        if not row or not any(v not in (None, "") for v in row): continue
        r = build_result(row, idx, pent, n)
        if r: built.append(r)
    # A biathlon is a 10' jerk set plus a 10' snatch set (a marathlon: 30' each), so each half also counts
    # as a result of its own: the 10' snatch records include the snatch from every biathlon, and so on.
    built += [part for r in built for part in biathlon_parts(r)]
    built = [r for r in built if r["lift"] != "MAR"]   # only its two sets are shown (see biathlon_parts)
    # unique ids (two rows typed at the same second)
    used = set()
    for r in built:
        base, i = r["id"], 1
        while r["id"] in used:
            r["id"] = base[:6] + format(i, "02x"); i += 1
        used.add(r["id"])
    groups = {}
    for r in built:
        groups.setdefault((name_key(r["name"]), r["lift"], r.get("dur"), r.get("kb"), r["score"]), []).append(r)
    out, report = [], []
    for g in groups.values():
        g.sort(key=lambda r: (1 if r.get("from") else 0, -len(json.dumps(r))))   # a lifter's own entry, then the fullest
        kept = []
        for r in g:
            twin = next((k for k in kept if k.get("year") == r.get("year") or not k.get("year") or not r.get("year")), None)
            if twin:
                merge_into(twin, r)
                if not r.get("from") and not twin.get("from"): report.append((twin["row"], r["row"], r["name"], LIFT_NAMES.get(r["lift"], r["lift"]), r.get("dur"), r.get("kb"), r["score"]))
            else: kept.append(r)
        out.extend(kept)
    out.sort(key=lambda r: r["row"])
    for r in out: r.pop("dup_rows", None)
    return out, report

LIFT_NAMES = {v[0]: v[1] for v in LIFTS.values()}

def build_athletes(results, tables):
    """Hall of fame: anyone with a rank recorded against a result, plus approved certificate submissions."""
    people = {}
    def person(name):
        k = name.lower()
        if k not in people:
            people[k] = {"name": name, "ranks": [], "certs": []}
        return people[k]
    for r in results:
        if r.get("rank") and not r.get("flags"):
            p = person(r["name"])
            p["ranks"].append({"rank": r["rank"], "lift": r["lift"], "dur": r.get("dur"), "kb": r.get("kb"),
                               "year": r.get("year"), "fed": r.get("fed"), "id": r["id"]})
            for k in ("nat", "club", "g"):
                if r.get(k): p[k] = r[k]
    for extra_rows in tables:
        if not extra_rows: continue
        H = [norm_head(h) for h in extra_rows[0]]
        col = lambda p: next((i for i, h in enumerate(H) if h.startswith(p)), None)
        c = {k: col(v) for k, v in {"status": "status", "name": "name", "rank": "rank", "fed": "federation",
                                     "lift": "lift", "year": "year", "cert": "certificate", "photo": "photo",
                                     "consent": "photo consent", "nat": "nationality", "club": "club",
                                     "note": "note", "result": "result", "g": "gender"}.items()}
        get = lambda row, k: text(row[c[k]]) if c[k] is not None and c[k] < len(row) else ""
        for row in extra_rows[1:]:
            if not get(row, "status").lower().startswith("approved"): continue
            nm = title_name(get(row, "name"))
            if not nm: continue
            p = person(nm)
            rk = rank_of(get(row, "rank")) or get(row, "rank")
            cert = {"rank": rk, "label": get(row, "rank"), "fed": federation_of(get(row, "fed"))[0],
                    "lift": get(row, "lift"), "year": get(row, "year"), "note": get(row, "note"),
                    "result": get(row, "result")}
            img = drive_image(get(row, "cert"))
            if img: cert["img"] = img
            p["certs"].append(cert)
            photo = drive_image(get(row, "photo"))
            if photo and get(row, "consent").lower().startswith("y"): p["photo"] = photo
            for k in ("nat", "club", "g"):
                v = get(row, k)
                if v: p[k] = nation_of(v) if k == "nat" else (v[:1].upper() if k == "g" else v)
    out = []
    for p in people.values():
        tiers = [x["rank"] for x in p["ranks"]] + [x["rank"] for x in p["certs"]]
        known = [t for t in tiers if t in RANK_ORDER]
        p["top"] = min(known, key=RANK_ORDER.index) if known else (tiers[0] if tiers else "")
        if p["top"]: out.append(p)
    out.sort(key=lambda p: (RANK_ORDER.index(p["top"]) if p["top"] in RANK_ORDER else 99, p["name"].split(" ")[-1].lower()))
    return out

def drive_image(link):
    """Turn a Google Drive file link into an image URL that can be shown on the site (file must be shared)."""
    link = text(link)
    if not link: return ""
    m = re.search(r"(?:/d/|id=)([A-Za-z0-9_-]{20,})", link)
    if m: return f"https://drive.google.com/thumbnail?id={m.group(1)}&sz=w1200"
    return link if link.startswith(("http", "assets/")) else ""

def main():
    global OUT
    args = sys.argv[1:]
    if "--out" in args:          # write the JSON somewhere else (the EKA website uses this)
        OUT = os.path.abspath(args[args.index("--out") + 1])
    if "--xlsx" in args:
        path = args[args.index("--xlsx") + 1]
        rows = rows_from_xlsx(path, "Form responses 1")
        extra = rows_from_xlsx(path, "Ranked athletes")
    else:
        url = os.environ.get("RESULTS_CSV_URL", "").strip()
        if not url:
            sys.exit("No results link yet. On GitHub: Settings > Secrets and variables > Actions > Variables tab > "
                     "New repository variable, named RESULTS_CSV_URL, holding the published CSV link of 'Form responses 1'.")
        try:
            rows = rows_from_csv_url(url)
        except Exception as e:
            sys.exit(f"Couldn't download the results from Google ({e}). Check RESULTS_CSV_URL is the CSV link from "
                     "File > Share > Publish to web, and that the tab is still published.")
        aurl = os.environ.get("ATHLETES_CSV_URL", "").strip()
        extra = rows_from_csv_url(aurl) if aurl else []
    if len(rows) < 50:
        sys.exit(f"Only {len(rows)} rows came back: not overwriting the site's data (is the link right?).")

    # Hand-added hall of fame entries kept in the repo (certificates already in assets/certificates)
    local_extra = os.path.join(ROOT, "data", "ranked-athletes-local.csv")
    if os.path.exists(local_extra):
        with open(local_extra, encoding="utf-8") as f:
            lrows = list(csv.reader(f))
    else:
        lrows = []

    results, dup_report = build_results(rows)
    dups = len(dup_report)
    if dup_report:
        lines = ["### Duplicates merged on the website", "", "These rows in the sheet hold the same result. The site shows it once; "
                 "the sheet's duplicate check (Kettlebell Records menu) can mark the spares.", "",
                 "| Kept row | Duplicate row | Lifter | Result |", "|---|---|---|---|"]
        lines += [f"| {a} | {b} | {n} | {l}{(' ' + str(d) + "'") if d else ''}{(' ' + str(k) + 'kg') if k else ''}: {sc} |" for a, b, n, l, d, k, sc in dup_report]
        print("\n".join(lines))
        summ = os.environ.get("GITHUB_STEP_SUMMARY")
        if summ:
            with open(summ, "a", encoding="utf-8") as f: f.write("\n".join(lines) + "\n")
    athletes = build_athletes(results, [extra, lrows])
    meta = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "count": len(results),
            "duplicates_skipped": dups, "flagged": sum(1 for r in results if r.get("flags"))}
    os.makedirs(OUT, exist_ok=True)
    changed = False
    for fname, key, data in (("results.json", "results", results), ("athletes.json", "athletes", athletes)):
        path = os.path.join(OUT, fname)
        try:
            with open(path, encoding="utf-8") as f: old = json.load(f).get(key)
        except (OSError, ValueError): old = None
        if old == json.loads(json.dumps(data)): continue   # unchanged: leave the file (and its date) alone
        changed = True
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"meta": meta, key: data}, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps(meta), f"{len(athletes)} ranked athletes", "changed" if changed else "no change")

if __name__ == "__main__":
    main()
