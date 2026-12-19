import { estimateTransfer } from './transfer.js';

// Pure connection-risk model. No I/O, so it runs unchanged on a laptop or in Lambda.
// Every uncertain quantity is a mean plus a standard deviation (minutes).

export const TUNING = {
  baseArrivalSd: 6,        // uncertainty even with a fresh report
  sdPerStaleMin: 0.35,     // extra uncertainty per minute since the last report, for a late train
  onTimeSdPerStaleMin: 0.05, // the same for a train last seen on time
  onTimeUpToMin: 5,        // delays up to this count as on time
  fullyLateMin: 30,        // from this delay on, old news gets the full penalty
  sdPerRemainingMin: 0.05, // extra uncertainty per minute of journey still to run
  driftPerStaleMin: 0.1,   // a late train's unreported delay tends to grow
  unknownDelaySd: 12,      // never reported and no history for this train
  departureSd: 4,          // connecting train, even with a fresh report
  departureTrustMin: 90,   // an old "running late" for the connecting train fades to zero over this long
  maxSd: 60,
};

// Standard normal CDF (Abramowitz-Stegun approximation).
export function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z >= 0 ? 1 - tail : tail;
}

/** Expected delay of the arriving train at `now`. Old reports are assumed to have got worse. */
export function estimateDelay(report, now, scheduledAt, typical, tuning = TUNING, section = null) {
  // Never reported: fall back to how this train usually runs.
  if (!report) return { mean: typical?.mean ?? 0, sd: typical?.sd ?? tuning.unknownDelaySd, ageMin: null };
  const ageMin = Math.max(0, now - report.observedAt);
  // An arrival is a fact: nothing left to drift or go stale.
  if (report.arrived) return { mean: report.delayMin, sd: 1, ageMin: 0 };
  // Inside a known dead zone, that section's usual time loss replaces the general guess about old data.
  if (section && report.observedAt <= section.to) {
    const covered = Math.min(1, Math.max(0, (now - section.from) / (section.to - section.from)));
    const mean = report.delayMin + section.loss.mean * covered;
    const remaining = Math.max(0, scheduledAt + mean - now);
    const sd = Math.min(tuning.maxSd, tuning.baseArrivalSd + section.loss.sd * covered + remaining * tuning.sdPerRemainingMin);
    return { mean, sd, ageMin };
  }
  // Silence is only worrying if the train was already in trouble.
  const lateness = Math.min(1, Math.max(0, (report.delayMin - tuning.onTimeUpToMin) / (tuning.fullyLateMin - tuning.onTimeUpToMin)));
  const mean = report.delayMin + ageMin * tuning.driftPerStaleMin * lateness;
  const sdPerStale = tuning.onTimeSdPerStaleMin + (tuning.sdPerStaleMin - tuning.onTimeSdPerStaleMin) * lateness;
  const remaining = Math.max(0, scheduledAt + mean - now);
  const sd = Math.min(
    tuning.maxSd,
    tuning.baseArrivalSd + ageMin * sdPerStale + remaining * tuning.sdPerRemainingMin,
  );
  return { mean, sd, ageMin };
}

/**
 * Delay of the train you want to catch. The cautious direction is the opposite one:
 * a late connecting train helps you, so an old report of lateness is trusted less and less.
 */
export function estimateDepartureDelay(report, now, tuning = TUNING) {
  if (!report) return { mean: 0, sd: tuning.departureSd, ageMin: null };
  const ageMin = Math.max(0, now - report.observedAt);
  const trust = Math.max(0, 1 - ageMin / tuning.departureTrustMin);
  const mean = report.delayMin * trust;
  const sd = Math.min(tuning.maxSd, tuning.departureSd + (report.delayMin - mean) * 0.5 + ageMin * 0.05);
  return { mean, sd, ageMin };
}

export function confidenceOf(ageMin) {
  if (ageMin == null) return 'none';
  if (ageMin <= 15) return 'high';
  if (ageMin <= 45) return 'medium';
  return 'low';
}

/** Probability of boarding `next` after arriving on `first`. */
export function assess({ first, next, station, pace, fromCoach, toCoach, firstReport, nextReport, section = null, now }) {
  const a = estimateDelay(firstReport, now, first.arr, first.typicalDelay, TUNING, section);
  const d = estimateDepartureDelay(nextReport, now);
  const arrival = first.arr + a.mean;
  const departure = next.dep + Math.max(0, d.mean);

  // Platforms can change on the day; a live report overrides the timetable.
  const transfer = estimateTransfer({
    station, first, next, pace, fromCoach, toCoach, arrivalMin: arrival,
    fromPlatform: firstReport?.platform ?? first.platform,
    toPlatform: nextReport?.platform ?? next.platform,
  });

  const spare = departure - arrival - transfer.mean;
  const sd = Math.hypot(a.sd, d.sd, transfer.sd);

  return {
    probability: normalCdf(spare / sd),
    spareMin: spare,
    spreadMin: sd,
    arrival,
    departure,
    transferMin: transfer.mean,
    transfer,
    reportAgeMin: a.ageMin,
    confidence: confidenceOf(a.ageMin),
  };
}
