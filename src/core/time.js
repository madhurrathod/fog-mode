// Times are minutes counted from midnight of the travel day, so 1500 = 01:00 next day.
export const toMin = (hhmm, day = 0) => {
  const [h, m] = hhmm.split(':').map(Number);
  return day * 1440 + h * 60 + m;
};

export const toClock = (min) => {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Real time of day on the trip's clock, moved to the next day if the journey has run past midnight. */
export function liveMinute(date, firstDep, nextDep) {
  const minute = date.getHours() * 60 + date.getMinutes();
  return minute < firstDep % 1440 && minute + 1440 <= nextDep + 60 ? minute + 1440 : minute;
}
