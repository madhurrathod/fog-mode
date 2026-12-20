import { alertText } from '../src/core/i18n.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFamilyShare, familyText, DAILY_CAP } from '../src/familyShare.js';
import { liveMinute } from '../src/core/time.js';
import { createSqliteRepo } from '../src/adapters/sqliteRepo.js';
import { ticketAdvice } from '../src/core/ticket.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, normalCdf } from '../src/core/risk.js';
import { estimateTransfer } from '../src/core/transfer.js';
import { decide, initialAlertState, shouldAsk } from '../src/core/alerts.js';
import { createTripService } from '../src/core/tripService.js';
import { createMemoryRepo } from '../src/adapters/memoryRepo.js';
import { mockFeed } from '../src/adapters/mockFeed.js';
import { scenarios, trains, stations } from '../src/adapters/sampleData.js';

const [first, next] = ['D101', 'D201'].map((id) => trains.find((t) => t.id === id));
const at = (delayMin, now, age = 0, pace = 'normal', extra = {}) => assess({
  first, next, station: stations.CNB, pace, now,
  firstReport: { delayMin, observedAt: now - age }, nextReport: null, ...extra,
});

test('normal CDF sanity', () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-3);
});

test('more delay and slower walking lower the chance', () => {
  assert.ok(at(0, 1100).probability > at(50, 1100).probability);
  assert.ok(at(30, 1100).probability > at(30, 1100, 0, 'slow').probability);
});

test('stale reports widen the range and lower confidence', () => {
  const fresh = at(20, 1100), stale = at(20, 1100, 60);
  assert.ok(stale.spreadMin > fresh.spreadMin);
  assert.equal(stale.confidence, 'low');
});

test('one noisy reading does not alert, two in a row do', () => {
  const reading = { probability: 0.6, arrival: 1300, reportAgeMin: 0, evidence: '1000|-' };
  const one = decide(initialAlertState(), reading, 1000);
  assert.equal(one.alert, null);
  assert.equal(decide(one.state, { ...reading, evidence: '1005|-' }, 1005).alert, 'AT_RISK');
});

test('re-reading one report does not confirm it, but a risk that persists is still told', () => {
  const reading = { probability: 0.6, arrival: 1300, reportAgeMin: 0, evidence: '1000|-' };
  let state = initialAlertState();
  for (const now of [1000, 1000.25, 1001, 1005, 1009]) {
    const r = decide(state, reading, now);
    assert.equal(r.alert, null, `at ${now}`);
    state = r.state;
  }
  assert.equal(decide(state, reading, 1010).alert, 'AT_RISK');
});

test('a near-certain miss alerts immediately', () => {
  const r = decide(initialAlertState(), { probability: 0.02, arrival: 1300, reportAgeMin: 0 }, 1000);
  assert.equal(r.alert, 'LIKELY_MISS');
});

test('hovering around a threshold does not flap', () => {
  let state = { ...initialAlertState(), level: 'AT_RISK' };
  for (const p of [0.82, 0.78, 0.84, 0.79, 0.85]) {
    const r = decide(state, { probability: p, arrival: 1300, reportAgeMin: 0 }, 1000);
    assert.equal(r.alert, null);
    state = r.state;
  }
});

async function replay(id) {
  const s = scenarios.find((x) => x.id === id);
  const sent = [];
  const service = createTripService({ repo: createMemoryRepo(), feed: mockFeed, notifier: { send: async (_, a) => sent.push(a) } });
  const trip = await service.createTrip({ firstId: s.firstId, nextId: s.nextId, scenarioId: s.id });
  let view;
  for (let now = s.start; now <= s.end; now += 5) view = await service.checkTrip(trip.id, now);
  return { kinds: sent.map((a) => a.kind), sent, view };
}

