// Times are minutes counted from midnight of the travel day, so 1500 = 01:00 next day.
export const toMin = (hhmm, day = 0) => {
  const [h, m] = hhmm.split(':').map(Number);
  return day * 1440 + h * 60 + m;
};

export const toClock = (min) => {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Whole calendar days from `ymd` (YYYY-MM-DD) to `date`. Negative while `ymd` is still ahead. */
export function daysSince(date, ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
}

/**
 * Real time on the trip's clock. With a travel date it counts from that midnight, so it is negative before the day.
 * Journeys saved without one are assumed to be today, moving on a day if they have run past midnight.
 */
export function liveMinute(date, firstDep, nextDep, travelDate) {
  const minute = date.getHours() * 60 + date.getMinutes();
  if (travelDate) return daysSince(date, travelDate) * 1440 + minute;
  return minute < firstDep % 1440 && minute + 1440 <= nextDep + 60 ? minute + 1440 : minute;
}
