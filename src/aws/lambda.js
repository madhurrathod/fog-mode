// The whole app in one Lambda: web requests through a function URL, rechecks from an EventBridge schedule.
import { buildApp } from '../container.js';
import { createApi } from '../api.js';

let ready;
const start = () => (ready ??= buildApp().then((app) => ({ ...app, api: createApi(app) })));

async function recheck({ service, api }) {
  const live = (await service.listActive()).filter((trip) => trip.scenarioId == null);
  for (let i = 0; i < live.length; i += 20) {
    await Promise.all(live.slice(i, i + 20).map((trip) => api.checkLive(trip.id).catch((error) => console.error(error.message))));
  }
  return { checked: live.length };
}

/**
 * Lambda can't hold a stream open, so each request gets the current result and a time to come back.
 * The browser's EventSource reconnects by itself, which turns the stream into polling.
 */
async function poll({ service, api }, id) {
  const trip = await service.getTrip(id).catch(() => null);
  if (!trip) return { statusCode: 404, headers: { 'content-type': 'application/json' }, body: '{"error":"Trip not found."}' };
  let view = null;
  if (trip.scenarioId == null) view = await api.checkLive(id);
  else if (trip.clock != null) view = await service.checkTrip(id, trip.clock, { readOnly: true });
  return {
    statusCode: 200,
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    body: `retry: 15000\n\n${view ? `data: ${JSON.stringify({ ...view, poll: true })}\n\n` : ''}`,
  };
}

export async function handler(event) {
  const app = await start();
  if (!event.requestContext?.http) return recheck(app);

  const { method } = event.requestContext.http;
  const path = event.rawPath;
  const watching = method === 'GET' && path.match(/^\/api\/trips\/([\w-]+)\/stream$/);
  if (watching) return poll(app, watching[1]);

  const reply = await app.api.handle({
    method,
    path,
    search: new URLSearchParams(event.rawQueryString),
    readBody: async () => (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body ?? ''),
  });
  // Remember the demo page's pretend clock, so a second screen can show the same moment.
  if (reply.view && path.endsWith('/check')) await app.service.setClock(reply.view.tripId, reply.view.now);
  return { statusCode: reply.status, headers: { 'content-type': reply.type }, body: reply.body };
}
