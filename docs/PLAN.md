# Plan: Time real estate as a GitHub site

2026-12-26. Steps 1 to 3 are done, and so are the Method page and preview picture. What's left is your read-through, moving `docs/publish-workflow.yml` to `.github/workflows/publish.yml`, and the launch. No repo exists yet.

## What we're making

One public site with three pages:

| Page | Job | Starts from |
|---|---|---|
| **Map** | Show the finding in ten seconds | Prototype v1 |
| **Explore** | Let people find, filter, compare and download the data | New |
| **Method** | Say where every number comes from and what's weak | v1 footer, expanded |

Address: `sptr11.github.io/time-real-estate`, from a new public repo, `sptr11/time-real-estate`.

This stays descriptive. No views on AI or software companies, no named framework, no strategy.

## Page 1: Map

Keep from v1: plots sized by hours, zoom into a plot, the day at the top of each plot, search, the list view, and shading by strength of evidence.

Change:

1. **Lead with the finding.** Proposed: "Americans work 6 billion hours a week. Few of them have been timed." The count of groups with recent, measured data (3 of 22 today) is worked out from the data, not typed in.
2. **Link every plot to the explorer.** "See all jobs" and "See the studies" open it already filtered.
3. **A link for each plot**, so one can be sent to someone.
4. **A preview picture** for when the link is shared.

5. **Show the v2 estimates, marked as guesses.** Hatched bars, the word "Guess" or "Part estimate" beside them, and the assumption in one line. They never count as evidence, never appear in Compare, and have their own file.

## Page 2: Explore

Three tabs over the same data. Each has search, filters, sortable columns, a chart, a link that keeps the current filters, and a CSV download of the rows shown.

### Jobs (about 830 rows)

*Which jobs are biggest, and has anyone timed them?*

- **Columns:** job, group, number of jobs, average pay, total wages, number of studies, best evidence.
- **Filters:** group, size, pay range, evidence (measured since 2015, thin, none).
- **Chart:** pay against number of jobs, one dot per job, colored by evidence. Click a dot to open the job.
- **Job panel:** facts, main tasks from the official job description, and any studies.

### Studies (22 today)

*What has been measured, and how well?*

- **Columns:** job studied, year of data, method, sample, country, what the share is of, how we checked it.
- **Filters:** group, method, data year, country, covers the whole day or not.
- **Chart:** a timeline by year of data, one dot size, color by method. Samples are in different units, so size would mislead. It should show how old most of this is.
- **Study panel:** the split in the study's own words, its limits, and the source.

### Compare

*Put two to four studies side by side.*

- Each study keeps its own categories. We don't merge them.
- When two studies measure shares of different things, a warning says so above the chart.
- Starts with an example loaded: two studies of clinic doctors that disagree, and why.

### Rough layout

```
Time real estate        Map   Explore   Method
------------------------------------------------
[ Jobs ]  [ Studies ]  [ Compare ]
Search ________   Group v   Size v   Evidence v      214 jobs   Copy link   CSV
+------------------------------+----------------------+
| chart: one dot per job       |  Registered nurses   |
|      .  o   .                |  3.4M jobs, pay ...  |
|   .   O    .  o              |  Main tasks          |
+------------------------------+  Studies (2)         |
| table, sortable              |                      |
| Registered nurses  3.4M  ... |                      |
+------------------------------+----------------------+
Phone: filters open in a sheet, the table becomes cards, the panel is full screen.
```

## Data

Plain CSV files are the source of truth. People can read them on GitHub, and corrections show up as one-line changes.

| File | One row is | Rows | From |
|---|---|---|---|
| `groups.csv` | an occupation group | 22 | BLS household survey, 2025 |
| `jobs.csv` | a detailed job | 830 | BLS employer survey, May 2025 |
| `tasks.csv` | a task in a job | 18,465 | O*NET |
| `studies.csv` | a time study | 22 | our research |
| `shares.csv` | one activity in one study | 94 | our research |
| `estimates.csv` | one activity in one guessed day | 15 days | our guesses, with the assumption |

`studies.csv` columns that keep it honest:

- `share_of`: what the percentages are a share of (shift, week, time in one app)
- `covers_whole_day`: yes or no
- `data_from`, `data_to`: when it was measured, not when it was published
- `method`: observed, system logs, random prompts, diary, survey, not stated
- `sample`, `places`, `country`, `funder`
- `checked`: original text, page summary, abstract or press report
- `known_limits`: one sentence

**Not in the data:** hours for single jobs. The government table gives hours only by group, so the explorer shows the number of jobs and says why hours are missing.

A script joins these into the JSON files the site loads, and stops if:

- the 22 groups don't add up to the published totals
- a study has no source, sample, method or `share_of`
- shares in a whole-day study don't add up to about 100
- a study points to a job that doesn't exist
- an estimate isn't marked as a guess or part estimate, or has no assumption

## How it's built

- Plain HTML, CSS and JavaScript modules, no framework. 830 rows is small enough for the browser.
- Python for the data script.
- The map and both charts are drawn by our own code, with no chart library.
- GitHub Actions checks the data on every change, then publishes to GitHub Pages.
- Tasks load only when a job is opened, since that's the one large file.

```
time-real-estate/
  README.md
  docs/PLAN.md  docs/ITERATIONS.md
  data/          the six CSV files
  scripts/       build.py, check.py
  site/          index.html  explore.html  method.html  css/  js/  data/
  prototype/     v1.html
  .github/       publish workflow
```

**Licenses:** MIT for code, CC BY 4.0 for our data. BLS data is public domain. O*NET is CC BY 4.0 and needs a credit line.

## Still weak

All 22 studies have been reopened: 10 in the original, 9 through a page summary, 2 as an abstract, 1 through press coverage. Weakest, and labeled so in the data:

- **Maintenance technicians:** a 2012 trade article with no method or sample.
- **Hotel housekeepers:** eight people at one hotel, in a report that disputes a safety citation.
- **Office clerks:** a 1958 thesis.
- **Chief executives:** checked only through press coverage.

## Order of work

| Step | What | Done when |
|---|---|---|
| 1. Data (done) | Six CSV files, the build script and its checks | Checks pass, and every study has been reopened |
| 2. Explorer (done) | Jobs, then Studies, then Compare | It works on a phone, and links keep their filters |
| 3. Map (done) | Move v1 onto the shared data, add links and the new opening line | Nothing on the map is typed in by hand |
| 4. Method and launch | Method page, preview picture | You've read every page and said go |

Data comes first because both pages depend on it, and because it's where the errors are.

The site can run privately on your computer through steps 1 to 3. GitHub Pages needs a public repo on a free account, so the repo goes public at step 4.

## Decisions

1. **Repo:** `sptr11/time-real-estate`, public. Yes.
2. **Estimates:** included, marked as guesses.
3. **BLS download email:** agreed, for BLS only. It is never written into the repo.
4. **Public suggestion form:** no.
5. **Credit line:** the site says "Sumit Suman", linked to GitHub, with no employer. Change it before launch if you want something else.
