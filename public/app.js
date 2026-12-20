import { createPhone } from '/phone.js';
import { renderCard, redrawCard, clearCard, markRead, forgetMessages, clock, tidy, splitName } from '/card.js';
import { settings, save, tr, translatePage } from '/settings.js';
import { LANGUAGES } from '/shared/core/i18n.js';
import { pushSupported, subscribe } from '/push.js';
import { watch, savedJourney, forgetJourney } from '/live.js';

const $ = (id) => document.getElementById(id);
// "/" is the passenger screen on the real clock. "/demo" adds a pretend clock and scripted delays.
const demo = location.pathname === '/demo';
document.body.classList.toggle('is-demo', demo);
const followId = new URLSearchParams(location.search).get('follow');

let meta, trip, scenario, now, timer;

async function api(path, body) {
  const res = await fetch(path, body && { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const coach = (id) => ($(id).value ? Number($(id).value) : null);
const option = (value, text) => new Option(text, value);

// Verified in the data by test/rail.test.js.
const EXAMPLES = [
  { label: 'Delhi → Lucknow', number: '22424', board: 'NDLS', change: 'CNB', dest: 'LKO' },
  { label: 'Howrah → Patna', number: '12175', board: 'HWH', change: 'DHN', dest: 'PNBE' },
  { label: 'Mumbai → Ahmedabad', number: '12933', board: 'BCT', change: 'ST', dest: 'ADI' },
  { label: 'Chennai → Hyderabad', number: '12578', board: 'MAS', change: 'BZA', dest: 'HYB' },
];

let route, connections = [];
const chosenNext = () => document.querySelector('input[name=next]:checked')?.value ?? '';
const make = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

/** One tappable block per connecting train: time, name, then number and gap. */
function listConnections(arrival, keep = '') {
  // Start on the first train that leaves a believable margin, and scroll it into view.
  const kept = connections.findIndex((t) => t.id === keep);
  const chosen = kept >= 0 ? kept : Math.max(0, connections.findIndex((t) => t.dep - arrival >= 45));
  $('next').replaceChildren(...connections.map((t, i) => {
    const [number, name] = splitName(t);
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'next', value: t.id, checked: i === chosen });
    const words = make('span');
    words.append(make('strong', name), make('small', `${number} · ${tr('gap', { n: Math.round(t.dep - arrival) })}${t.dep >= 1440 ? ` · ${tr('nextDay')}` : ''}`));
    const row = make('label', '', 'train choice');
    row.append(radio, make('b', clock(t.dep)), words);
    return row;
  }));
  // Scroll only the list, not the page. One earlier train stays visible above the chosen one.
  const above = $('next').children[Math.max(0, chosen - 1)];
  $('next').scrollTop = above ? above.offsetTop : 0;
}

const stationText = (station) => `${tidy(station.name)} (${station.code})`;
const boardCode = () => codeIn($('board').value);
const stopOption = (stop, minute) => option(stop.code, `${tidy(stop.name)} · ${clock(minute)}`);
const codeIn = (text) => text.match(/\(([A-Z0-9]+)\)\s*$/)?.[1] ?? text.trim().toUpperCase();

async function loadRoute() {
  const number = $('train').value.trim().split(' ')[0];
  route = null;
  $('trainName').textContent = '';
  $('error').textContent = '';
  clearChange();
  $('next').replaceChildren();
  if (!/^\d{3,6}$/.test(number)) return;
  route = await api(`/api/train?no=${number}`);
  $('trainName').textContent = tidy(route.name);
  // Picking the train first is fine too: assume you board where it starts.
  if (!$('board').value) $('board').value = stationText(route.stops[0]);
  fillChange();
}

const boardStop = () => route?.stops.slice(0, -1).find((s) => s.code === boardCode() && s.dep != null);

// A dash until a train is chosen, so the box keeps its place between From and To.
const clearChange = () => $('change').replaceChildren(option('', '—'));

// The second card starts where the first one ends.
function showLegFrom() {
  const name = route && $('change').value ? $('change').selectedOptions[0].text.split(' · ')[0] : '';
  $('legFrom').textContent = name && `${tr('from')}: ${name}`;
}

function fillChange() {
  clearChange();
  if (!route) return;
  if (!boardStop()) {
    $('error').textContent = tr('noStop');
    return;
  }
  $('error').textContent = '';
  const from = route.stops.indexOf(boardStop());
  const later = route.stops.slice(from + 1).filter((s) => s.arr != null);
  $('change').replaceChildren(...later.map((s) => stopOption(s, s.arr)));
  $('change').selectedIndex = later.length - 1;
  showLegFrom();
}

// Arrival at the change station, in minutes from midnight of the day you board.
function arrivalAtChange() {
  const board = boardStop();
  const change = route.stops.find((s) => s.code === $('change').value);
  return (board.dep % 1440) + change.arr - board.dep;
}

// The cheapest fix for a risky connection is not booking one.
function gapNote() {
  const train = connections.find((t) => t.id === chosenNext());
  $('gapnote').textContent = train && train.dep - arrivalAtChange() < 60
    ? tr('shortGap')
    : '';
}

async function loadConnections() {
  showLegFrom();
  $('gapnote').textContent = '';
  $('next').replaceChildren();
  const dest = codeIn($('dest').value);
  if (!route || !$('change').value || !dest) return;
  const arrival = arrivalAtChange();
  connections = await api(`/api/connections?from=${$('change').value}&to=${encodeURIComponent(dest)}&after=${arrival}&not=${route.number}`);
  listConnections(arrival);
  gapNote();
  $('error').textContent = connections.length ? '' : tr('noDirect');
}

/** A scrolling list of matches under a search box, usable by touch, mouse or arrow keys. */
function suggest(input, list, path, { row, value, params, browse = () => false }, onPick) {
  let timer;
  let found = [];
  let active = -1;
  let latest = 0;

  const close = () => {
    clearTimeout(timer);
    latest += 1; // ignore any answer still on its way
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };
  const pick = (item) => {
    input.value = value(item);
    close();
    onPick();
  };
  const highlight = (index) => {
    active = index;
    [...list.children].forEach((child, i) => child.setAttribute('aria-selected', String(i === active)));
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  };

  async function search(query = input.value) {
    const request = ++latest;
    const results = await api(`${path}?${new URLSearchParams({ q: query, ...params?.() })}`);
    if (request !== latest) return;
    found = results;
    list.replaceChildren(...found.map((item) => {
      const [title, detail] = row(item);
      const option = make('div', '', 'option');
      option.setAttribute('role', 'option');
      option.append(make('strong', title), make('small', detail));
      option.onclick = () => pick(item);
      return option;
    }));
    if (!found.length && input.value.trim().length > 1) list.append(make('p', tr('noMatch'), 'small'));
    list.hidden = !list.children.length;
    list.scrollTop = 0;
    active = -1;
    input.setAttribute('aria-expanded', String(!list.hidden));
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => search().catch(close), 200);
  });
  // Tapping a filled box selects it, so typing starts a new search.
  // Where there is something to browse, show it straight away, before anything is typed.
  input.addEventListener('focus', () => {
    input.select();
    if (browse()) search('').catch(close);
  });
  // Keep focus in the box while the list is being clicked or scrolled with a mouse.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (list.hidden) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowDown') highlight(Math.min(active + 1, found.length - 1));
    else if (event.key === 'ArrowUp') highlight(Math.max(active - 1, 0));
    else if (event.key === 'Enter' && found[active]) pick(found[active]);
    else return;
    event.preventDefault();
  });
}

