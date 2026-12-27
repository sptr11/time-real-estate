"""Build groups.csv, jobs.csv and tasks.csv from the official files, then site JSON.

usage: python3 scripts/build.py [RAW_DIR]
RAW_DIR needs: national_M2025_dl.xlsx (BLS), cpsaat62.htm (BLS), db_31_0_text/ (O*NET)
studies.csv, shares.csv and estimates.csv are written by hand and never overwritten.
"""
import csv, glob, html, json, re, shutil, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA, OUT = ROOT / "data", ROOT / "site" / "data"
MEASURED = {"observed", "system logs", "random prompts", "diary"}
SHORT = {
    "11": "Management", "13": "Business and finance", "15": "Computer and math", "17": "Engineering",
    "19": "Science", "21": "Social services", "23": "Legal", "25": "Education", "27": "Arts and media",
    "29": "Healthcare", "31": "Health support", "33": "Protective service", "35": "Food service",
    "37": "Cleaning and grounds", "39": "Personal care", "41": "Sales", "43": "Office support",
    "45": "Farming", "47": "Construction", "49": "Repair", "51": "Production", "53": "Transport and moving",
}
SLUG = {
    "11": "management", "13": "business", "15": "computer", "17": "engineering", "19": "science",
    "21": "social", "23": "legal", "25": "education", "27": "arts", "29": "healthcare",
    "31": "care", "33": "protective", "35": "food", "37": "cleaning", "39": "personal",
    "41": "sales", "43": "office", "45": "farming", "47": "construction", "49": "repair",
    "51": "production", "53": "transport",
}
KIND = {
    "11": "a", "13": "a", "15": "a", "17": "a", "19": "a", "21": "a", "23": "a", "25": "a", "27": "a", "29": "a",
    "31": "b", "33": "b", "35": "b", "37": "b", "39": "b",
    "41": "c", "43": "c",
    "45": "d", "47": "d", "49": "d",
    "51": "e", "53": "e",
}
KIND_NAME = {
    "a": "Management and professional work",
    "b": "Service work",
    "c": "Sales and office work",
    "d": "Building, repair and farm work",
    "e": "Production and transport",
}
REP_JOB = {
    "11": "11-1021", "13": "13-2011", "15": "15-1252", "17": "17-2051", "19": "19-1042",
    "21": "21-1021", "23": "23-1011", "25": "25-2021", "27": "27-1024", "29": "29-1215",
    "31": "31-1131", "33": "33-3051", "35": "35-3031", "37": "37-2011", "39": "39-9011",
    "41": "41-2031", "43": "43-4051", "45": "45-2092", "47": "47-2061", "49": "49-9071",
    "51": "51-2090", "53": "53-3032",
}
CSV_FILES = ("groups", "jobs", "tasks", "studies", "shares", "estimates")


