# Iterations

## 2026-12-28: corrections

**What:**

- Added two studies, both thin evidence: commissary cashiers (2004) and California janitors (2025). That makes 24.
- Took the cashier line out of the article. It said there was no study, and there is one.
- Removed the percentages from the nine pure guesses. They now show a plain list of activities. The six part estimates keep theirs.
- Replaced "three rounds of searching" with wording that says some jobs were searched much less than others.

**Why:** The site overstated how thoroughly we had searched, and the guessed percentages looked more exact than they were.

**Result:** Groups timed since 2015 stay at 3 of 22, and jobs at 6 of 830. The janitor report doesn't say when its video was filmed, so it doesn't count as recent. Janitors keep a guessed day, because the study left out office buildings.

## 2026-12-26: data

**What:** Built the six data files, the build script and its checks. Reopened all 22 studies.

**Why:** Both pages read from the same data, and the prototype's numbers had been typed in by hand.

**Result:** All checks pass. The 22 groups add up to the published totals for jobs and for people at work. 6 of 830 jobs have a recent, measured study, 14 have thin evidence, and 810 have none.

Corrected in the prototype:

- Construction figures come from 13 projects, not all 61.
- Truck drivers' "other work" is now split into light work (18.7%) and heavy work (4.1%).
- The hotel study is marked as not neutral.
- The number of restaurants in the waiter study is removed. It could not be confirmed in the original.

## 2026-12-26: pages

**What:** Built the Map, Explore and Method pages, then reviewed and corrected them.

**Why:** The first build claimed more than the evidence supports in a few places.

**Result:**

- "Audited studies" now says "time studies". Only 10 of the 22 were read in the original.
- Surveys are no longer titled "timed day".
- The Method page gives the right reason for the guessed days.
- Repair shows the maintenance study, marked as thin. Its guess only rounded that study, so it is removed. 15 guessed days remain.
- Compare only offers studies from the same job or group, and the same study can't be picked twice.
- Jobs that combine several O*NET jobs link to an O*NET search, because they have no page of their own.
- "Show guesses" is a checkbox. Chart text is readable on a phone, and the map starts higher.
- Choosing a table row with the keyboard keeps your place.
- Added licenses and the GitHub workflow. The workflow is in `docs/publish-workflow.yml`. Move it to `.github/workflows/publish.yml` before launch. It has not run yet, because there is no repo.