async function useExample(example) {
  const full = await api(`/api/train?no=${example.number}`);
  $('board').value = stationText(full.stops.find((s) => s.code === example.board));
  $('train').value = example.number;
  await loadRoute();
  $('change').value = example.change;
  const [dest] = await api(`/api/search/stations?q=${example.dest}`);
  $('dest').value = stationText(dest);
  await loadConnections();
}

// The pack is refreshed while online, so the phone always holds the latest state when signal drops.
let pack, phone;
const noSignal = () => scenario?.deadZone && now >= scenario.deadZone.from && now < scenario.deadZone.to;

async function refresh(action) {
  if (noSignal()) {
    phone ??= await createPhone(pack);
    return render(await (action ? phone.report(...action) : phone.check(now)));
  }
  let view;
  if (phone) {
    // Signal is back: hand over what happened, then recalculate with real data.
    view = await api(`/api/trips/${trip.id}/sync`, { trip: await phone.state(), now });
    phone = null;
    $('synced').textContent = tr('synced');
  }
  if (action) {
    const [delayMin, at, which] = action;
    view = await api(`/api/trips/${trip.id}/report`, { delayMin, now: at, which });
  } else {
    view ??= await api(`/api/trips/${trip.id}/check`, { now });
  }
  pack = await api(`/api/trips/${trip.id}/pack`, {});
  render(view);
}

function render(view) {
  $('clock').textContent = clock(view.now);
  renderCard(view, !view.offline ? '' : noSignal() ? 'noSignal' : 'liveDown');
  if (view.departed || now >= scenario.end) stop();
}

function stop() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = 'Play';
}

let busy = false;
async function advance(minutes) {
  if (busy) return;
  busy = true;
  try {
    now = Math.min(now + minutes, scenario.end);
    await refresh();
  } catch (e) {
    stop();
    $('error').textContent = e.message;
  } finally {
    busy = false;
  }
}

