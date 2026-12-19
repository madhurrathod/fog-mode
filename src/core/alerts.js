// Decides *when to speak*. Goal: warn early, but never flip-flop on noisy data.

export const LEVELS = ['SAFE', 'AT_RISK', 'LIKELY_MISS'];

export const POLICY = {
  // Separate enter/leave thresholds (hysteresis) stop flapping around one number.
  worsen: { AT_RISK: 0.8, LIKELY_MISS: 0.3 },
  recover: { SAFE: 0.9, AT_RISK: 0.45 },
  confirmChecks: 2,   // a change must be seen this many checks in a row...
  urgentBelow: 0.1,   // ...unless it is this bad,
  urgentWithinMin: 45, // ...or arrival is this close.
  staleWarnMin: 45,
  staleOnlyBelow: 0.9,  // silence only matters if the connection is in doubt
  staleRepeatMin: 90,
  offlineWarnMin: 15, // short blips are not worth a message
};

export const initialAlertState = () => ({ level: 'SAFE', pending: null, pendingCount: 0, lastStaleAt: null, offlineWarned: false });

function targetLevel(current, p, policy) {
  if (p < policy.worsen.LIKELY_MISS) return 'LIKELY_MISS';
  if (current === 'LIKELY_MISS') {
    if (p >= policy.recover.SAFE) return 'SAFE';
    return p >= policy.recover.AT_RISK ? 'AT_RISK' : 'LIKELY_MISS';
  }
  if (current === 'AT_RISK') return p >= policy.recover.SAFE ? 'SAFE' : 'AT_RISK';
  return p < policy.worsen.AT_RISK ? 'AT_RISK' : 'SAFE';
}

const offlineMinOf = (result) => result.offlineMin ?? 0;

/** Returns the new state and the kind of alert to send (or null). */
export function decide(state, result, now, { confirmed = false, policy = POLICY } = {}) {
  const next = { ...state };
  const target = targetLevel(state.level, result.probability, policy);
  let alert = null;

  if (target === state.level) {
    next.pending = null;
    next.pendingCount = 0;
  } else {
    next.pendingCount = state.pending === target ? state.pendingCount + 1 : 1;
    next.pending = target;
    const worse = LEVELS.indexOf(target) > LEVELS.indexOf(state.level);
    const urgent = worse &&
      (result.probability < policy.urgentBelow || result.arrival - now <= policy.urgentWithinMin);
    if (confirmed || urgent || next.pendingCount >= policy.confirmChecks) {
      next.level = target;
      next.pending = null;
      next.pendingCount = 0;
      alert = target;
    }
  }

  // Silence is information too, but only when it could change what you do.
  const stale = result.reportAgeMin != null && result.reportAgeMin > policy.staleWarnMin;
  const quietLongEnough = state.lastStaleAt == null || now - state.lastStaleAt >= policy.staleRepeatMin;
  if (stale && !offlineMinOf(result) && !alert && result.probability < policy.staleOnlyBelow && quietLongEnough) {
    alert = 'STALE';
    next.lastStaleAt = now;
  }

  // A dead feed is different from a quiet one: say so once per outage.
  const offlineMin = result.offlineMin ?? 0;
  if (offlineMin === 0) next.offlineWarned = false;
  else if (offlineMin >= policy.offlineWarnMin && !state.offlineWarned &&
    result.probability < policy.staleOnlyBelow && (!alert || alert === 'STALE')) {
    alert = 'OFFLINE';
    next.offlineWarned = true;
  }

  return { state: next, alert };
}
