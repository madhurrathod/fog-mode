# Fog Mode in plain words

## The problem
You are going home on two trains. The first one is running late. You want to know three things:

1. **Will I still catch my second train?**
2. **When should I start worrying?**
3. **If I miss it, what can I take instead?**

A train tracker tells you where a train is. It does not tell you whether *you* will make the change.

## Why it is hard
- **News is patchy.** A train can go an hour with no update, especially in fog.
- **Changing trains takes different amounts of time.** It depends on the platforms, your coach, your walking pace,
  your luggage and the crowd.
- **Too many alerts are useless.** A warning that keeps flipping between "fine" and "not fine" gets ignored.
- **A late warning is also useless.** By then you cannot do anything about it.

## Choosing the day
You pick your travel date; it is today unless you change it. For a later date the app waits until that day before it
predicts or alerts. Please check yourself that your trains run on that date.

## How Fog Mode answers
It works out your spare time:

    spare time = when the second train leaves - when you arrive - time to change

For example: you arrive at 19:10, changing takes 12 minutes and the train leaves at 19:30. You have 8 minutes spare.

Eight minutes is not much when the arrival time is only an estimate. So the app also considers how sure it is. Older
news means less certainty. You see one of three answers:

| You see | What it means | What to do |
|---|---|---|
| **You'll make it** | Good chance (about 80% or more) | Nothing |
| **It's tight** | It could go either way | Be at the door early. Note the backup train |
| **Plan another train** | Poor chance (below about 30%) | Look at the next option |

The limits for going back to a better answer are stricter, so the screen does not flip back and forth.

## When it sends an alert
- **It waits for a second opinion.** A warning needs two different updates, or the risk must still be there 10 minutes
  later. Reading the same update twice does not count.
- **It does not wait when it is urgent.** If you are very likely to miss the train, or you arrive within 45 minutes,
  it tells you at once.
- **It trusts you.** What you report yourself takes effect immediately.

## The different situations
| Situation | What Fog Mode does |
|---|---|
| Everything is on time | Says "You'll make it" and stays quiet |
| First train is 30 minutes late | Recalculates. Warns you if the change is now risky |
| First train is 1 or 2 hours late | Once it knows, says "Plan another train" and suggests a later one |
| Delay grows and then updates stop | Assumes a late train may get even later, and asks you how late it is |
| Train makes up time | Tells you the good news |
| No update for a long time | Asks you, with one tap: on time, 15, 30, 60 or 120 minutes |
| Second train is also late | Counts that in your favour, but trusts old news less and less |
| Platform changes | Works out the new time to change and tells you |
| Live status service is down | Keeps using the last update and says it is unavailable |
| Your phone loses signal | The open page keeps estimating, then syncs when signal returns |
| First train is cancelled or blocked (you report it) | Says to find another way to the change station |
| Second train is cancelled or blocked (you report it) | Suggests a later train at once |
| You reported a cancellation by mistake | Tap **It is running. Undo** |
| You miss the second train | Lists steps about your ticket and ways to continue |

A diverted train counts as blocked. A rescheduled train can be entered as a delay.

## How the backup train is chosen
It must be a direct train to your destination, leaving after your planned one (or any time you can reach, if yours is
cancelled), with a good chance that you catch it. Once you have been told about one, the app sticks with it unless it
starts to look poor. It always says that you **need a new ticket**.

## Messages
A new message shows for a few seconds, then stays under the bell icon until you end the journey.

## Keeping family informed
Tap the bell and enter a family member's email. After they confirm, they are told if the connection becomes risky or a
train is reported cancelled. No sign-up is needed. Ending the journey stops the emails.

## What it does not do yet
- **No live train data.** On a real journey it assumes the first train is 15 minutes late until you say otherwise.
  The delays in the demo are made up.
- **No location tracking.**
- **It cannot detect a cancellation or a mega block.** You have to report it.
- **The timetable is from 2016.** It does not check which days a train runs or whether seats are free.
- **Change times are estimates.** Most station layouts are invented.
- **Signal dead zones are only simulated.** There is no real coverage map.
- **The percentages and limits are reasoned guesses**, not tested against real delays.
- **Phone notifications have not been confirmed on a real device.**
- **The Hindi wording and ticket advice need checking.**

## Try it
Run `npm start`, open http://localhost:3000/demo, choose **Delhi → Lucknow**, pick **Dense fog** under Simulate, tap
**Watch my connection**, then press **Play**.

For the technical details, see [how-it-works.md](how-it-works.md).
