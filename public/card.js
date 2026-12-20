// Draws the answer. The same card is used by the passenger, demo and follow screens.
import { ticketAdvice } from '/shared/core/ticket.js';
import { shouldAsk } from '/shared/core/alerts.js';
import { alertText } from '/shared/core/i18n.js';
import { settings, tr } from '/settings.js';

const $ = (id) => document.getElementById(id);
export const clock = (min) => {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
/** The data shouts some names; show them in normal case. Station and railway codes are left alone. */
export const tidy = (text) => text.replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase())
  .replace(/\b(NEW|EXP|JN|DUN|MAIL)\b/g, (w) => w[0] + w.slice(1).toLowerCase());
/** A train's number and readable name, for showing on separate lines. */
export const splitName = (train) => [train.number, tidy(train.name.slice(train.number.length).trim())];
const li = (text) => Object.assign(document.createElement('li'), { textContent: text });

// Three answers and at most one thing to do. No percentages.
function verdict({ result, station, level, departed, cancelled, upcoming, date }) {
  if (cancelled === 'first') return ['miss', tr('otherWay'), tr('firstCancelled', { station: tidy(station.name) })];
  if (cancelled === 'next') return ['miss', tr('miss'), tr('nextCancelled')];
  if (upcoming) {
    const [y, m, d] = date.split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString(`${settings.lang}-IN`, { day: 'numeric', month: 'short' });
    return ['ok', tr('journeyOn', { date: day }), tr('startsThen')];
  }
  if (departed) {
    return result.arrival + result.transferMin > result.departure
      ? ['miss', tr('missed'), '']
      : ['ok', tr('onBoard'), ''];
  }
  if (level === 'LIKELY_MISS') return ['miss', tr('miss'), ''];
  if (level === 'AT_RISK') return ['tight', tr('tight'), tr('beAtDoor', { station: tidy(station.name) })];
  return ['ok', tr('ok'), ''];
}

function delayLine(view) {
  if (view.cancelled) return tr('toldCancelled');
  const report = view.lastReport;
  if (!report) {
    // With no report the estimate still allows for this train's usual delay, so say so.
    const assumed = Math.round(view.result.arrival - view.first.arr);
    return assumed > 0 ? tr('assumedLate', { n: assumed }) : tr('byTimetable');
  }
  if (report.arrived) return tr('arrivedLate', { n: report.delayMin });
  const delay = report.delayMin ? tr('lateBy', { n: report.delayMin }) : tr('onTime');
  return view.source === 'you' ? `${delay} ${tr('yourUpdate')}` : delay;
}

// The time on its own line, then what happened.
function message(alert) {
  const time = Object.assign(document.createElement('small'), { textContent: clock(alert.at) });
  const words = alert.data ? alertText(settings.lang, alert.kind, alert.data) : alert.text;
  const text = Object.assign(document.createElement('span'), { textContent: tidy(words) });
  return [time, text];
}

// How many messages have been read, remembered per journey so a reload doesn't mark them new again.
const SEEN = 'fog.seen';
const seen = () => {
  try { return JSON.parse(localStorage.getItem(SEEN)) ?? {}; } catch { return {}; }
};
// A new message is shown for a few seconds, then stays behind the bell.
const TOAST_MS = 6000;
let toasted = { id: null, n: 0 };
let toastTimer;
function hideToast() {
  clearTimeout(toastTimer);
  $('toast').hidden = true;
}
function toast(view, read) {
  if (toasted.id !== view.tripId) toasted = { id: view.tripId, n: read };
  if (!$('inbox').hidden) hideToast();
  else if (view.alerts.length > toasted.n) {
    hideToast();
    $('toast').replaceChildren(...message(view.alerts.at(-1)));
    $('toast').hidden = false;
    toastTimer = setTimeout(hideToast, TOAST_MS);
  }
  toasted.n = view.alerts.length;
}

/** The journey is over: nothing from it stays on screen. */
export function forgetMessages() {
  clearCard();
  toasted = { id: null, n: 0 };
  localStorage.removeItem(SEEN);
}