test('scripted evenings behave as described', async () => {
  const fog = await replay('fog');
  assert.ok(fog.kinds.includes('AT_RISK') && fog.kinds.includes('LIKELY_MISS'), fog.kinds.join());
  const recover = await replay('recover');
  assert.ok(recover.kinds.includes('AT_RISK') && recover.kinds.at(-1) === 'SAFE', recover.kinds.join());
  assert.deepEqual((await replay('clear')).kinds, []);
  for (const run of [fog, recover]) console.log(run.sent.map((a) => `${a.at} ${a.text}`).join('\n'));
});

test('a passenger report beats a feed report from the same minute', async () => {
  const service = createTripService({ repo: createMemoryRepo(), feed: mockFeed, notifier: { send: async () => {} } });
  const s = scenarios.find((x) => x.id === 'fog');
  const trip = await service.createTrip({ firstId: s.firstId, nextId: s.nextId, scenarioId: s.id });
  const view = await service.reportDelay(trip.id, 90, s.start);
  assert.equal(view.source, 'you');
  assert.equal(view.level, 'LIKELY_MISS');
});

const transferAt = (fromCoach, toCoach, arrivalMin = 14 * 60) => estimateTransfer({
  station: stations.CNB, first, next, fromPlatform: 1, toPlatform: 7, fromCoach, toCoach, pace: 'normal', arrivalMin,
});

test('coach position and peak hours change the transfer time', () => {
  assert.ok(transferAt(22, 22).mean > transferAt(5, 5).mean + 2);
  assert.ok(transferAt(5, 5, 18 * 60).mean > transferAt(5, 5, 14 * 60).mean);
  assert.ok(transferAt(null, null).sd > transferAt(5, 5).sd);
});

test('an old late report for the connecting train is trusted less', () => {
  const late = (age) => at(60, 1200, 0, 'normal', { nextReport: { delayMin: 30, observedAt: 1200 - age } });
  assert.ok(late(0).departure > late(60).departure);
  assert.ok(late(90).departure === next.dep);
});

test('when live status goes down the last report is kept and the user is told once', async () => {
  const run = await replay('outage');
  assert.equal(run.kinds.filter((k) => k === 'OFFLINE').length, 1, run.kinds.join());
  console.log(run.sent.map((a) => `${a.at} ${a.text}`).join('\n'));

  const service = createTripService({ repo: createMemoryRepo(), feed: mockFeed, notifier: { send: async () => {} } });
  const trip = await service.createTrip({ firstId: 'D101', nextId: 'D201', scenarioId: 'outage' });
  await service.checkTrip(trip.id, 18 * 60 + 30);
  const down = await service.checkTrip(trip.id, 19 * 60 + 30);
  assert.ok(down.offline);
  assert.equal(down.lastReport.delayMin, 35);
  const told = await service.reportDelay(trip.id, 5, 19 * 60 + 35);
  assert.equal(told.source, 'you');
});

test('in a dead zone the estimate uses that section, and the warning comes before it', async () => {
  const zone = scenarios.find((x) => x.id === 'deadzone').deadZone;
  const inZone = (now) => assess({
    first, next, station: stations.CNB, pace: 'normal', now, section: zone,
    firstReport: { delayMin: 20, observedAt: zone.from - 15 }, nextReport: null,
  });
  assert.equal(Math.round(inZone(zone.from).arrival), first.arr + 20);
  assert.equal(Math.round(inZone(zone.to).arrival), first.arr + 35);
  assert.ok(inZone(zone.to).spreadMin > inZone(zone.from).spreadMin);

  const { sent } = await replay('deadzone');
  const warning = sent.find((a) => a.kind === 'DEADZONE');
  assert.ok(warning && warning.at < zone.from);
});

test('inside a dead zone the phone does not repeat that it is offline', async () => {
  const s = scenarios.find((x) => x.id === 'deadzone');
  const repo = createMemoryRepo();
  const sent = [];
  const notifier = { send: async (_, a) => sent.push(a.kind) };
  const offlineFeed = { ...mockFeed, getReport: async () => { throw new Error('No signal'); } };
  const phone = createTripService({ repo, feed: offlineFeed, notifier, section: s.deadZone });
  const trip = await phone.createTrip({ firstId: s.firstId, nextId: s.nextId, scenarioId: s.id });
  for (let now = s.deadZone.from; now < s.deadZone.to; now += 5) await phone.checkTrip(trip.id, now);
  assert.ok(!sent.includes('OFFLINE') && !sent.includes('STALE'), sent.join());
});

