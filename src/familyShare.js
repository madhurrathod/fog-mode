// "Share with family": one address per journey gets the important changes by email, once they have confirmed.
// Server only. The address itself is never stored here, just a hash of it for the daily limit.
import { createHash } from 'node:crypto';
import { InputError } from './core/tripService.js';

export const DAILY_CAP = 20; // confirmation requests for the whole app
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

// [English, Hindi]. Alerts meant only for the passenger (platform, silence, outage) are left out.
const LINES = {
  AT_RISK: ['It is tight: they may miss {train} ({time}).', 'समय कम है: {train} ({time}) छूट सकती है।'],
  LIKELY_MISS: ['They will probably miss {train} ({time}).', '{train} ({time}) शायद छूट जाएगी।'],
  SAFE: ['Good news: they should make {train} ({time}).', 'अच्छी खबर: {train} ({time}) मिल जानी चाहिए।'],
  BACKUP: ['The later train they could catch has changed.', 'बाद की ट्रेन बदल गई है।'],
  CANCELLED_FIRST: ['{first} is reported cancelled or blocked.', '{first} के रद्द या बंद होने की सूचना है।'],
  CANCELLED_NEXT: ['{train} is reported cancelled or blocked.', '{train} के रद्द या बंद होने की सूचना है।'],
  DEADZONE: ['They may be out of network for about {n} min.', 'लगभग {n} मिनट उनका नेटवर्क बंद रह सकता है।'],
};
const OPTION = ['A later option: {backup} at {backupTime}.', 'बाद का विकल्प: {backup}, {backupTime}।'];

export function familyText(trip, alert) {
  const line = LINES[alert.kind];
  if (!line) return null;
  const lang = trip.lang === 'hi' ? 1 : 0;
  const fill = (text) => text.replace(/\{(\w+)\}/g, (_, key) => alert.data?.[key] ?? '');
  const route = trip.places ? `${trip.places.from} → ${trip.places.to}\n` : '';
  const option = alert.data?.backup && ['LIKELY_MISS', 'BACKUP', 'CANCELLED_NEXT'].includes(alert.kind) ? ` ${fill(OPTION[lang])}` : '';
  return `${route}${fill(line[lang])}${option}`;
}

export function createFamilyShare({ repo, mailer, today = () => new Date().toLocaleDateString('en-CA') }) {
  return {
    async invite(tripId, email) {
      const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (address.length > 254 || !EMAIL.test(address)) throw new InputError('Enter a valid email address.');
      const trip = await repo.get(tripId);
      if (!trip || trip.done) throw new InputError('This journey is no longer active.');
      if (trip.family) throw new InputError('This journey is already shared.');

      const day = today();
      const until = Date.now() + 2 * 24 * 60 * 60 * 1000;
      const hash = createHash('sha256').update(address).digest('hex');
      if (!await repo.claim(`limit:address:${hash}:${day}`, 1, until)) {
        throw new InputError('That address was already asked today. Try again tomorrow.');
      }
      if (!await repo.claim(`limit:trip:${tripId}`, 1, until)) throw new InputError('This journey has already used its invitation.');
      // Last, so a request refused for another reason doesn't use up one of the day's places.
      if (!await repo.claim(`limit:all:${day}`, DAILY_CAP, until)) {
        throw new InputError('Family sharing has reached its limit for today.');
      }

      trip.family = { channel: await mailer.invite(tripId, address) };
      await repo.save(trip);
    },

    async send(trip, alert) {
      const text = trip.family && familyText(trip, alert);
      if (text) await mailer.send(trip.family.channel, text);
    },

    async stop(tripId) {
      const trip = await repo.get(tripId);
      if (!trip?.family) return;
      await mailer.close(trip.family.channel);
      delete trip.family;
      await repo.save(trip);
    },
  };
}
