import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { buildService } from './container.js';
import { InputError } from './core/tripService.js';
import { railFeed } from './adapters/railFeed.js';
import { PACE } from './core/transfer.js';
import { liveMinute } from './core/time.js';

const service = await buildService();
const PUBLIC = new URL('../public/', import.meta.url);
const FILES = { '/': ['index.html', 'text/html'], '/demo': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/card.js': ['card.js', 'text/javascript'], '/settings.js': ['settings.js', 'text/javascript'], '/live.js': ['live.js', 'text/javascript'], '/sw.js': ['sw.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };

// Files the phone needs so it can run the same logic without a network.
const SHARED = ['core/tripService.js', 'core/risk.js', 'core/transfer.js', 'core/alerts.js', 'core/time.js', 'core/i18n.js', 'core/ticket.js', 'adapters/memoryRepo.js'];
for (const file of SHARED) FILES[`/shared/${file}`] = [`../src/${file}`, 'text/javascript'];
FILES['/phone.js'] = ['phone.js', 'text/javascript'];

// The scoreboard: every screen watching a trip gets each new result as it happens.
const screens = new Map(); // trip id -> open responses
const latest = new Map();  // trip id -> last result
function publish(view) {
  latest.set(view.tripId, view);
  for (const res of screens.get(view.tripId) ?? []) res.write(`data: ${JSON.stringify(view)}\n\n`);
  return view;
}

// One change at a time per trip, so the timer and a request can't overwrite each other.
const queues = new Map();
function inTurn(id, task) {
  const run = (queues.get(id) ?? Promise.resolve()).then(task);
  queues.set(id, run.catch(() => {}));
  return run;
}

async function checkLive(id) {
  const trip = await service.getTrip(id);
  const first = await railFeed.getTrain(trip.firstId);
  const next = await railFeed.getTrain(trip.nextId);
  return publish(await inTurn(id, () => service.checkTrip(id, liveMinute(new Date(), first.dep, next.dep))));
}

async function stream(req, res, id) {
  const trip = await service.getTrip(id);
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
  if (trip.scenarioId == null) await checkLive(id);
  else if (latest.has(id)) res.write(`data: ${JSON.stringify(latest.get(id))}\n\n`);
}

// What EventBridge does in AWS: recheck every live journey, whether or not anyone is looking.
// The next round is booked only when this one ends, so slow rounds never pile up.
async function recheckLiveTrips() {
  for (const trip of await service.listActive()) {
    if (trip.scenarioId == null) await checkLive(trip.id).catch((error) => console.error(error.message));
    await new Promise((resolve) => setImmediate(resolve)); // let waiting requests through
  }
  setTimeout(recheckLiveTrips, 30_000);
}
setTimeout(recheckLiveTrips, 30_000);

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new InputError('Request too large.');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw new InputError('Invalid JSON.'); }
}

const time = (value) => {
  if (!Number.isFinite(value)) throw new InputError('Missing current time.');
  return value;
};

createServer(async (req, res) => {
  try {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && FILES[pathname]) {
      const [file, type] = FILES[pathname];
      res.writeHead(200, { 'content-type': `${type}; charset=utf-8` });
      return res.end(await readFile(new URL(file, PUBLIC)));
    }
    const asked = pathname.match(/^\/api\/trips\/([\w-]+)$/);
    if (req.method === 'GET' && asked) {
      const found = await service.getTrip(asked[1]).catch((error) => { if (error instanceof InputError) return null; throw error; });
      return found ? send(res, 200, { exists: true }) : send(res, 404, { error: 'Trip not found.' });
    }
    const watching = pathname.match(/^\/api\/trips\/([\w-]+)\/stream$/);
    if (req.method === 'GET' && watching) return await stream(req, res, watching[1]);
    if (req.method === 'GET' && pathname.startsWith('/api/')) {
      const query = (name) => searchParams.get(name) ?? '';
      if (pathname === '/api/meta') return send(res, 200, { walk: PACE, patterns: railFeed.patterns() });
      if (pathname === '/api/search/trains') return send(res, 200, railFeed.searchTrains(query('q'), query('from'), Number(query('after')) || 0));
      if (pathname === '/api/search/stations') return send(res, 200, railFeed.searchStations(query('q')));
      if (pathname === '/api/train') {
        const route = railFeed.getRoute(query('no'));
        return route ? send(res, 200, route) : send(res, 404, { error: 'Train not found.' });
      }
      if (pathname === '/api/connections') {
        const list = await railFeed.getConnections(query('from'), query('to'), Number(query('after')) || 0, 25);
        return send(res, 200, list.filter((t) => t.number !== query('not')));
      }
      if (pathname === '/api/scenario') {
        const found = railFeed.getScenario(query('id'));
        if (!found) return send(res, 404, { error: 'Unknown demo.' });
        const { reports, ...rest } = found;
        return send(res, 200, rest);
      }
    }
    if (req.method === 'POST' && pathname === '/api/trips') {
      return send(res, 201, await service.createTrip(await readJson(req)));
    }
    const match = pathname.match(/^\/api\/trips\/([\w-]+)\/(check|report|pack|sync)$/);
    if (req.method === 'POST' && match) {
      const [, id, action] = match;
      const body = await readJson(req);
      if (action === 'pack') {
        // Everything saved on the phone before the signal goes.
        const trip = await service.getTrip(id);
        const first = await railFeed.getTrain(trip.firstId);
        const next = await railFeed.getTrain(trip.nextId);
        const backups = await railFeed.getConnections(first.to, next.to, first.arr);
        const trains = [first, next, ...backups.filter((t) => t.id !== next.id)];
        const stations = { [first.to]: await railFeed.getStation(first.to) };
        return send(res, 200, { trip, zone: await railFeed.getDeadZone(trip.scenarioId), trains, stations });
      }
      const view = await inTurn(id, async () => {
        if (action === 'sync') {
          await service.sync(id, body.trip);
          return service.checkTrip(id, time(body.now), { confirmed: true });
        }
        return action === 'check'
          ? service.checkTrip(id, time(body.now))
          : service.reportDelay(id, body.delayMin, time(body.now), body.which);
      });
      return send(res, 200, publish(view));
    }
    send(res, 404, { error: 'Not found' });
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    if (res.headersSent) return res.end();
    send(res, error instanceof InputError ? 400 : 500, { error: error instanceof InputError ? error.message : 'Something went wrong.' });
  }
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1', function () {
  console.log(`Fog Mode running at http://localhost:${this.address().port}`);
});
