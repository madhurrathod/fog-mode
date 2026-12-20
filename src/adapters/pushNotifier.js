// Sends each alert to the phone that set up that journey. Other channels can be added alongside.
import { sendPush } from './webPush.js';

export function createPushNotifier({ jwk, subject, also, family, send = sendPush }) {
  return {
    async send(trip, alert) {
      // A failed notification must never break the check that produced it.
      const jobs = [also?.send(trip, alert), family?.send(trip, alert)];
      if (trip.push) {
        jobs.push(send(trip.push, { title: 'Fog Mode', body: alert.text, tag: trip.id }, { jwk, subject }));
      }
      for (const result of await Promise.allSettled(jobs)) {
        if (result.status === 'rejected') console.error('Notification failed:', result.reason.message);
      }
    },
  };
}
