// Decides *when to speak*. Goal: warn early, but never flip-flop on noisy data.

export const LEVELS = ['SAFE', 'AT_RISK', 'LIKELY_MISS'];

export const POLICY = {
  // Separate enter/leave thresholds (hysteresis) stop flapping around one number.
  worsen: { AT_RISK: 0.8, LIKELY_MISS: 0.3 },
  recover: { SAFE: 0.9, AT_RISK: 0.45 },
  confirmChecks: 2,   // a change must be backed by this many different sets of reports...
  confirmAfterMin: 10, // ...or still hold this long with nothing new (silence also raises risk)...
  urgentBelow: 0.1,   // ...unless it is this bad,
  urgentWithinMin: 45, // ...or arrival is this close.
  staleWarnMin: 45,
  staleOnlyBelow: 0.9,  // silence only matters if the connection is in doubt
  staleRepeatMin: 90,
  offlineWarnMin: 15, // short blips are not worth a message
};

export const initialAlertState = () => ({ level: 'SAFE', pending: null, pendingCount: 0, pendingSince: null, pendingEvidence: null, lastStaleAt: null, offlineWarned: false });

function targetLevel(current, p, policy) {
  if (p < policy.worsen.LIKELY_MISS) return 'LIKELY_MISS';
  if (current === 'LIKELY_MISS') {
    if (p >= policy.recover.SAFE) return 'SAFE';
    return p >= policy.recover.AT_RISK ? 'AT_RISK' : 'LIKELY_MISS';
  }
  if (current === 'AT_RISK') return p >= policy.recover.SAFE ? 'SAFE' : 'AT_RISK';
  return p < policy.worsen.AT_RISK ? 'AT_RISK' : 'SAFE';
}

/** Whether to ask the passenger for the delay: only when news is missing or old, and an answer could change what they do. */
export function shouldAsk({ result, lastReport, departed, cancelled, now, first }, policy = POLICY) {
  if (cancelled || departed || lastReport?.arrived || result.probability >= policy.staleOnlyBelow) return false;
  // With no report at all, wait until the train is on its way.
  return lastReport ? result.reportAgeMin >= policy.staleWarnMin : now >= first.dep;
}

const offlineMinOf = (result) => result.offlineMin ?? 0;

/** Returns the new state and the kind of alert to send (or null). */
export function decide(state, result, now, { confirmed = false, policy = POLICY } = {}) {
  const next = { ...state };
  const target = targetLevel(state.level, result.probability, policy);
  let alert = null;

  const settle = () => Object.assign(next, { pending: null, pendingCount: 0, pendingSince: null, pendingEvidence: null });

  if (target === state.level) {
    settle();
  } else {
    const waiting = state.pending === target;
    // Reading the same report again is not a second opinion.
    const fresh = !waiting || (result.evidence ?? null) !== state.pendingEvidence;
    next.pending = target;
    next.pendingCount = (waiting ? state.pendingCount : 0) + (fresh ? 1 : 0);
    next.pendingSince = waiting ? (state.pendingSince ?? now) : now;
    next.pendingEvidence = result.evidence ?? null;
    const worse = LEVELS.indexOf(target) > LEVELS.indexOf(state.level);
    const urgent = worse &&
      (result.probability < policy.urgentBelow || result.arrival - now <= policy.urgentWithinMin);
    const held = now - next.pendingSince >= policy.confirmAfterMin;
    if (confirmed || urgent || next.pendingCount >= policy.confirmChecks || held) {
      next.level = target;
      settle();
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