let watching; // the live journey, when not on the demo page

// Four screens: form, answer, messages, settings. The phone's own back button moves between them too.
const hasJourney = () => Boolean(trip || watching);

function showScreen(name) {
  $('setup').hidden = name !== 'setup';
  $('live').hidden = name !== 'result';
  $('settings').hidden = name !== 'settings';
  $('inbox').hidden = name !== 'inbox';
  markRead();
  $('gear').hidden = name === 'settings';
  $('back').hidden = name === 'setup' || (name === 'result' && Boolean(followId));
  $('resume').hidden = !hasJourney();
  if (name !== 'result') stop();
  scrollTo(0, 0);
}

function openScreen(name) {
  if (history.state?.screen !== name) history.pushState({ screen: name }, '');
  showScreen(name);
}
const openResult = () => openScreen('result');

history.replaceState({ screen: 'setup' }, '');
addEventListener('popstate', () => {
  const name = history.state?.screen ?? 'setup';
  showScreen(name === 'result' && !hasJourney() ? 'setup' : name);
});
$('back').onclick = () => history.back();
$('gear').onclick = () => openScreen('settings');
$('bell').onclick = () => openScreen('inbox');
$('toast').onclick = () => openScreen('inbox');
$('resume').onclick = openResult;

/** Redraws everything that has words in it. */
function applyLanguage() {
  translatePage();
  for (const button of $('languages').children) button.setAttribute('aria-pressed', String(button.value === settings.lang));
  $('error').textContent = '';
  $('synced').textContent = '';
  if (connections.length && $('next').children.length) listConnections(arrivalAtChange(), chosenNext());
  if ($('gapnote').textContent) gapNote();
  redrawCard();
}

$('languages').replaceChildren(...Object.entries(LANGUAGES).map(([code, name]) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', value: code, textContent: name, lang: code });
  button.onclick = () => {
    settings.lang = code;
    save();
    applyLanguage();
  };
  return button;
}));
$('pace').value = settings.pace;
$('pace').onchange = () => {
  settings.pace = $('pace').value;
  save();
};
applyLanguage();

// The phone's own calendar day, `ahead` days from today, as the date box wants it.
function setDate(ahead = 0) {
  const day = new Date();
  day.setDate(day.getDate() + ahead);
  $('date').value = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
$('days').onclick = ({ target }) => { if (target.value) setDate(Number(target.value)); };
setDate();

/** Nothing selected, ready for a new journey. */
function resetForm() {
  $('setup').reset();
  setDate();
  route = null;
  connections = [];
  clearChange();
  $('next').replaceChildren();
  showLegFrom();
  for (const id of ['trainName', 'gapnote', 'error']) $(id).textContent = '';
  $('scenario').value = 'clear';
}

let notifyTrip; // the journey the notification button belongs to

function offerNotifications(tripId) {
  notifyTrip = tripId;
  $('family').reset();
  $('family').hidden = !tripId; // only the passenger's own journey can be shared
  $('familyFields').hidden = false;
  $('familyState').textContent = '';
  $('notify').hidden = !tripId || !pushSupported();
  $('notifyState').textContent = '';
}
$('family').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api(`/api/trips/${notifyTrip}/family`, { email: $('email').value });
    $('familyFields').hidden = true;
    $('familyState').textContent = tr('familyAsked');
  } catch (err) {
    $('familyState').textContent = err.message;
  }
};
$('notify').onclick = async () => {
  const ok = await subscribe(notifyTrip).catch(() => false);
  $('notify').hidden = ok;
  $('notifyState').textContent = tr(ok ? 'notifyOn' : 'notifyOff');
};

function startWatching(tripId, keep = true) {
  offerNotifications(keep ? tripId : null);
  watching?.stop();
  clearCard();
  $('end').hidden = !keep;
  $('correct').hidden = !keep;
  watching = watch(tripId, {
    keep,
    onGone: () => {
      endJourney();
      $('error').textContent = tr('gone');
    },
  });
  openResult();
}

/** Tells the server to stop sending for this journey, and clears what it already put on this phone. */
function closeTrip(id) {
  if (!id) return;
  api(`/api/trips/${id}/end`, {}).catch(() => {});
  navigator.serviceWorker?.getRegistration()
    .then((registration) => registration?.getNotifications({ tag: id }))
    .then((shownNow) => shownNow?.forEach((n) => n.close()))
    .catch(() => {});
}

function endJourney() {
  stop();
  closeTrip(savedJourney()?.tripId ?? trip?.id);
  offerNotifications(null);
  watching?.stop();
  watching = null;
  trip = null;
  phone = null;
  forgetJourney();
  forgetMessages();
  resetForm();
  if (history.state?.screen === 'result') history.back();
  showScreen('setup');
}
$('end').onclick = endJourney;

