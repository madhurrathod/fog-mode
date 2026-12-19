// How long from your seat on one train to the door of your coach on the next.
// Built from parts, so each factor can later be replaced with measured data.

export const PACE = {
  fast: { speed: 1.4, stairs: 0.8, label: 'Fast walker, light bags' },
  normal: { speed: 1.1, stairs: 1, label: 'Normal pace' },
  slow: { speed: 0.7, stairs: 1.7, label: 'Heavy luggage, kids or elders' },
};

export const COACH_METRES = 24;
const BOARDING_BUFFER_MIN = 2; // be at the door before the train starts moving

export function crowdAt(station, minute) {
  const hour = Math.floor((((minute % 1440) + 1440) % 1440) / 60);
  const peak = station.peakHours.some(([from, to]) => hour >= from && hour < to);
  return peak ? { peak, factor: station.peakFactor } : { peak, factor: 1 };
}

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const average = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Walking seconds for one known combination, using whichever foot overbridge is quickest. */
function route(station, pace, fromCoach, toCoach, gap) {
  const at = (coach) => (coach - 0.5) * COACH_METRES; // metres from the engine end
  if (gap === 0) return { walk: Math.abs(at(fromCoach) - at(toCoach)) / pace.speed, stairs: 0 };
  return station.bridges
    .map((bridge) => ({
      walk: (Math.abs(at(fromCoach) - bridge) + Math.abs(bridge - at(toCoach)) + gap * station.metresPerPlatform) / pace.speed,
      stairs: station.stairsSec * pace.stairs,
    }))
    .sort((a, b) => a.walk + a.stairs - (b.walk + b.stairs))[0];
}

/**
 * Coaches and platforms may be unknown (null). The mean then averages every possibility
 * and the standard deviation covers how much they differ.
 */
function compute({ station, first, next, fromPlatform, toPlatform, fromCoach, toCoach, pace, arrivalMin }) {
  const person = PACE[pace] ?? PACE.normal;
  const crowd = crowdAt(station, arrivalMin);
  const fromCoaches = fromCoach ? [fromCoach] : range(first.coaches);
  const toCoaches = toCoach ? [toCoach] : range(next.coaches);
  const gaps = fromPlatform != null && toPlatform != null
    ? [Math.abs(fromPlatform - toPlatform)]
    : range(station.platforms).map((p) => Math.abs(p - (fromPlatform ?? toPlatform ?? 1)));

  const samples = [];
  for (const a of fromCoaches) for (const b of toCoaches) for (const gap of gaps) samples.push(route(station, person, a, b, gap));

  const walk = (average(samples.map((s) => s.walk)) * crowd.factor) / 60;
  const stairs = (average(samples.map((s) => s.stairs)) * crowd.factor) / 60;
  const alight = (station.alightMin * crowd.factor);
  const mean = alight + walk + stairs + BOARDING_BUFFER_MIN;

  const totals = samples.map((s) => ((s.walk + s.stairs) * crowd.factor) / 60);
  const centre = average(totals);
  const unknownSd = Math.sqrt(average(totals.map((t) => (t - centre) ** 2)));
  const everydaySd = mean * (crowd.peak ? 0.3 : 0.2);

  return {
    mean,
    sd: Math.hypot(unknownSd, everydaySd),
    parts: { alight, walk, stairs, boarding: BOARDING_BUFFER_MIN },
    peak: crowd.peak,
  };
}

// Backups in one check, and passengers on the same journey, ask the same question again and again.
const cache = new Map();
const CACHE_LIMIT = 10_000;

export function estimateTransfer(input) {
  const { station, first, next, fromPlatform, toPlatform, fromCoach, toCoach, pace, arrivalMin } = input;
  const key = [station.name, station.platforms, first.coaches, next.coaches, fromPlatform, toPlatform,
    fromCoach, toCoach, pace, crowdAt(station, arrivalMin).peak].join('|');
  let result = cache.get(key);
  if (!result) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    result = compute(input);
    cache.set(key, result);
  }
  return result;
}
