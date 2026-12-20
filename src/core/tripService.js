// Use cases. Talks only to the injected ports: repo, feed, notifier.
import { assess } from './risk.js';
import { PACE } from './transfer.js';
import { decide, initialAlertState, LEVELS } from './alerts.js';
import { toClock, daysSince } from './time.js';
import { LINKED } from './ticket.js';
import { alertText, LANGUAGES } from './i18n.js';

export class InputError extends Error {}

// What comes back from a phone is untrusted: keep only known fields of the expected type and size.
const ALERT_KINDS = [...LEVELS, 'STALE', 'OFFLINE', 'DEADZONE', 'PLATFORM', 'BACKUP', 'CANCELLED_FIRST', 'CANCELLED_NEXT'];
const DATA_TEXT = ['first', 'train', 'time', 'backup', 'backupTime', 'station'];
const num = (v) => (Number.isFinite(v) ? v : null);
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
const obj = (v) => (v && typeof v === 'object' ? v : {});

function cleanData(data) {
  const d = obj(data);
  const clean = Object.fromEntries(DATA_TEXT.map((key) => [key, str(d[key])]));
  for (const key of ['n', 'extra']) if (Number.isFinite(d[key])) clean[key] = d[key];
  if (Array.isArray(d.changes)) {
    clean.changes = d.changes.slice(0, 2).map(obj).map((c) => (
      { arriving: c.arriving === true, name: str(c.name), before: num(c.before), after: num(c.after) }));
  }
  return clean;
}

const cleanAlerts = (alerts) => alerts.slice(-100).map(obj)
  .filter((a) => ALERT_KINDS.includes(a.kind) && Number.isFinite(a.at))
  .map((a) => ({ at: a.at, kind: a.kind, data: cleanData(a.data), text: str(a.text, 500) ?? '' }));

const cleanState = (s) => ({
  level: s.level,
  pending: LEVELS.includes(s.pending) ? s.pending : null,
  pendingCount: num(s.pendingCount) ?? 0,
  pendingSince: num(s.pendingSince),
  pendingEvidence: str(s.pendingEvidence, 40),
  lastStaleAt: num(s.lastStaleAt),
  offlineWarned: s.offlineWarned === true,
});

/** Entries for this journey's two trains only, each passed through `clean`, which returns null to drop one. */
const perTrain = (trip, values, clean) => Object.fromEntries([trip.firstId, trip.nextId]
  .map((id) => [id, clean(obj(values)[id])]).filter(([, value]) => value != null));
const cleanReport = (r) => (r && Number.isFinite(r.observedAt) && r.delayMin >= 0 && r.delayMin <= 1440 && Number.isFinite(r.delayMin)
  ? { delayMin: r.delayMin, observedAt: r.observedAt } : null);
const cleanPlatform = (p) => (Number.isInteger(p) && p >= 1 && p <= 50 ? p : null);

const GOOD_ENOUGH = 0.8;
const PARALLEL_CHECKS = 50;
const BACKUP_GONE_BELOW = 0.6; // lower than GOOD_ENOUGH, so the advice doesn't flip back and forth
const FEED_TIMEOUT_MS = 3000;

const newest = (reports) => reports.filter(Boolean)
  .sort((a, b) => Number(!!b.arrived) - Number(!!a.arrived) || b.observedAt - a.observedAt)[0] ?? null;