$('setup').onsubmit = async (e) => {
  e.preventDefault();
  stop();
  $('error').textContent = '';
  try {
    if (!route || !boardStop() || !chosenNext()) throw new Error(tr('pickAll'));
    const firstId = `${route.number}~${boardCode()}~${$('change').value}~0`;
    const scenarioId = demo ? `${$('scenario').value}|${firstId}|${chosenNext()}` : null;
    scenario = demo ? await api(`/api/scenario?id=${encodeURIComponent(scenarioId)}`) : null;
    trip = await api('/api/trips', { firstId, nextId: chosenNext(), pace: $('pace').value, fromCoach: coach('fromCoach'), toCoach: coach('toCoach'), linked: $('linked').value, lang: settings.lang, scenarioId, date: demo ? null : $('date').value });
    if (!demo) return startWatching(trip.id);
    $('follow').href = `/?follow=${trip.id}`;
    offerNotifications(trip.id);
    now = scenario.start;
    phone = null;
    clearCard();
    await advance(0);
    openResult();
  } catch (err) {
    $('error').textContent = err.message;
  }
};

$('step').onclick = () => advance(5);
$('play').onclick = () => {
  if (timer) return stop();
  $('play').textContent = 'Pause';
  timer = setInterval(() => advance(5), 500);
};
async function sendDelay(delay, which) {
  $('error').textContent = '';
  try {
    if (demo) await refresh([delay, now, which]);
    else await watching.report(delay, which);
    $('delay').value = '';
  } catch (err) {
    $('error').textContent = err.message;
  }
}
$('report').onsubmit = (e) => {
  e.preventDefault();
  sendDelay(Number($('delay').value), $('which').value);
};
$('cancel').onclick = () => {
  stop();
  $('correct').open = false;
  sendDelay('cancelled', $('which').value);
};
$('undo').onclick = () => {
  stop();
  sendDelay('running', $('undo').value);
};
// One tap answers the question. "Other" opens the full box instead.
$('ask').onclick = async ({ target }) => {
  const button = target.closest('button');
  if (!button) return;
  if (button.value === '') {
    $('which').value = 'first';
    $('correct').open = true;
    return $('delay').focus();
  }
  stop(); // hold the demo clock while the answer is applied
  await sendDelay(Number(button.value), 'first');
};

const report = (error) => { $('error').textContent = error.message; };
// Show the journey first: it must appear even if nothing else can be loaded.
navigator.serviceWorker?.register('/sw.js').catch(() => {});
if (followId) startWatching(followId, false);
else if (!demo && savedJourney()) startWatching(savedJourney().tripId);

async function prepareSearch() {
  meta = await api('/api/meta');
  $('scenario').replaceChildren(...meta.patterns.map((s) => option(s.id, s.name)));
  $('scenario').value = 'clear';
  // A new From station keeps the chosen train if it stops there.
  const boardChanged = () => {
    if (route && !boardStop()) {
      $('train').value = '';
      route = null;
      $('trainName').textContent = '';
    }
    fillChange();
    loadConnections().catch(report);
  };
  suggest($('board'), $('boardList'), '/api/search/stations', { row: (s) => [tidy(s.name), s.code], value: stationText }, boardChanged);
  const now = () => new Date().getHours() * 60 + new Date().getMinutes();
  suggest($('train'), $('trainList'), '/api/search/trains', {
    // With a From station chosen, list the trains leaving it, soonest first.
    params: () => (boardCode() ? { from: boardCode(), after: now() } : {}),
    browse: () => Boolean(boardCode()),
    row: (t) => [`${t.number}  ${tidy(t.name)}`, t.dep == null ? `${tidy(t.from)} → ${tidy(t.to)}` : `${clock(t.dep)} → ${tidy(t.to)}`],
    value: (t) => t.number,
  }, () => loadRoute().then(loadConnections).catch(report));
  suggest($('dest'), $('stationList'), '/api/search/stations', {
    row: (station) => [tidy(station.name), station.code],
    value: stationText,
  }, () => loadConnections().catch(report));
  $('next').onchange = gapNote;
  $('train').onchange = () => loadRoute().then(loadConnections).catch(report);
  $('board').onchange = boardChanged;
  $('change').onchange = () => loadConnections().catch(report);
  $('dest').onchange = () => loadConnections().catch(report);
  $('examples').replaceChildren(...EXAMPLES.map((example) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: example.label });
    button.onclick = () => useExample(example).catch(report);
    return button;
  }));
}
prepareSearch().catch(() => { if ($('live').hidden) report(new Error(tr('noServer'))); });
