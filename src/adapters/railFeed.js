// Real 2016 timetable (datameet/railways, CC0) with scripted delays on top.
// Platforms and coach counts are not in the data, so they are treated as unknown or assumed.
import { readFileSync } from 'node:fs';
import { scenarios as patterns, stations as sketched } from './sampleData.js';

const data = JSON.parse(readFileSync(new URL('../../data/processed/rail.json', import.meta.url)));
const ASSUMED_COACHES = 18;

const calls = new Map(); // station code -> [train number, stop index]
for (const [number, train] of Object.entries(data.trains)) {
  train.stops.forEach(([code], i) => {
    if (!calls.has(code)) calls.set(code, []);
    calls.get(code).push([number, i]);
  });
}

/** One train between two of its halts. `day` shifts it relative to the travel day. */
function leg(number, from, to, day) {
  const train = data.trains[number];
  const i = train?.stops.findIndex((s) => s[0] === from) ?? -1;
  const stop = i < 0 ? null : train.stops.slice(i + 1).find((s) => s[0] === to);
  if (!stop || train.stops[i][2] == null || stop[1] == null || !Number.isInteger(day)) return null;
  const scheduled = train.stops[i][2];
  const dep = (scheduled % 1440) + day * 1440;
  return {
    id: `${number}~${from}~${to}~${day}`, number, name: `${number} ${train.name}`, from, to,
    dep, arr: dep + stop[1] - scheduled, platform: null, coaches: ASSUMED_COACHES,
    typicalDelay: { mean: 15, sd: 20 },
  };
}

function station(code) {
  const known = sketched[code] ?? (code === 'ALD' ? sketched.PRYJ : null);
  return {
    ...(known ?? {
      platforms: 6, bridges: [220], stairsSec: 90, metresPerPlatform: 16, alightMin: 1.5,
      peakFactor: 1.4, peakHours: [[7, 11], [17, 22]],
    }),
    name: data.stations[code] ?? code,
    generic: !known,
  };
}

/**
 * The demo scripts were written for a 310-minute run arriving at 21:10. Re-time them
 * around any train's arrival, squeezing them for shorter journeys.
 */
function scenario(id) {
  const [patternId, firstId, nextId] = String(id).split('|');
  const pattern = patterns.find((p) => p.id === patternId);
  const first = parse(firstId);
  const next = parse(nextId);
  if (!pattern || !first || !next) return null;

  const squeeze = Math.min(1, (first.arr - first.dep) / 310);
  const at = (original) => Math.round(first.arr + (original - 1270) * squeeze);
  const retime = (list = []) => list.map((r) => ({ ...r, observedAt: r.arrived ? first.arr + r.delayMin : at(r.observedAt) }));
  const zone = pattern.deadZone;
  return {
    id, name: pattern.name, firstId, nextId,
    start: at(960),
    end: Math.max(first.arr + 60, Math.min(next.dep + 40, first.arr + 140)),
    reports: { [firstId]: retime(pattern.reports.D101), [nextId]: retime(pattern.reports.D201) },
    outages: (pattern.outages ?? []).map(([from, to]) => [at(from), at(to)]),
    deadZone: zone ? { from: at(zone.from), to: at(zone.to), loss: zone.loss } : null,
  };
}

function parse(id) {
  const [number, from, to, day] = String(id).split('~');
  return Object.hasOwn(data.trains, number) ? leg(number, from, to, Number(day)) : null;
}

export const railFeed = {
  async getStation(code) { return station(code); },
  async getTrain(id) { return parse(id); },

  /** Direct trains leaving `from` after `after`, soonest first. */
  async getConnections(from, to, after = 0, limit = 30) {
    const found = [];
    for (const [number, i] of calls.get(from) ?? []) {
      const stops = data.trains[number].stops;
      const scheduled = stops[i][2];
      if (scheduled == null || !stops.slice(i + 1).some((s) => s[0] === to)) continue;
      const day = Math.floor((after - (scheduled % 1440)) / 1440) + 1;
      const train = leg(number, from, to, day);
      if (train) found.push(train);
    }
    return found.sort((a, b) => a.dep - b.dep).slice(0, limit);
  },

  async getReport(scenarioId, trainId, now) {
    const s = scenario(scenarioId);
    if (s?.outages.some(([from, to]) => now >= from && now < to)) throw new Error('Live status unreachable');
    return s?.reports[trainId]?.filter((r) => r.observedAt <= now).at(-1) ?? null;
  },

  async getDeadZone(scenarioId) { return scenario(scenarioId)?.deadZone ?? null; },

  // Used by the search screen.
  getScenario: scenario,
  patterns: () => patterns.map(({ id, name }) => ({ id, name })),
  stationName: (code) => data.stations[code] ?? code,
  searchTrains(query, from = '', after = 0) {
    const q = query.trim().toLowerCase();
    if (from) {
      // Trains you can board at this station, the next departure first.
      const wait = (dep) => ((dep % 1440) - after + 1440) % 1440;
      return (calls.get(from) ?? [])
        .map(([number, i]) => ({ number, train: data.trains[number], i }))
        .filter(({ number, train, i }) => i < train.stops.length - 1 && train.stops[i][2] != null &&
          (number.startsWith(q) || train.name.toLowerCase().includes(q)))
        .map(({ number, train, i }) => ({
          number, name: train.name, dep: train.stops[i][2],
          from: data.stations[from], to: data.stations[train.stops.at(-1)[0]],
        }))
        .sort((a, b) => wait(a.dep) - wait(b.dep))
        .slice(0, 100);
    }
    if (q.length < 2) return [];
    return Object.entries(data.trains)
      .filter(([number, t]) => number.startsWith(q) || t.name.toLowerCase().includes(q))
      .slice(0, 50)
      .map(([number, t]) => ({ number, name: t.name, from: data.stations[t.stops[0][0]], to: data.stations[t.stops.at(-1)[0]] }));
  },
  searchStations(query) {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const rank = ([code, name]) => (code.toLowerCase() === q ? 0 : name.toLowerCase().startsWith(q) ? 1 : 2);
    return Object.entries(data.stations)
      .filter(([code, name]) => code.toLowerCase() === q || name.toLowerCase().includes(q))
      .sort((a, b) => rank(a) - rank(b) || (calls.get(b[0])?.length ?? 0) - (calls.get(a[0])?.length ?? 0))
      .slice(0, 50)
      .map(([code, name]) => ({ code, name }));
  },
  getRoute(number) {
    if (!Object.hasOwn(data.trains, number)) return null;
    const train = data.trains[number];
    return { number, name: train.name, stops: train.stops.map(([code, arr, dep]) => ({ code, name: data.stations[code], arr, dep })) };
  },
};
