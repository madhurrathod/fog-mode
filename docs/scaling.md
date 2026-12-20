# Scaling and reliability

The AWS setup below is deployed. It has not been load-tested.

## What exists
Locally: one process, SQLite, live updates over Server-Sent Events, no login.
On AWS: deployed in Mumbai. This new account allows only 10 requests to run at once; 20 sent together got half refused.

    Phone ── Lambda function URL (HTTPS) ── DynamoDB
                     ▲    │
                     │    ├── Web Push ── passenger's phone
                     │    └── SNS ── family email
    EventBridge (every minute) ── recheck live journeys

- One Lambda serves the pages, the API and the scheduled rechecks. Region: ap-south-1 (Mumbai).
- Lambda can't hold a stream open, so screens ask again every 15 seconds.
- DynamoDB deletes journeys two days after they end.
- SNS sends the family emails (`FAMILY=sns`), with one topic per journey and address. The role may only touch topics
  named `fog-mode-family-*`.

## Later
- **Fetch each train once** and share it, so feed calls grow with trains, not passengers.
- **Recheck only what changed** or is close to connecting.
- CloudFront for static files, and a second region only if a regional outage is unacceptable.

## Speed and complexity
U = live trips, B = backup trains (up to 30), C = coaches (18), P = platforms (up to 16), S = trains calling at a station
(286 at Kanpur Central, the busiest in the data).

| Step | Cost |
|---|---|
| Change-time estimate | O(C² x P) the first time, then reused |
| One trip check | O(S + B) once that is cached |
| Saving a trip | O(log U), and only when something changed |
| One round of all trips | O(U), run 50 at a time |
| Listing live trips on AWS | O(U) table scan, still to be fixed |

Measured on one laptop, one busy route, warm cache, no network:

| | Before | After |
|---|---|---|
| One trip check | 13 ms | 0.1 ms |
| Saving one trip among 5,000 | 108 ms | 0.013 ms |

**Worst case assumed:** 10 lakh live trips checked every 5 minutes is about 3,300 checks a second. The calculation
alone would fit on less than one core, but database calls, the live feed, alert delivery and uncached routes are not
in that figure and will dominate. It has not been load-tested.

Still to do for that size: calculate once for passengers on the same journey, spread checks through a queue, and
index trips by next check time.

## To fix before real users
| Problem | Fix |
|---|---|
| The address is public, and anyone with a trip ID can read or change that trip | Sign-in and ownership checks, rate limits |
| Listing live trips scans the whole table | Index by next check time |
| One Lambda run rechecks every journey | Queue (SQS) when it no longer fits in 30 seconds |
| Two checks of one trip in different Lambdas can overwrite each other | Versioned writes |
| Family confirmation requests can be triggered by anyone, within daily limits | Sign-in and a bot check |
| Topics of journeys never ended are left behind | Delete them on a schedule |
| A failed notification is not retried | Retry queue |
| The push private key is a Lambda environment variable | Keep it in Secrets Manager |
