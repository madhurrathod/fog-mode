// Local web server. Adds what a long-running process can do: live streams and its own timer.
import { createServer } from 'node:http';
import { buildApp } from './container.js';
import { createApi } from './api.js';

const app = await buildApp();
const { service } = app;
const api = createApi(app);

// The scoreboard: every screen watching a trip gets each new result as it happens.
const screens = new Map(); // trip id -> open responses
const latest = new Map();  // trip id -> last result
function publish(view) {
  latest.set(view.tripId, view);
  for (const res of screens.get(view.tripId) ?? []) res.write(`data: ${JSON.stringify(view)}\n\n`);
}

async function stream(req, res, id) {
  const trip = await service.getTrip(id).catch(() => null);
  if (!trip) {
    res.writeHead(404, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Trip not found.' }));
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.write('retry: 3000\n\n');
  if (!screens.has(id)) screens.set(id, new Set());
  screens.get(id).add(res);
  const heartbeat = setInterval(() => res.write(': alive\n\n'), 15_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    screens.get(id)?.delete(res);
  });
  // Demo trips run on the demo page's clock, so only replay what it last produced.
  if (trip.scenarioId == null) publish(await api.checkLive(id));
  else if (latest.has(id)) res.write(`data: ${JSON.stringify(latest.get(id))}\n\n`);
}

// What EventBridge does in AWS. The next round is booked only when this one ends, so rounds never pile up.
async function recheckLiveTrips() {
  for (const trip of await service.listActive()) {
    if (trip.scenarioId == null) await api.checkLive(trip.id).then(publish).catch((error) => console.error(error.message));
    await new Promise((resolve) => setImmediate(resolve)); // let waiting requests through
  }
  setTimeout(recheckLiveTrips, 30_000);
}
setTimeout(recheckLiveTrips, 30_000);

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) break;
  }
  return raw;
}

createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const watching = req.method === 'GET' && pathname.match(/^\/api\/trips\/([\w-]+)\/stream$/);
  if (watching) return stream(req, res, watching[1]).catch((error) => { console.error(error); res.end(); });
  const reply = await api.handle({ method: req.method, path: pathname, search: searchParams, readBody: () => readBody(req) });
  res.writeHead(reply.status, { 'content-type': reply.type });
  res.end(reply.body);
  if (reply.view) publish(reply.view);
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1', function () {
  console.log(`Fog Mode running at http://localhost:${this.address().port}`);
});
