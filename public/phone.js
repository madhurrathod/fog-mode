// The "phone" side: the same logic as the server, fed only by what was saved before the signal went.
import { createTripService } from '/shared/core/tripService.js';
import { createMemoryRepo } from '/shared/adapters/memoryRepo.js';

export async function createPhone({ trip, zone, trains, stations }) {
  const repo = createMemoryRepo();
  await repo.save(trip);
  const feed = {
    async getStation(code) { return stations[code]; },
    async getTrain(id) { return trains.find((t) => t.id === id) ?? null; },
    async getConnections(from, to) { return trains.filter((t) => t.from === from && t.to === to); },
    async getReport() { throw new Error('No signal'); },
  };
  const service = createTripService({ repo, feed, notifier: { async send() {} }, section: zone });
  return {
    check: (now) => service.checkTrip(trip.id, now),
    report: (delayMin, now, which) => service.reportDelay(trip.id, delayMin, now, which),
    state: () => repo.get(trip.id),
  };
}
