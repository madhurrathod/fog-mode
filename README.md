# Fog Mode

You're taking two trains and the first is running late. Fog Mode tells you whether you'll make the connection,
alerts you when that changes, suggests a later train, and can keep your family informed by email.

Built on AWS **Lambda, DynamoDB, EventBridge and SNS**.

## Why this, when train trackers exist
Apps such as Where is my Train already show where your train is and which platform it uses. Fog Mode doesn't try to
track trains. It turns delay and platform information into a **decision for people changing trains**: how long the
change will take, whether it's tight, what to do, and what to take if you miss it.

It is a prototype of that decision layer. We found no public API for those apps and don't scrape them; a real product
would need a licensed feed or a partnership.

**Status: hackathon prototype.** Online at https://zdhzao5y4cuy2f2eut25gczt3y0erqvu.lambda-url.ap-south-1.on.aws/ (demo: add `demo`). The timetable is real but from 2016. Delays are simulated.

## Run it

```bash
npm run build-data   # once, needs the raw files in data/raw (see docs/data.md)
npm start            # http://localhost:3000
npm test
```

Node 22.13 or newer (it uses the built-in SQLite, which may print an "experimental" warning). No packages to install.

## Screens
- **`/` passenger screen.** Set up once. Results are pushed to it as they change, the journey is saved on the phone,
  and it still shows (and keeps estimating) if the connection drops. There is **no live feed yet**, so on the real
  clock it assumes the first train is 15 minutes late (and says so) unless you correct the delay.
- **`/demo` for judges.** A pretend clock with simulated delays and platform changes. Click an example, choose
  **Running late, then the platform changes**, press **Watch my connection**, then **Passenger view ↗** and
  press **Play** on the demo page. The passenger screen updates by itself.

## Documents
| File | What's in it |
|---|---|
| [docs/problem-and-solution.md](docs/problem-and-solution.md) | **Start here.** The problem and every situation, in plain words |
| [docs/product-guide.md](docs/product-guide.md) | Every feature, with use case, flow, architecture and data diagrams |
| [docs/how-it-works.md](docs/how-it-works.md) | Prediction, alerts, outages, simulation |
| [docs/data.md](docs/data.md) | Sources, licence, cleaning, gaps |
| [docs/scaling.md](docs/scaling.md) | AWS plan, servers, failures, security |
| [docs/testing.md](docs/testing.md) | What is tested, what isn't, load-test plan |

## Layout
| Path | Role |
|---|---|
| `src/core/` | Risk, transfer time, alert rules. No AWS, no HTTP |
| `src/adapters/` | Timetable feed, storage, notifications |
| `src/aws/` | Lambda handler, DynamoDB storage and SNS email |
| `src/familyShare.js` | Family email sharing and its limits |
| `src/container.js` | Chooses the adapters |
| `src/api.js` | Every request, shared by the local server and Lambda |
| `src/server.js` | Local web server |
| `public/` | Web screen, including the phone-side offline calculation |

## Put it online
Needs the AWS CLI, signed in with `aws login`. No libraries to install: Lambda already has the AWS SDK.

```bash
bash scripts/aws-deploy.sh    # prints the HTTPS address; run again to update
bash scripts/aws-remove.sh    # deletes everything it created
```

Deployed to ap-south-1. SNS sends the optional family emails. See [docs/scaling.md](docs/scaling.md).

## Planned, not built
- A hand-checked list of Vande Bharat trains.
- A live train-status feed.
- Sign-in.
