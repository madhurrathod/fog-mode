// A real journey: results are pushed by the server, saved on the phone, and estimated locally if the link drops.
import { renderCard } from '/card.js';
import { createPhone } from '/phone.js';
import { liveMinute } from '/shared/core/time.js';

const KEY = 'fog.journey';
export const savedJourney = () => {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
};
export const forgetJourney = () => localStorage.removeItem(KEY);

const post = async (path, body) => {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
};

/** Follow a trip. With `keep` false (a second screen) nothing is saved or estimated on this device. */
export function watch(tripId, { keep = true, onGone = () => {} } = {}) {
  let journey = keep && savedJourney()?.tripId === tripId ? savedJourney() : { tripId };
  let phone = null;
  let timer = null;

  const now = () => liveMinute(new Date(), journey.view.first.dep, journey.view.next.dep, journey.view.date);
  const save = () => { if (keep) localStorage.setItem(KEY, JSON.stringify(journey)); };
  const lost = () => 'offline';

  async function estimate(action) {
    if (!journey.pack) return renderCard(journey.view, lost());
    phone ??= await createPhone(journey.pack);
    journey.view = await (action ? phone.report(...action) : phone.check(now()));
    journey.pack.trip = await phone.state();
    save();
    renderCard(journey.view, lost());
  }

  function disconnected() {
    if (!journey.view || timer) return;
    estimate();
    timer = setInterval(estimate, 15_000);
  }

  async function received(view) {
    clearInterval(timer);
    timer = null;
    if (phone) {
      const state = await phone.state();
      phone = null;
      view = await post(`/api/trips/${tripId}/sync`, { trip: state, now: view.now });
    }
    journey.view = view;
    renderCard(view);
    save();
    if (keep) {
      journey.pack = await post(`/api/trips/${tripId}/pack`, {});
      save();
    }
  }

  if (journey.view) renderCard(journey.view, 'reconnecting');

  let source;
  let retry;
  let stopped = false;

  // Delete the saved journey only if the server clearly says it has no such trip.
  // A restarting server or a captive Wi-Fi page can refuse the stream too.
  async function recover() {
    disconnected();
    try {
      const res = await fetch(`/api/trips/${tripId}`);
      if (res.status === 404 && (await res.json()).error === 'Trip not found.') return stopped || onGone();
    } catch {
      // Still unreachable: try again below.
    }
    if (!stopped) retry = setTimeout(connect, 3000);
  }

  let polled = false; // in the cloud the server closes each response on purpose

  function connect() {
    source = new EventSource(`/api/trips/${tripId}/stream`);
    source.onmessage = (event) => {
      const view = JSON.parse(event.data);
      polled = Boolean(view.poll);
      received(view).catch(disconnected);
    };
    // CLOSED means the browser has given up, so reconnecting is up to us.
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) return recover();
      // One expected close per answer. A second one in a row means the link really is down.
      if (polled && navigator.onLine) { polled = false; return; }
      disconnected();
    };
  }
  connect();
  addEventListener('offline', disconnected);

  return {
    async report(delayMin, which) {
      if (timer) return estimate([delayMin, now(), which]);
      // Show the answer at once: in the cloud the stream only brings it up to 15 seconds later.
      await received(await post(`/api/trips/${tripId}/report`, { delayMin, which, now: now() }));
    },
    stop() {
      stopped = true;
      source.close();
      clearTimeout(retry);
      clearInterval(timer);
      removeEventListener('offline', disconnected);
    },
  };
}
