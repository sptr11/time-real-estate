# Time real estate

**Question:** where do working hours in the US go, and how much of that has anyone measured?

A map and a data explorer. The map sizes 22 kinds of work by weekly hours. The explorer holds every job, study and share behind it.

**Status:** live at [sptr11.github.io/time-real-estate](https://sptr11.github.io/time-real-estate/).

- [Plan](docs/PLAN.md)
- [What changed and why](docs/ITERATIONS.md)
- [Article](docs/ARTICLE.md)
- [First version of the map](prototype/v1.html): open it in a browser

## Look at it

```
python3 -m http.server 8000 -d site
```

Then open http://localhost:8000. Opening the files directly won't work, because the pages load their data over http.

## Data

| File | One row is |
|---|---|
| `groups.csv` | an occupation group, with hours |
| `jobs.csv` | a detailed job, with number of jobs and pay |
| `tasks.csv` | a task in a job |
| `studies.csv` | a time study, with its method, sample and limits |
| `shares.csv` | one activity in one study |
| `estimates.csv` | one activity in a guessed day. **Not evidence** |

Hours exist only for groups. The government does not publish them for single jobs.

```
python3 scripts/build.py          # rebuild the site files from data/
python3 scripts/build.py RAW_DIR  # also rebuild groups, jobs and tasks (needs openpyxl)
python3 scripts/check.py          # stop if anything doesn't add up
python3 scripts/make_og.py        # redraw the preview picture (needs Playwright)
```

`RAW_DIR` holds `national_M2025_dl.xlsx` and `cpsaat62.htm` from the Bureau of Labor Statistics, and the O*NET 31.0 text files.

## Credit and licenses

Made by [Sumit Suman](https://github.com/sptr11). Code: [MIT](LICENSE). Data: [see here](LICENSE-DATA.md).

Jobs, pay and hours: US Bureau of Labor Statistics. Tasks: [O*NET 31.0 Database](https://www.onetcenter.org/database.html) by the US Department of Labor, Employment and Training Administration, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with job codes matched to BLS.
