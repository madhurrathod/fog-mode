# Data

## Source
[datameet/railways](https://github.com/datameet/railways), licensed CC0, last updated August 2016.
Download into `data/raw/` (about 99 MB, ignored by git):
`stations.json`, `trains.json`, `schedules.json` from
`https://raw.githubusercontent.com/datameet/railways/master/`.

The build uses `schedules.json` and `stations.json`.

## What the build does (`scripts/build-data.js`)
- Drops rows with neither arrival nor departure (22,689 of 417,080).
- Drops stations a train passes without stopping (equal arrival and departure).
- Drops rows whose time runs backwards.
- Writes `data/processed/rail.json`, about 2 MB: 5,184 trains and 7,388 stations.

The "passes through" rule may also drop a real halt recorded with equal times. Rows with no day number are read as
day 1. Neither has been checked against an official timetable.

## Not in the app
| Missing | What the app does |
|---|---|
| Platform numbers | Treats as unknown, widens the range |
| Coach counts and order | Assumes 18 coaches, counted from the engine |
| Station layouts | Invented layouts for New Delhi, Kanpur, Lucknow and Prayagraj; one generic layout elsewhere |
| Running days | Suggested trains may not run that day |
| Live status | Simulated |
| Anything after 2016, including Vande Bharat | Not available |

## Getting newer data
One web search (December 2026) found no official, openly licensed, current timetable.

| Candidate | Notes (not verified by us) |
|---|---|
| [data.gov.in](https://www.data.gov.in/catalog/indian-railways-train-time-table) | Official, reported last updated January 2018 |
| [TracksideTransport GTFS](https://github.com/TracksideTransport/Indian-Railways-GTFS) | Unofficial pilot with Vande Bharat; check its licence |
| [prasenjit-27/Indian-Railway-Data](https://github.com/prasenjit-27/Indian-Railway-Data) | Claims running days; train count matches datameet |

Plan: keep the 2016 base and add a small hand-checked Vande Bharat file, recording source and date for each train.

NTES (`enquiry.indianrail.gov.in`) has no public API that we found. We don't scrape it. A live feed needs a licensed
or third-party API, plugged in where `railFeed.getReport` is.
