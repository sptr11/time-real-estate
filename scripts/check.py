"""Stop the build if the data doesn't hold together. usage: python3 scripts/check.py"""
import csv, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data"
SITE = ROOT / "site"
OUT = SITE / "data"
CSV_NAMES = ("groups", "jobs", "tasks", "studies", "shares", "estimates")

R = {n: list(csv.DictReader(open(D / f"{n}.csv", encoding="utf-8"))) for n in CSV_NAMES}
bad = []
need = lambda ok, msg: ok or bad.append(msg)

g, codes = R["groups"], {j["code"] for j in R["jobs"]}
gc = {x["code"] for x in g}
need(len(g) == 22, f"{len(g)} groups, expected 22")
need(sum(int(x["jobs"]) for x in g) == 155495730, "group jobs don't add up to the BLS total of 155,495,730")
need(abs(sum(int(x["people_at_work"]) for x in g) - 157736000) <= 5000, "people at work don't add up to the BLS total of 157,736,000")
need(len(R["jobs"]) == 830, f"{len(R['jobs'])} jobs, expected 830")
need(all(j["onet_page"] in ("yes", "no") for j in R["jobs"]), "jobs.csv onet_page should be yes or no")
METHODS = {"observed", "system logs", "random prompts", "diary", "survey", "not stated"}
CHECKED = {"original text", "page summary", "abstract", "press report"}
ids = set()
for s in R["studies"]:
    i = s["id"]
    need(i not in ids, f"{i}: duplicate id")
    ids.add(i)
    for f in ("title", "group", "share_of", "method", "sample", "country", "source", "checked", "known_limits", "covers_whole_day", "published"):
        need(s[f].strip(), f"{i}: no {f}")
    need(s["method"] in METHODS, f"{i}: method {s['method']}")
    need(s["checked"] in CHECKED, f"{i}: checked {s['checked']}")
    need(s["group"] in gc, f"{i}: unknown group")
    for c in filter(None, s["jobs"].split(";")):
        need(c in codes, f"{i}: unknown job {c}")
        need(c[:2] == s["group"][:2], f"{i}: job {c} is outside the group")
    v = [x for x in R["shares"] if x["study"] == i]
    need(v, f"{i}: no shares")
    if s["covers_whole_day"] == "yes" and all(x["unit"] == "percent" and not x["qualifier"] for x in v):
        t = sum(float(x["value"]) for x in v)
        need(98.5 <= t <= 101.5 or "do not add" in s["known_limits"], f"{i}: whole-day shares add up to {t:g}")
for x in R["shares"]:
    need(x["study"] in ids, f"share for unknown study {x['study']}")
    need(x["unit"] in ("percent", "hours"), f"{x['study']}: unit {x['unit']}")
est = {}
est_basis = {}
for e in R["estimates"]:
    need(e["basis"] in ("part estimate", "guess") and e["assumption"], f"estimate {e['group']}: basis or assumption missing")
    est_basis.setdefault(e["group"], set()).add(e["basis"])
    if e["basis"] == "part estimate":
        need(e["percent"].strip(), f"part estimate {e['group']}: missing percent")
        est.setdefault(e["group"], []).append(float(e["percent"]))
    else:
        need(not e["percent"].strip(), f"pure guess {e['group']}: should not have a percent")
        est.setdefault(e["group"], [])
for k, v in est.items():
    need(k in gc, f"estimate for unknown group {k}")
    need(len(est_basis[k]) == 1, f"estimate {k} mixes basis types")
    if next(iter(est_basis[k])) == "part estimate":
        need(sum(v) == 100, f"part estimate {k} adds up to {sum(v):g}")

# Post-build site artifact checks
if OUT.exists():
    gj_path, jj_path, sj_path = OUT / "groups.json", OUT / "jobs.json", OUT / "studies.json"
    need(gj_path.exists(), "site/data/groups.json missing")
    need(jj_path.exists(), "site/data/jobs.json missing")
    need(sj_path.exists(), "site/data/studies.json missing")
    if gj_path.exists():
        gj = json.loads(gj_path.read_text(encoding="utf-8"))
        need(len(gj) == 22, f"groups.json has {len(gj)} items, expected 22")
        need(sum(1 for x in gj if x.get("evidence") == "measured") == 3, "groups.json measured count != 3")
        need(all(isinstance(x.get("weekly_hours"), int) for x in gj), "groups.json weekly_hours should be int")
    if jj_path.exists():
        jj = json.loads(jj_path.read_text(encoding="utf-8"))
        need(len(jj) == 830, f"jobs.json has {len(jj)} items, expected 830")
        need(sum(1 for x in jj if x.get("evidence") == "measured") == 6, "jobs.json measured count != 6")
        need(sum(1 for x in jj if x.get("evidence") == "thin") == 16, "jobs.json thin count != 16")
        need(any(x.get("mean_pay") is None for x in jj), "jobs.json should preserve null mean_pay for suppressed wages")
    if sj_path.exists():
        sj = json.loads(sj_path.read_text(encoding="utf-8"))
        need(len(sj) == 24, f"studies.json has {len(sj)} items, expected 24")
        need(all(isinstance(x.get("plot_year"), int) for x in sj), "studies.json plot_year should be int")
    prefixes = sorted({c[:2] for c in gc})
    for p in prefixes:
        tf = OUT / f"tasks-{p}.json"
        need(tf.exists(), f"site/data/tasks-{p}.json missing")
        if tf.exists():
            json.loads(tf.read_text(encoding="utf-8"))
    csv_out = OUT / "csv"
    for name in CSV_NAMES:
        need((csv_out / f"{name}.csv").exists(), f"site/data/csv/{name}.csv missing")
    need((SITE / "og.png").exists(), "site/og.png missing")
    need((SITE / "og.svg").exists(), "site/og.svg missing")

print("\n".join("FAIL " + b for b in bad) or f"ok: {len(g)} groups, {len(R['jobs'])} jobs, {len(R['tasks'])} tasks, {len(ids)} studies, {len(R['shares'])} shares, {len(est)} estimated days")
sys.exit(bool(bad))