def read(name):
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write(name, rows):
    with open(DATA / name, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, rows[0].keys(), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def num(v):
    return v if isinstance(v, (int, float)) else (float(v) if str(v).replace(".", "", 1).isdigit() else "")


def to_int(v):
    s = str(v).strip() if v is not None else ""
    if not s:
        return None
    return int(round(float(s)))


def to_float(v):
    s = str(v).strip() if v is not None else ""
    if not s:
        return None
    f = float(s)
    return int(f) if f.is_integer() else f


def official(raw):
    import openpyxl

    wb = openpyxl.load_workbook(glob.glob(f"{raw}/**/national_M2025_dl.xlsx", recursive=True)[0], read_only=True)
    it = wb.worksheets[0].iter_rows(values_only=True)
    head = next(it)
    rows = [dict(zip(head, r)) for r in it]
    page = open(glob.glob(f"{raw}/**/cpsaat62.htm", recursive=True)[0], encoding="latin-1").read()
    cells = [[re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", c))).strip() for c in re.findall(r"(?s)<t[hd][^>]*>(.*?)</t[hd]>", tr)]
             for tr in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", page)]
    hours = {}
    for c in cells:  # name, people at work (000), % at home, average hours, % of hours at home
        if len(c) > 4 and c[0].lower().endswith("occupations"):
            hours.setdefault(c[0].lower(), c[1:5])
    key = lambda s: re.sub(r"[^a-z]", "", s.lower().replace("educational instruction", "education, training").replace("occupations", ""))
    hk = {key(k): v for k, v in hours.items()}
    groups = []
    for r in (r for r in rows if r["O_GROUP"] == "major"):
        k = key(r["OCC_TITLE"])
        h = hk.get(k) or next((v for n, v in hk.items() if n[:12] == k[:12]), None)
        if not h:
            sys.exit(f"no hours row for {r['OCC_TITLE']}")
        people, avg, home = int(h[0].replace(",", "")) * 1000, float(h[2]), float(h[3])
        groups.append(dict(code=r["OCC_CODE"], name=SHORT[r["OCC_CODE"][:2]], official_name=r["OCC_TITLE"].replace(" Occupations", ""),
                           people_at_work=people, avg_week_hours=avg, weekly_hours=round(people * avg), pct_hours_at_home=home,
                           jobs=r["TOT_EMP"], mean_pay=r["A_MEAN"]))
    jobs = [dict(code=r["OCC_CODE"], title=r["OCC_TITLE"], group=r["OCC_CODE"][:2] + "-0000", jobs=num(r["TOT_EMP"]),
                 mean_pay=num(r["A_MEAN"]), median_pay=num(r["A_MEDIAN"]), mean_hourly_pay=num(r["H_MEAN"]))
            for r in rows if r["O_GROUP"] == "detailed"]
    f = glob.glob(f"{raw}/**/Task Statements.txt", recursive=True)[0]
    exact = {j["code"] for j in jobs}
    occ = glob.glob(f"{raw}/**/Occupation Data.txt", recursive=True)[0]
    pages = {r["O*NET-SOC Code"] for r in csv.DictReader(open(occ, encoding="utf-8"), delimiter="\t")}
    for j in jobs:  # BLS combines some O*NET jobs, and those have no page of their own
        j["onet_page"] = "yes" if j["code"] + ".00" in pages else "no"
    broad = {j["code"][:6]: j["code"] for j in jobs if j["code"].endswith("0")}  # BLS merges some O*NET jobs
    tasks, seen = [], set()
    for t in csv.DictReader(open(f, encoding="utf-8"), delimiter="\t"):
        soc = t["O*NET-SOC Code"][:7]
        code = soc if soc in exact else broad.get(soc[:6])
        if code and (code, t["Task"]) not in seen:
            seen.add((code, t["Task"]))
            tasks.append(dict(job=code, core="yes" if t["Task Type"] == "Core" else "no", task=t["Task"]))
    write("groups.csv", groups)
    write("jobs.csv", jobs)
    write("tasks.csv", tasks)


def level(studies):
    """measured: at least one study timed the work, with data from 2015 or later, and we read more than press coverage."""
    if not studies:
        return "none"
    return "measured" if any(s["method"] in MEASURED and int(s["data_to"] or 0) >= 2015 and s["checked"] != "press report" for s in studies) else "thin"


def pick_featured(group_studies):
    """Select one whole-day percentage study whose shares add up to ~100%."""
    candidates = []
    for s in group_studies:
        sh = s["shares"]
        if s["covers_whole_day"] != "yes" or not sh:
            continue
        if not all(x["unit"] == "percent" for x in sh):
            continue
        total = sum(float(x["value"]) for x in sh)
        if 98.5 <= total <= 101.5:
            is_measured = 1 if s["study_evidence"] == "measured" else 0
            recency = s["data_to"] or s["data_from"] or s["published"] or 0
            candidates.append((is_measured, recency, s["id"]))
    if not candidates:
        return None
    candidates.sort(reverse=True)
    return candidates[0][2]


def site():
    OUT.mkdir(parents=True, exist_ok=True)
    csv_out = OUT / "csv"
    csv_out.mkdir(parents=True, exist_ok=True)
    for name in CSV_FILES:
        shutil.copy2(DATA / f"{name}.csv", csv_out / f"{name}.csv")

    raw_groups, raw_jobs, raw_tasks, raw_studies, raw_shares, raw_est = (read(f"{n}.csv") for n in CSV_FILES)

    shares_by_study = defaultdict(list)
    for x in raw_shares:
        shares_by_study[x["study"]].append({
            "study": x["study"],
            "activity": x["activity"],
            "value": to_float(x["value"]),
            "unit": x["unit"],
            "qualifier": x["qualifier"],
            "calculated": x["calculated"],
        })

    est_by_group = defaultdict(list)
    for e in raw_est:
        est_by_group[e["group"]].append({
            "group": e["group"],
            "job": e["job"],
            "activity": e["activity"],
            "percent": to_float(e["percent"]),
            "basis": e["basis"],
            "assumption": e["assumption"],
        })

    job_title_by_code = {j["code"]: j["title"] for j in raw_jobs}
    jobs_by_group = defaultdict(list)

    studies = []
    by_group = defaultdict(list)
    by_job = defaultdict(list)
    group_wide_by_group = defaultdict(list)
    for s in raw_studies:
        prefix = s["group"][:2]
        data_from = to_int(s["data_from"])
        data_to = to_int(s["data_to"])
        published = to_int(s["published"])
        job_codes = [c for c in s["jobs"].split(";") if c]
        rec = {
            "id": s["id"],
            "title": s["title"],
            "group": s["group"],
            "group_slug": SLUG[prefix],
            "jobs": s["jobs"],
            "job_list": [{"code": c, "title": job_title_by_code.get(c, c)} for c in job_codes],
            "share_of": s["share_of"],
            "covers_whole_day": s["covers_whole_day"],
            "data_from": data_from,
            "data_to": data_to,
            "published": published,
            "plot_year": data_to or data_from or published,
            "year_inferred": bool(data_to is None and data_from is None),
            "method": s["method"],
            "sample": s["sample"],
            "places": s["places"],
            "country": s["country"],
            "funder": s["funder"],
            "source": s["source"],
            "checked": s["checked"],
            "known_limits": s["known_limits"],
            "study_evidence": level([s]),
            "shares": shares_by_study[s["id"]],
        }
        studies.append(rec)
        by_group[s["group"]].append(rec)
        if job_codes:
            for c in job_codes:
                by_job[c].append(rec)
        else:
            group_wide_by_group[s["group"]].append(rec["id"])

    jobs = []
    for j in raw_jobs:
        prefix = j["group"][:2]
        cnt = to_int(j["jobs"])
        mp = to_int(j["mean_pay"])
        med = to_int(j["median_pay"])
        hr = to_float(j["mean_hourly_pay"])
        tot = cnt * mp if (cnt is not None and mp is not None) else None
        ev = level([{"method": s["method"], "data_to": s["data_to"] or "", "checked": s["checked"]} for s in by_job[j["code"]]])
        jrec = {
            "code": j["code"],
            "title": j["title"],
            "group": j["group"],
            "group_slug": SLUG[prefix],
            "jobs": cnt,
            "mean_pay": mp,
            "median_pay": med,
            "mean_hourly_pay": hr,
            "onet_page": j["onet_page"] == "yes",
            "total_wages": tot,
            "evidence": ev,
            "studies": [s["id"] for s in by_job[j["code"]]],
            "group_studies": list(group_wide_by_group[j["group"]]),
        }
        jobs.append(jrec)
        jobs_by_group[j["group"]].append(jrec)

    groups = []
    for g in raw_groups:
        prefix = g["code"][:2]
        g_studies = by_group[g["code"]]
        g_est = est_by_group[g["code"]]
        raw_g_studies = [s for s in raw_studies if s["group"] == g["code"]]
        top_jobs = sorted(
            [j for j in jobs_by_group[g["code"]] if j["jobs"] is not None],
            key=lambda x: x["jobs"],
            reverse=True,
        )[:4]
        groups.append({
            "code": g["code"],
            "slug": SLUG[prefix],
            "name": g["name"],
            "official_name": g["official_name"],
            "kind": KIND[prefix],
            "kind_name": KIND_NAME[KIND[prefix]],
            "rep_job": REP_JOB[prefix],
            "people_at_work": to_int(g["people_at_work"]),
            "avg_week_hours": to_float(g["avg_week_hours"]),
            "weekly_hours": to_int(g["weekly_hours"]),
            "pct_hours_at_home": to_float(g["pct_hours_at_home"]),
            "jobs": to_int(g["jobs"]),
            "mean_pay": to_int(g["mean_pay"]),
            "evidence": level(raw_g_studies),
            "study_ids": [s["id"] for s in g_studies],
            "featured_study": None if g_est else pick_featured(g_studies),
            "top_jobs": [{"code": j["code"], "title": j["title"], "jobs": j["jobs"]} for j in top_jobs],
            "estimate": g_est,
        })

    out = defaultdict(lambda: defaultdict(list))
    for t in raw_tasks:
        out[t["job"][:2]][t["job"]].append([t["task"], t["core"] == "yes"])

    dump = lambda n, d: (OUT / n).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    dump("groups.json", groups)
    dump("jobs.json", jobs)
    dump("studies.json", studies)
    for g_prefix, d in out.items():
        dump(f"tasks-{g_prefix}.json", d)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        official(sys.argv[1])
    site()
