# How it works

## The question
    spare time = next train departure - your arrival - time to change trains

Each value is uncertain, so each has an expected value and a spread. The chance of making it is the normal
probability that spare time is above zero. All numbers below are **reasoned guesses**, not fitted to real delays.
They live in `TUNING` (`src/core/risk.js`), `POLICY` (`src/core/alerts.js`) and `src/core/transfer.js`.

## Arriving train
- Fresh report: expected delay is the reported delay.
- Old report: if the train was on time (5 min late or less), it stays almost steady. From 30 min late, the expected
  delay grows 0.1 min and the spread 0.35 min for each minute of silence. In between, it scales.
- Arrived: treated as fact.
- Never reported: assumes 15 min late, spread 20.

## Connecting train
It never leaves early. A "running late" report helps you, so it is trusted less as it ages and ignored after
90 minutes, because the train may make up time.

## Changing trains
Getting off + walking from your coach to a foot overbridge and on to the next coach + stairs + 2 min margin.
- Walking pace: 1.4, 1.1 or 0.7 m/s. Coaches are 24 m long.
- Peak hours (07-11 and 17-22) slow it down.
- Unknown coach or platform: average over the possibilities, with a wider spread.

## What the passenger sees
The three answers follow the alert states below. No percentages or graphs. The first check of a trip applies at once,
because there is no earlier reading to confirm it.

The advised backup leaves after your planned train. You keep the one you were told about until its chance falls below
60%, then you get a "change of plan" message.

## Languages and settings
The settings screen (top right) holds the language (English or Hindi) and walking pace, saved on the phone. Sign-in and
profile details are not built.
- Words live in `src/core/i18n.js`, with ticket advice in `src/core/ticket.js`.
- Alerts store the facts, so switching language also rewords earlier messages.
- Station and train names, demo controls, search results and server error messages stay in English.
- An SNS message uses the language chosen when the journey was set up.
- **The Hindi was written by an AI. Have a fluent speaker check it.**

## Tickets
A ticket does not let you board a later train, so every backup is labelled "needs a new ticket". Seats are not checked.
- At setup we ask whether the two tickets are linked, and warn if the gap is under 60 minutes.
- When a miss is likely, the screen lists steps: refund expectations, speaking to the TTE, filing a TDR, and ways on.
- The advice (`src/core/ticket.js`) is based on **unofficial** summaries that disagree with each other, such as
  [linking PNRs](https://lastberth.com/blog/connecting-train-bookings-irctc-link-pnr-guide),
  [missed connections](https://findmytrain.in/guides/missed-train-connection-delay) and
  [TDR rules](https://www.confirmroute.com/guides/missed-train-boarding-point-change-and-tdr-rules).
  **Check it against official IRCTC rules before real use.**

## Share with family
Under the bell, the passenger can enter one family email, send it again or change it (three tries per journey). SNS asks that address to confirm, and sends
nothing else until it does. Each journey has its own topic, deleted when the journey is ended. An address can be asked
three times a day and the whole app 20 times a day. The app stores a hash of the address, not the address. Messages are sent
for risk changes, cancellations, a changed backup and dead zones.

## Travel date
The passenger picks the day they board the first train (today by default). Before that day the screen shows the date
and sends no delay alerts; a cancellation they report is still shown. The journey is kept until two days after it ends.
The data has no running days, so the app cannot check that a train runs on that date.

## Cancelled or blocked trains
Only the passenger can report this; there is no data for it. A cancelled next train shows later options at once. A
cancelled first train says to find another way to the change station. Diversions count as blocked; a rescheduled train
is entered as a delay. **It is running. Undo** takes it back.

## Delivery and saved journeys
- The server pushes each result to every screen watching a trip (Server-Sent Events).
- It rechecks real journeys whether or not a screen is open: every 30 seconds locally, every minute on AWS
  (EventBridge). On AWS, open screens also ask again every 15 seconds.
- Trips are saved only when something changes: to SQLite (`data/trips.db`) locally and DynamoDB on AWS. A trip is
  kept until two days after the journey.
- The phone saves the latest result and what it needs to calculate. A service worker lets the page reopen offline.
  When the connection returns, the phone's state is sent back to the server.
- **Push notifications:** one tap on "Notify me on this phone" sends that journey's alerts to that phone, even with the
  app closed. No email or sign-up. Needs HTTPS (or localhost); on iPhone the app must first be added to the home screen.
  Delivery has been tested in code, not yet confirmed on a real device.
- **Messages:** a new message appears for 6 seconds, then stays under the bell with an unread count.
- **End journey** clears the messages, stops the server watching it and ends family sharing.

## Platform changes
A report may carry a platform. When it differs from the last one seen, the time to change is recalculated and you get
a message. A platform is kept if a later report omits it.

## Alerts
| State | Entered when the chance is | Left when the chance is |
|---|---|---|
| At risk | below 80% | 90% or more |
| Likely miss | below 30% | 45% or more (to At risk) or 90% (to Safe) |

- A change needs two different sets of reports, or must still hold 10 minutes later with nothing new. Re-reading
  one report does not count, however often screens check. It is immediate if you reported the delay yourself, or if things got worse and
  either the chance is below 10% or arrival is within 45 minutes.
- When the first train's news is 45 min old or missing, and the chance is below 90%, the screen asks how late it is.
  One tap counts as the passenger's own report.
- "No update" is sent only after 45 min of silence, below 90%, at most every 90 min.
- "Live status unreachable" is sent once per outage of 15 min or more, below 90%.

## When information is missing
- **Feed down:** the newest of your report and the last saved feed report; with neither, the usual-delay guess.
  The timetable stays available. Feed calls time out after 3 seconds.
- **Phone has no signal (dead zone):** warned up to 15 min before. The browser runs the same `src/core` code on saved
  data, using that stretch's usual time loss instead of the general rule, then syncs.
  Once the app has been opened with a network, a service worker lets it open again without one.

## The simulation
A real evening takes hours, so `/demo` keeps a pretend clock. Each step moves it 5 minutes, and the server (or the
phone, in a dead zone) recalculates. Six scripts exist: platform change, clear, recovering delay, dense fog, feed outage, dead zone.

The scripts were written for a 310-minute journey (`src/adapters/sampleData.js`). `railFeed.js` re-times them around
any train's arrival, squeezing them for shorter journeys. Delay sizes are not scaled, so they look harsh on short trips.

Nothing here comes from real running status, GPS or coverage maps.
