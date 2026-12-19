// Notification port: send(trip, alert). SNS replaces this in AWS.
import { toClock } from '../core/time.js';

export const consoleNotifier = {
  async send(trip, alert) { console.log(`[ALERT ${toClock(alert.at)}] ${alert.text}`); },
};
