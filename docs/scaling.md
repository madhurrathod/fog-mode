# Scaling and reliability

Everything in "Plan" is a design. None of it is deployed or load-tested.

## What exists
One local process, trips in SQLite, live updates over Server-Sent Events, no login. The DynamoDB, SNS and Lambda files have never run on AWS.

## Plan
    Phone ── CloudFront ── static files
          └─ API Gateway ── Lambda ── DynamoDB
    Live feed ── fetch once per train ── affected trips ── recheck ── SNS
    EventBridge (every 5 min) ── trips near their connection

- **One region in India (ap-south-1, Mumbai).** Lambda and DynamoDB already spread across several data centres.
  Add a second region (Hyderabad, ap-south-2) only if a regional outage is unacceptable.
- **Why not our own decentralised servers:** network distance within India costs milliseconds, which doesn't matter
  for a 5-minute check. Server failure and feed limits matter far more.
- **Fetch each train once** and share it, so feed calls grow with trains, not passengers.
- **Recheck only what changed** or is close to connecting.
- **Phone-side calculation** keeps working without the server.
- **Live updates on AWS** need API Gateway WebSockets or AppSync Events. The local Server-Sent Events code does not
  carry over to Lambda as written.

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
| Anyone with a trip ID can read or change it; `sync` trusts what the phone sends | Sign-in and ownership checks, validate every field |
| `checkAll` checks every trip at once | Queue (SQS) with limited concurrency |
| Listing active trips scans the whole table | Index by next check time |
| Two checks of one trip can overwrite each other | Versioned writes |
| One SNS topic: every subscriber gets every alert | Per-user delivery |
| Times assume the trip is today | Store the travel date |
| Trip records are never deleted | Expiry (TTL) |
| A failed alert send is not retried | Retry queue |

## Connecting AWS
1. DynamoDB table, string key `id`.
2. SNS topic. For a demo, subscribe only yourself.
3. Lambda (Node 22), handler `src/aws/scheduledCheck.handler`, including `data/processed/rail.json`.
   Env: `STORE=dynamodb`, `NOTIFIER=sns`, `TRIPS_TABLE`, `TOPIC_ARN`. Allow GetItem, PutItem, Scan, sns:Publish.
4. EventBridge schedule `rate(5 minutes)`.

The web server still runs locally. To share the table, give it the same env vars and install
`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` and `@aws-sdk/client-sns`. The scheduled Lambda cannot see the
demo's pretend clock, so it needs a live feed to be useful.
