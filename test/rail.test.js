// Needs the index: run `npm run build-data` first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { railFeed } from '../src/adapters/railFeed.js';
import { createTripService } from '../src/core/tripService.js';
import { createMemoryRepo } from '../src/adapters/memoryRepo.js';

const journeys = [['22424', 'NDLS', 'CNB', 'LKO'], ['12175', 'HWH', 'DHN', 'PNBE'], ['12933', 'BCT', 'ST', 'ADI'], ['12578', 'MAS', 'BZA', 'HYB']];

test('search finds trains and stations', () => {
  assert.ok(railFeed.searchTrains('rajdhani').length > 0);
  assert.equal(railFeed.searchStations('LKO')[0].code, 'LKO');
  assert.equal(railFeed.getRoute('__proto__'), null);
});

test('every example journey runs through every simulated evening', async () => {
  for (const [number, board, change, dest] of journeys) {
    const firstId = `${number}~${board}~${change}~0`;
    const first = await railFeed.getTrain(firstId);
    assert.ok(first && first.arr > first.dep, firstId);
    const connections = await railFeed.getConnections(change, dest, first.arr);
    const next = connections.find((t) => t.number !== number && t.dep - first.arr >= 45);
    assert.ok(next, `no connection for ${number}`);

    for (const { id } of railFeed.patterns()) {
      const service = createTripService({ repo: createMemoryRepo(), feed: railFeed, notifier: { send: async () => {} } });
      const scenarioId = `${id}|${firstId}|${next.id}`;
      const { start, end } = railFeed.getScenario(scenarioId);
      const trip = await service.createTrip({ firstId, nextId: next.id, scenarioId });
      let view;
      for (let now = start; now <= end; now += 5) view = await service.checkTrip(trip.id, now);
      assert.ok(view.result.probability >= 0 && view.result.probability <= 1);
      if (id === 'fog') assert.ok(view.alerts.some((a) => a.kind === 'LIKELY_MISS'), `${number} never warned`);
      if (id === 'clear') assert.deepEqual(view.alerts.filter((a) => a.kind !== 'DEADZONE'), [], `${number} ${JSON.stringify(view.alerts)}`);
    }
  }
});

test('backups leave after the planned train, and a changed backup is announced', async () => {
  const firstId = '22424~NDLS~CNB~0';
  const first = await railFeed.getTrain(firstId);
  const next = (await railFeed.getConnections('CNB', 'LKO', first.arr)).find((t) => t.dep - first.arr >= 45);
  const service = createTripService({ repo: createMemoryRepo(), feed: railFeed, notifier: { send: async () => {} } });
  const trip = await service.createTrip({ firstId, nextId: next.id });
  const early = await service.reportDelay(trip.id, 60, first.dep);
  assert.ok(early.options.every((o) => o.departure > next.dep));
  const told = early.best.train.id;
  const later = await service.reportDelay(trip.id, 90, first.dep + 30);
  assert.notEqual(later.best.train.id, told);
  assert.equal(later.alerts.at(-1).kind, 'BACKUP');
});

test('a platform change is announced once, with the new time to change', async () => {
  const firstId = '22424~NDLS~CNB~0';
  const first = await railFeed.getTrain(firstId);
  const next = (await railFeed.getConnections('CNB', 'LKO', first.arr)).find((t) => t.dep - first.arr >= 45);
  const sent = [];
  const service = createTripService({ repo: createMemoryRepo(), feed: railFeed, notifier: { send: async (_, a) => sent.push(a) } });
  const scenarioId = `platform|${firstId}|${next.id}`;
  const { start, end } = railFeed.getScenario(scenarioId);
  const trip = await service.createTrip({ firstId, nextId: next.id, scenarioId });
  let view;
  for (let now = start; now <= end; now += 5) view = await service.checkTrip(trip.id, now);
  const changes = sent.filter((a) => a.kind === 'PLATFORM');
  assert.equal(changes.length, 1);
  assert.match(changes[0].text, /platform 6, not 1\. Allow \d+ min/);
  assert.equal(view.platforms.to, 6);
});

test('trains can be browsed from a station, next departure first', () => {
  const found = railFeed.searchTrains('', 'NDLS', 14 * 60);
  assert.ok(found.length > 20);
  const waits = found.map((t) => ((t.dep % 1440) - 840 + 1440) % 1440);
  assert.deepEqual(waits, [...waits].sort((a, b) => a - b));
  assert.ok(railFeed.searchTrains('22424', 'NDLS', 0).some((t) => t.number === '22424'));
  assert.equal(railFeed.searchTrains('22424', 'LKO', 0).length, 0);
});