// `section` is set only on the phone while it is inside a dead zone.
export function createTripService({ repo, feed, notifier, section = null, validPush = () => false }) {
  async function createTrip({ firstId, nextId, pace = 'normal', fromCoach = null, toCoach = null, linked = 'unsure', lang = 'en', scenarioId = null, date = null }) {
    const first = await feed.getTrain(firstId);
    const next = await feed.getTrain(nextId);
    if (!first || !next) throw new InputError('Pick both trains.');
    if (first.to !== next.from) throw new InputError('The second train must start where the first one ends.');
    if (!LINKED.includes(linked)) throw new InputError('Say whether your tickets are linked: yes, no or unsure.');
    if (!PACE[pace]) throw new InputError('Unknown walking pace.');
    for (const [coach, train] of [[fromCoach, first], [toCoach, next]]) {
      if (coach != null && !(Number.isInteger(coach) && coach >= 1 && coach <= train.coaches)) {
        throw new InputError(`Coach must be between 1 and ${train.coaches}, or left blank.`);
      }
    }
    if (date != null) {
      // Yesterday is allowed, for an overnight journey already under way.
      const ahead = /^\d{4}-\d{2}-\d{2}$/.test(date) ? -daysSince(new Date(), date) : NaN;
      if (!(ahead >= -1 && ahead <= 120)) throw new InputError('Pick a travel date from today to four months ahead.');
    }
    if (next.dep <= first.arr) throw new InputError('The second train leaves before the first one arrives.');

    // Kept on the trip so the phone can show the route without a network.
    const places = {
      from: (await feed.getStation(first.from))?.name ?? first.from,
      to: (await feed.getStation(next.to))?.name ?? next.to,
    };

    // Kept for two days after the journey ends, which may be long after it was set up.
    const ends = date ? Date.parse(`${date}T00:00:00`) + next.dep * 60_000 : 0;

    const trip = {
      date,
      keepUntil: Math.max(Date.now(), ends) + 2 * 24 * 60 * 60 * 1000,
      places,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      platforms: {},      // last platform seen per train, to notice a change
      firstId, nextId, pace, fromCoach, toCoach, linked, scenarioId,
      lang: Object.hasOwn(LANGUAGES, lang) ? lang : 'en',
      alertState: initialAlertState(),
      userReports: {},
      cancelled: {},      // { first, next }: the passenger says that train is cancelled or blocked
      cancelTold: null,
      lastKnown: {},      // last good feed report per train, used when the feed is down
      offlineSince: null,
      zoneWarned: false,
      toldBackup: null,
      checked: false,     // has this trip had its first answer yet
      alerts: [],
      done: false,
    };
    await repo.save(trip);
    return trip;
  }

  async function load(id) {
    const trip = await repo.get(id);
    if (!trip) throw new InputError('Trip not found.');
    return trip;
  }

  /**
   * Best information about one train right now. If the feed fails or hangs,
   * fall back to the last report we saved, and say that we are offline.
   */
  async function lookup(trip, trainId, now) {
    let live = null;
    let offline = false;
    let timer;
    try {
      live = await Promise.race([
        feed.getReport(trip.scenarioId, trainId, now),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Feed timeout')), FEED_TIMEOUT_MS); }),
      ]);
      // A report without a platform doesn't mean the platform was withdrawn.
      if (live) trip.lastKnown[trainId] = { ...live, platform: live.platform ?? trip.lastKnown[trainId]?.platform };
    } catch {
      offline = true;
    } finally {
      clearTimeout(timer);
    }
    const mine = trip.userReports[trainId]?.observedAt <= now ? trip.userReports[trainId] : null;
    const chosen = newest([mine, live, trip.lastKnown[trainId]]);
    const platform = trip.lastKnown[trainId]?.platform;
    const report = chosen && platform != null ? { ...chosen, platform: chosen.platform ?? platform } : chosen;
    return { report, offline, source: chosen ? (chosen === mine ? 'you' : 'feed') : null };
  }

  async function alternatives(trip, context, currentNext, now, nextGone = false) {
    const { first, station } = context;
    const services = await feed.getConnections(first.to, currentNext.to, first.arr);
    const options = [];
    for (const train of services) {
      // A backup must leave after the train it replaces, or it is no use once that one is gone.
      if (train.id === currentNext.id || train.dep <= now || (!nextGone && train.dep <= currentNext.dep)) continue;
      const { report: nextReport } = await lookup(trip, train.id, now);
      // Your booked coach belongs to the original train, so assume any coach on a backup.
      const r = assess({ first, next: train, station, pace: trip.pace, fromCoach: trip.fromCoach, firstReport: context.firstReport, nextReport, section, now });
      options.push({ train, probability: r.probability, departure: r.departure });
    }
    options.sort((a, b) => a.departure - b.departure);
    const best = options.find((o) => o.probability >= GOOD_ENOUGH) ?? null;
    return { options, best };
  }

  /** An alert keeps the facts, so each screen can word it in its reader's language. */
  function makeAlert(kind, now, trip, { first, next, result, best }, extra = {}) {
    const data = {
      first: first.name, train: next.name, time: toClock(result.departure),
      backup: best?.train.name ?? null, backupTime: best ? toClock(best.departure) : null,
      ...extra,
    };
    return { at: now, kind, data, text: alertText(trip.lang, kind, data) };
  }

  /** One evaluation of one trip. EventBridge calls this on a schedule in AWS. */
  async function checkTrip(id, now, decideOptions = {}) {
    const trip = await load(id);
    const before = JSON.stringify(trip);
    const first = await feed.getTrain(trip.firstId);
    const next = await feed.getTrain(trip.nextId);
    const station = await feed.getStation(first.to);

    const one = await lookup(trip, first.id, now);
    const two = await lookup(trip, next.id, now);
    const offline = one.offline || two.offline;
    trip.offlineSince = offline ? (trip.offlineSince ?? now) : null;

    const firstReport = one.report;
    const result = assess({
      first, next, station, pace: trip.pace, fromCoach: trip.fromCoach, toCoach: trip.toCoach,
      firstReport, nextReport: two.report, section, now,
    });
    const upcoming = Boolean(trip.date) && now < 0; // the travel day hasn't started
    result.offlineMin = offline ? now - trip.offlineSince : 0;
    result.lastReportAt = firstReport?.observedAt ?? null;
    // Which reports this answer rests on, so the alert rules can tell new news from a re-read.
    result.evidence = [firstReport, two.report].map((r) => r?.observedAt ?? '-').join('|');
    const cancelled = trip.cancelled?.first ? 'first' : trip.cancelled?.next ? 'next' : null;
    if (cancelled) result.probability = 0;
    // If your first train isn't coming, we don't know when you can reach the change station, so suggest nothing.
    const found = cancelled === 'first' ? { options: [], best: null }
      : await alternatives(trip, { first, station, firstReport }, next, now, cancelled === 'next');
    const { options } = found;
    // Screen and messages give the same advice: keep the backup you were told about until it looks poor.
    const told = options.find((o) => o.train.id === trip.toldBackup);
    const best = told && told.probability >= BACKUP_GONE_BELOW ? told : found.best;

    // Once the second train has gone there is nothing left to predict or alert on.
    const departed = !cancelled && now >= result.departure;
    let alert = null;
    if (!departed && !trip.done && !decideOptions.readOnly) {
      if (cancelled) {
        // A cancellation is not a matter of odds: say it once, straight away.
        if (trip.cancelTold !== cancelled) {
          alert = makeAlert(cancelled === 'first' ? 'CANCELLED_FIRST' : 'CANCELLED_NEXT', now, trip, { first, next, result, best }, { station: station.name });
          trip.alerts.push(alert);
          trip.cancelTold = cancelled;
          trip.alertState = { ...trip.alertState, level: 'LIKELY_MISS', pending: null, pendingCount: 0 };
          if (best) trip.toldBackup = best.train.id;
        }
      } else if (!upcoming) {
        // The first answer has nothing earlier to compare with, so it is not held back for a second reading.
        const decision = decide(trip.alertState, result, now, trip.checked ? decideOptions : { confirmed: true });
        trip.alertState = decision.state;
        // In a known dead zone you were already told, so only a change in risk is worth a message.
        const expected = section && (decision.alert === 'STALE' || decision.alert === 'OFFLINE');
        if (decision.alert && !expected) {
          alert = makeAlert(decision.alert, now, trip, { first, next, result, best }, { n: Math.round(result.reportAgeMin ?? 0) });
          trip.alerts.push(alert);
          if (best && ['AT_RISK', 'LIKELY_MISS'].includes(decision.alert)) trip.toldBackup = best.train.id;
        }
      }
      // If the backup you were told about is slipping away too, say which one to take now.
      if (!alert && trip.alertState.level === 'LIKELY_MISS' && trip.toldBackup && best &&
        best.train.id !== trip.toldBackup) {
        trip.toldBackup = best.train.id;
        alert = makeAlert('BACKUP', now, trip, { first, next, result, best });
        trip.alerts.push(alert);
      }
      trip.checked = true;
      // Speak before the signal goes, while the message can still arrive.
      const zone = await feed.getDeadZone?.(trip.scenarioId);
      if (zone && !trip.zoneWarned && now < zone.from && zone.from - now <= 15) {
        trip.zoneWarned = true;
        const warning = makeAlert('DEADZONE', now, trip, { first, next, result, best }, { n: zone.to - zone.from });
        trip.alerts.push(warning);
        await notifier.send(trip, warning);
      }
    }
    const changes = [];
    for (const [train, report, arriving] of [[first, one.report, true], [next, two.report, false]]) {
      const before = trip.platforms[train.id];
      const after = report?.platform;
      if (after == null) continue;
      if (before != null && before !== after && !departed) changes.push({ arriving, name: train.name, before, after });
      trip.platforms[train.id] = after;
    }
    let platformAlert = null;
    if (changes.length && !decideOptions.readOnly) {
      const needs = Math.round(result.transferMin);
      const extra = trip.lastTransfer == null ? 0 : needs - Math.round(trip.lastTransfer);
      platformAlert = makeAlert('PLATFORM', now, trip, { first, next, result, best }, { changes, n: needs, extra });
      trip.alerts.push(platformAlert);
    }
    trip.lastTransfer = result.transferMin;
    trip.done = trip.done || now >= result.departure;
    // Most checks change nothing, and a write is the expensive part.
    if (!decideOptions.readOnly && JSON.stringify(trip) !== before) await repo.save(trip);
    for (const sent of [platformAlert, alert]) if (sent) await notifier.send(trip, sent);

    return {
      tripId: trip.id, family: Boolean(trip.family), cancelled, upcoming, date: trip.date ?? null,
      path: [trip.places?.from ?? first.from, station.name, trip.places?.to ?? next.to], linked: trip.linked, now, first, next, station, result, departed,
      level: trip.alertState.level,
      options, best,
      source: one.source,
      lastReport: firstReport,
      nextReport: two.report,
      offline,
      platforms: { from: one.report?.platform ?? null, to: two.report?.platform ?? null },
      alerts: trip.alerts,
    };
  }

  /** What you see from the train or on the station board. Works even when the feed is down. */
  async function reportDelay(id, delayMin, now, which = 'first') {
    // Besides a number of minutes: 'cancelled' (also blocked) and 'running' (takes that back).
    const status = delayMin === 'cancelled' || delayMin === 'running';
    if (!status && (!Number.isFinite(delayMin) || delayMin < 0 || delayMin > 1440)) {
      throw new InputError('Delay must be between 0 and 1440 minutes.');
    }
    if (which !== 'first' && which !== 'next') throw new InputError('Unknown train.');
    const trip = await load(id);
    trip.cancelled = { ...trip.cancelled, [which]: delayMin === 'cancelled' };
    if (!trip.cancelled.first && !trip.cancelled.next) trip.cancelTold = null;
    if (!status) trip.userReports[which === 'first' ? trip.firstId : trip.nextId] = { delayMin, observedAt: now };
    await repo.save(trip);
    // First-hand news needs no second reading.
    return checkTrip(id, now, { confirmed: true });
  }

  /** Take back what the phone worked out while it had no signal. */
  async function sync(id, phone) {
    const trip = await load(id);
    if (!phone || !LEVELS.includes(phone.alertState?.level) || !Array.isArray(phone.alerts)) {
      throw new InputError('Invalid phone data.');
    }
    Object.assign(trip, {
      alertState: cleanState(phone.alertState),
      alerts: cleanAlerts(phone.alerts),
      userReports: perTrain(trip, phone.userReports, cleanReport),
      platforms: { ...trip.platforms, ...perTrain(trip, phone.platforms, cleanPlatform) },
      toldBackup: str(phone.toldBackup, 80) ?? trip.toldBackup,
      cancelled: { first: phone.cancelled?.first === true, next: phone.cancelled?.next === true },
      cancelTold: ['first', 'next'].includes(phone.cancelTold) ? phone.cancelTold : null,
      checked: true,
    });
    await repo.save(trip);
  }

  async function checkAll(now) {
    const active = await repo.listActive();
    const results = [];
    // A fixed number at a time, so a busy evening can't open thousands of requests at once.
    for (let i = 0; i < active.length; i += PARALLEL_CHECKS) {
      results.push(...await Promise.all(active.slice(i, i + PARALLEL_CHECKS).map((t) => checkTrip(t.id, now))));
    }
    return results;
  }

  /** Where to send this journey's notifications. Validated by the caller's adapter. */
  async function setPush(id, subscription) {
    if (!validPush(subscription)) throw new InputError('This browser cannot receive notifications here.');
    const trip = await load(id);
    trip.push = { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } };
    await repo.save(trip);
  }

  /** The passenger ended the journey: stop watching it and drop the phone's push address. */
  async function endTrip(id) {
    const trip = await load(id);
    trip.done = true;
    delete trip.push;
    await repo.save(trip);
  }

  async function setClock(id, now) {
    const trip = await load(id);
    if (!trip.scenarioId || trip.clock === now) return;
    trip.clock = now;
    await repo.save(trip);
  }

  return { endTrip, setPush, setClock, createTrip, getTrip: load, listActive: () => repo.listActive(), checkTrip, reportDelay, sync, checkAll };
}