test('an on-time train stays reassuring through a long silence', () => {
  for (const age of [0, 30, 60, 90]) assert.ok(at(0, 1100, age).probability > 0.97, `age ${age}`);
  assert.ok(at(35, 1100, 90).probability < at(35, 1100, 0).probability - 0.1);
});

test('ticket advice depends on linked tickets and never offers the old ticket on a later train', async () => {
  assert.match(ticketAdvice('yes')[0], /may be able to claim/);
  assert.match(ticketAdvice('no')[0], /don't count on a refund/i);
  assert.ok(ticketAdvice('unsure', true).some((line) => /Don't board a later train/.test(line)));

  const { sent } = await replay('fog');
  assert.match(sent.find((a) => a.kind === 'LIKELY_MISS').text, /needs a new ticket/);
  const service = createTripService({ repo: createMemoryRepo(), feed: mockFeed, notifier: { send: async () => {} } });
  await assert.rejects(service.createTrip({ firstId: 'D101', nextId: 'D201', linked: 'maybe' }), /linked/);
});

test('a check that changes nothing does not write', async () => {
  const memory = createMemoryRepo();
  let writes = 0;
  const repo = { ...memory, save: async (trip) => { writes += 1; return memory.save(trip); } };
  const service = createTripService({ repo, feed: mockFeed, notifier: { send: async () => {} } });
  const trip = await service.createTrip({ firstId: 'D101', nextId: 'D201', scenarioId: 'clear' });
  await service.checkTrip(trip.id, 16 * 60);
  const settled = writes;
  for (const minute of [5, 10, 15, 20]) await service.checkTrip(trip.id, 16 * 60 + minute);
  assert.equal(writes, settled);
});

test('saved trips survive a restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'fog-'));
  const path = join(folder, 'trips.db');
  const trip = { id: 'a', done: false, createdAt: Date.now(), alerts: [] };
  await createSqliteRepo(path).save(trip);
  await createSqliteRepo(path).save({ ...trip, alerts: ['x'] });
  const reopened = createSqliteRepo(path);
  assert.deepEqual((await reopened.get('a')).alerts, ['x']);
  assert.equal((await reopened.listActive()).length, 1);
  rmSync(folder, { recursive: true });
});

test('every alert can be worded in every language, with nothing left unfilled', async () => {
  const sent = [];
  for (const id of ['fog', 'recover', 'outage', 'deadzone', 'platform']) sent.push(...(await replay(id)).sent);
  assert.ok(new Set(sent.map((a) => a.kind)).size >= 5, [...new Set(sent.map((a) => a.kind))].join());
  for (const alert of sent) {
    for (const lang of ['en', 'hi']) assert.doesNotMatch(alertText(lang, alert.kind, alert.data), /[{}]|undefined|null/);
    assert.match(alertText('hi', alert.kind, alert.data), /[\u0900-\u097F]/);
  }
  assert.equal(ticketAdvice('yes', false, 'hi').length, ticketAdvice('yes').length);
});

test('the passenger is asked for the delay only when news is old or missing and it matters', () => {
  const view = (over = {}) => ({
    result: { probability: 0.6, reportAgeMin: 50 }, lastReport: { observedAt: 1000 },
    departed: false, now: 1050, first: { dep: 960 }, ...over,
  });
  assert.ok(shouldAsk(view()));
  assert.ok(shouldAsk(view({ lastReport: null })));
  assert.ok(!shouldAsk(view({ lastReport: null, now: 900 })), 'before the train leaves');
  assert.ok(!shouldAsk(view({ result: { probability: 0.6, reportAgeMin: 10 } })), 'fresh news');
  assert.ok(!shouldAsk(view({ result: { probability: 0.97, reportAgeMin: 50 } })), 'comfortably safe');
  assert.ok(!shouldAsk(view({ lastReport: { arrived: true } })));
  assert.ok(!shouldAsk(view({ departed: true })));
});

test('a cancelled or blocked train is announced once, and can be taken back', async () => {
  const sent = [];
  const service = createTripService({ repo: createMemoryRepo(), feed: mockFeed, notifier: { send: async (_, a) => sent.push(a.kind) } });
  const make = () => service.createTrip({ firstId: 'D101', nextId: 'D201', scenarioId: 'clear' });
  const now = 16 * 60 + 30;

  const a = await make();
  await service.checkTrip(a.id, now);
  const gone = await service.reportDelay(a.id, 'cancelled', now, 'next');
  assert.equal(gone.level, 'LIKELY_MISS');
  assert.ok(gone.best && gone.best.train.id !== 'D201');
  await service.checkTrip(a.id, now + 5);
  assert.deepEqual(sent, ['CANCELLED_NEXT']);
  const back = await service.reportDelay(a.id, 'running', now + 10, 'next');
  assert.equal(back.cancelled, null);
  assert.equal(back.level, 'SAFE');

  const b = await make();
  const stuck = await service.reportDelay(b.id, 'cancelled', now, 'first');
  assert.equal(stuck.best, null);
  assert.equal(sent.at(-1), 'CANCELLED_FIRST');
});

const ymd = (ahead) => new Date(Date.now() + ahead * 86_400_000).toLocaleDateString('en-CA');

test('a journey booked ahead stays quiet until the day and is not thrown away early', async () => {
  const sent = [];
  const repo = createMemoryRepo();
  const service = createTripService({ repo, feed: mockFeed, notifier: { send: async (_, a) => sent.push(a.kind) } });
  const trip = await service.createTrip({ firstId: 'D101', nextId: 'D201', date: ymd(5) });
  assert.ok(trip.keepUntil > Date.now() + 6 * 86_400_000);

  const [first, next] = [await mockFeed.getTrain('D101'), await mockFeed.getTrain('D201')];
  const now = liveMinute(new Date(), first.dep, next.dep, trip.date);
  assert.ok(now < 0);
  const view = await service.checkTrip(trip.id, now);
  assert.ok(view.upcoming && !view.departed);
  assert.deepEqual(sent, []);

  assert.equal(liveMinute(new Date(2026, 11, 21, 0, 30), 960, 1340, '2026-12-20'), 1470);
  for (const date of [ymd(-3), ymd(200), 'soon']) {
    await assert.rejects(service.createTrip({ firstId: 'D101', nextId: 'D201', date }), /travel date/);
  }
});

test('data sent back by a phone is kept only if it is well formed', async () => {
  const repo = createMemoryRepo();
  const service = createTripService({ repo, feed: mockFeed, notifier: { send: async () => {} } });
  const trip = await service.createTrip({ firstId: 'D101', nextId: 'D201' });
  const good = { at: 990, kind: 'PLATFORM', data: { n: 9, changes: [{ arriving: true, name: 'x', before: 1, after: 2 }] }, text: 'ok' };
  await service.sync(trip.id, {
    alertState: { level: 'AT_RISK', junk: 'y'.repeat(5000) },
    alerts: [good, null, 'bad', { at: 1, kind: 'NOPE' }, { at: 2, kind: 'SAFE', data: { train: {}, changes: 'boom', extra: 'z' }, text: 'w'.repeat(5000) }],
    userReports: { D101: { delayMin: 20, observedAt: 980, extra: 1 }, D201: { delayMin: -5, observedAt: 980 }, other: { delayMin: 1, observedAt: 1 } },
    platforms: { D101: 3, D201: 'seven', other: 2 },
    toldBackup: { nope: true },
  });
  const saved = await repo.get(trip.id);
  assert.equal(saved.alertState.junk, undefined);
  assert.deepEqual(saved.alerts.map((a) => a.kind), ['PLATFORM', 'SAFE']);
  assert.equal(saved.alerts[0].data.changes[0].after, 2);
  assert.equal(saved.alerts[1].text.length, 500);
  assert.equal(saved.alerts[1].data.changes, undefined);
  assert.doesNotThrow(() => saved.alerts.forEach((a) => alertText('en', a.kind, a.data)));
  assert.deepEqual(saved.userReports, { D101: { delayMin: 20, observedAt: 980 } });
  assert.deepEqual(saved.platforms, { D101: 3 });
  assert.equal(saved.toldBackup, null);
  await assert.rejects(service.sync(trip.id, { alertState: { level: 'HACK' }, alerts: [] }), /Invalid phone data/);
});

test('an ended journey is no longer watched or notified', async () => {
  const repo = createMemoryRepo();
  const service = createTripService({ repo, feed: mockFeed, notifier: { send: async () => {} }, validPush: () => true });
  const trip = await service.createTrip({ firstId: 'D101', nextId: 'D201' });
  await service.setPush(trip.id, { endpoint: 'https://example.test/x', keys: { p256dh: 'a', auth: 'b' } });
  await service.endTrip(trip.id);
  assert.equal((await repo.get(trip.id)).push, undefined);
  assert.deepEqual(await repo.listActive(), []);
});

test('family sharing is limited, speaks only of what matters, and ends with the journey', async () => {
  const repo = createMemoryRepo();
  const mail = [];
  const mailer = {
    invite: async (id, email, tag) => { mail.push(['invite', email]); return `${id}-${tag}`; },
    send: async (_, text) => mail.push(['send', text]),
    close: async () => mail.push(['close']),
  };
  const family = createFamilyShare({ repo, mailer, today: () => '2026-12-20' });
  const service = createTripService({ repo, feed: mockFeed, notifier: { send: (trip, alert) => family.send(trip, alert) } });
  const make = () => service.createTrip({ firstId: 'D101', nextId: 'D201' });

  const trip = await make();
  await assert.rejects(family.invite(trip.id, 'not-an-address'), /valid email/);
  await family.invite(trip.id, ' Home@Example.test ');
  assert.deepEqual(mail, [['invite', 'home@example.test']]);
  assert.doesNotMatch(JSON.stringify(await repo.get(trip.id)), /example\.test/);
  await family.invite(trip.id, 'home@example.test'); // send again: the channel stays
  assert.equal(mail.at(-1)[0], 'invite');
  await family.invite(trip.id, 'typo-fixed@example.test'); // a new address replaces the old channel
  assert.deepEqual(mail.at(-1), ['close']);
  await assert.rejects(family.invite(trip.id, 'fourth@example.test'), /all three invitations/);
  await family.invite((await make()).id, 'home@example.test');
  await assert.rejects(family.invite((await make()).id, 'home@example.test'), /three times today/);

  await service.reportDelay(trip.id, 'cancelled', 960, 'next');
  assert.equal(mail.at(-1)[0], 'send');
  assert.match(mail.at(-1)[1], /cancelled or blocked/);
  assert.equal(familyText(trip, { kind: 'STALE', data: {} }), null);

  await family.stop(trip.id);
  assert.deepEqual(mail.at(-1), ['close']);
  assert.equal((await repo.get(trip.id)).family, undefined);
  await assert.rejects(family.invite(trip.id, 'third@example.test'), /all three invitations/);

  const used = mail.filter(([kind]) => kind === 'invite').length;
  for (let i = used; i < DAILY_CAP; i += 1) await family.invite((await make()).id, `p${i}@example.test`);
  await assert.rejects(family.invite((await make()).id, 'last@example.test'), /limit for today/);
});

test('the saved database holds a limit across a restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'fog-'));
  const path = join(folder, 'trips.db');
  const until = Date.now() + 60_000;
  assert.ok(await createSqliteRepo(path).claim('k', 2, until));
  assert.ok(await createSqliteRepo(path).claim('k', 2, until));
  assert.ok(!await createSqliteRepo(path).claim('k', 2, until));
  rmSync(folder, { recursive: true });
});
