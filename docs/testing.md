# Testing

## Done
`npm test` runs 36 tests (`test/rail.test.js` needs the built data):
- Risk model: delay, pace, coach position, peak hours, old reports.
- Alerts: confirmation, no flapping, urgent cases, outage and dead zone messages.
- Scripted evenings behave as described.
- Four real journeys run through all six simulations.
- Backups leave after the planned train, and a changed backup is announced.
- A platform change is announced once.
- Push encryption matches the worked example in RFC 8291; only real push services are accepted.
- The Lambda handler, called with made-up events and in-memory storage.
- Backups say they need a new ticket, and ticket advice follows the linked answer.
- Asking for the delay, cancelling and undoing a cancellation.
- Travel dates: quiet until the day, kept until after it, invalid dates refused.
- Junk data sent back by a phone is dropped; an ended journey is no longer watched.
- Family sharing limits and messages, with a stand-in for email.

Checked by hand in a browser: both screens, a phone-sized passenger screen, stopping and restarting the server
(saved journey still shown, then reconnected), and a second screen following the demo.
Not checked on a real phone.

Timings are in [scaling.md](scaling.md). Data load is about 55 ms and memory about 92 MB after loading.

## Not done
- No load or stress test.
- No accuracy check: we have no record of real delays to compare with.
- On AWS only manual checks: pages, journeys, delay and cancellation reports, the scheduled run, permissions, and a
  family confirmation email received. A family journey-update email has not been confirmed.
- Phone notifications are not confirmed on a real device.
- No automated tests for the web server, live updates, service worker, the screens, or slow networks.
- No test with real passengers on whether the wording is understood.

## Plan
1. **Data sweep:** every train in the index has increasing times and valid stations.
2. **Journey sweep:** a few thousand random real connections, with no crashes and no impossible results.
3. **API tests:** bad, huge and missing inputs.
4. **Load test:** 1,000 then 10,000 simulated trips. Record slowest 5% of response times, errors and cost.
   Proposed pass mark: under 500 ms and under 0.1% errors.
5. **Failure drills:** feed down, database slow, alert send failing.
6. **Accuracy, once a live feed exists:** log each prediction and the outcome. Of the trips shown "80%",
   about 80% should make it.
7. **User check:** show the screen to five people and ask what they would do.