function showCount() {
  const view = shown?.[0];
  if (view && !$('inbox').hidden) localStorage.setItem(SEEN, JSON.stringify({ id: view.tripId, n: view.alerts.length }));
  const read = view && seen().id === view.tripId ? seen().n : 0;
  const unread = view ? Math.max(0, view.alerts.length - read) : 0;
  if (view) toast(view, read);
  else hideToast();
  $('count').textContent = unread;
  $('count').hidden = !unread;
}
export const markRead = showCount;

let shown; // what is on screen, so a change of language can redraw it
export const redrawCard = () => shown && renderCard(...shown);

export function clearCard() {
  shown = null;
  delete $('verdict').dataset.state;
  $('answer').textContent = tr('checking');
  $('path').replaceChildren();
  for (const id of ['action', 'arrive', 'walk', 'leaves', 'fromPf', 'toPf', 'nextName', 'nextNo', 'freshness', 'synced', 'clock']) $(id).textContent = '';
  $('times').hidden = false;
  $('freshness').hidden = false;
  for (const id of ['undo', 'ask', 'backup', 'ticket', 'offline']) $(id).hidden = true;
  $('alerts').replaceChildren();
  $('none').hidden = false;
  showCount();
}

/** `notice` names a banner about the connection, or is empty. */
export function renderCard(view, notice = '') {
  shown = [view, notice];
  const { result, next, best, departed, platforms } = view;
  const [state, answer, action] = verdict(view);
  $('verdict').dataset.state = state;
  $('answer').textContent = answer;
  $('action').textContent = action;
  $('arrive').textContent = clock(result.arrival);
  $('walk').textContent = tr('minutes', { n: Math.round(result.transferMin) });
  $('leaves').textContent = clock(result.departure);
  $('fromPf').textContent = platforms?.from != null ? tr('platform', { n: platforms.from }) : '';
  $('toPf').textContent = platforms?.to != null ? tr('platform', { n: platforms.to }) : '';
  const [nextNo, nextName] = splitName(next);
  $('nextName').textContent = nextName;
  $('nextNo').textContent = nextNo + (result.departure >= 1440 ? ` · ${tr('nextDay')}` : '');

  const { cancelled } = view;
  // A journey saved by an older version has no route yet.
  const stops = (view.path ?? []).map(tidy);
  $('path').replaceChildren(...stops.slice(1).map((to, i) => {
    const leg = li(`${stops[i]} → ${to}`);
    leg.prepend(Object.assign(document.createElement('b'), { textContent: i + 1 }));
    return leg;
  }));
  $('times').hidden = Boolean(cancelled) || view.upcoming;
  $('undo').hidden = !cancelled || $('correct').hidden;
  $('undo').value = cancelled ?? '';
  $('backup').hidden = state === 'ok' || cancelled === 'first';
  $('freshness').hidden = view.upcoming && !cancelled;
  const [backupNo, backupName] = best ? splitName(best.train) : ['', tr('noBackup')];
  $('backupLabel').textContent = tr(state === 'miss' ? 'nextOption' : 'backup');
  $('backupTime').textContent = best ? clock(best.departure) : '';
  $('backupName').textContent = backupName;
  $('backupNo').textContent = best ? `${backupNo} · ${tr('newTicket')}` : '';
  $('freshness').textContent = `${delayLine(view)} · ${tr('updated', { time: clock(view.now) })}`;
  $('offline').hidden = !notice;
  $('offline').textContent = notice ? tr(notice) : '';

  // A screen that only follows someone else's journey has no way to answer.
  $('ask').hidden = $('correct').hidden || !shouldAsk(view);
  for (const button of $('ask').querySelectorAll('button')) {
    if (Number(button.value) > 0) button.textContent = tr('minutes', { n: button.value });
  }

  $('ticket').hidden = state !== 'miss';
  $('steps').replaceChildren(...(state === 'miss' ? ticketAdvice(view.linked, departed, settings.lang, Boolean(cancelled)).map(li) : []));

  if (view.family) {
    $('familyFields').hidden = true;
    $('familyState').textContent ||= tr('familyOn');
  }
  // Messages live behind the bell, newest first.
  const messages = [...view.alerts].reverse();
  $('none').hidden = messages.length > 0;
  $('alerts').replaceChildren(...messages.map((a) => {
    const item = document.createElement('li');
    item.append(...message(a));
    return item;
  }));
  showCount();
}
