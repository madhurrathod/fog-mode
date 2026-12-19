// Train-data port. Replace with a real running-status API by implementing these four methods.
// getReport must THROW when the service is unreachable, and return null when it simply has no report.
import { stations, trains, scenarios } from './sampleData.js';

export const mockFeed = {
  async getDeadZone(scenarioId) { return scenarios.find((s) => s.id === scenarioId)?.deadZone ?? null; },
  async getStation(code) { return stations[code]; },
  async getTrain(id) { return trains.find((t) => t.id === id) ?? null; },
  async getConnections(from, to) { return trains.filter((t) => t.from === from && t.to === to); },
  async getReport(scenarioId, trainId, now) {
    const scenario = scenarios.find((s) => s.id === scenarioId);
    if (scenario?.outages?.some(([from, to]) => now >= from && now < to)) throw new Error('Live status unreachable');
    const list = scenario?.reports[trainId] ?? [];
    return list.filter((r) => r.observedAt <= now).at(-1) ?? null;
  },
};
