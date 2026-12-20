// Every request the app answers, independent of where it runs (local server or Lambda).
import { readFile } from 'node:fs/promises';
import { InputError } from './core/tripService.js';
import { railFeed } from './adapters/railFeed.js';
import { liveMinute } from './core/time.js';

const FILES = {
  '/': ['index.html', 'text/html'], '/demo': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
};
for (const name of ['app.js', 'card.js', 'live.js', 'phone.js', 'push.js', 'settings.js', 'sw.js']) {
  FILES[`/${name}`] = [name, 'text/javascript'];
}
// Files the phone needs so it can run the same logic without a network.
for (const name of ['core/tripService.js', 'core/risk.js', 'core/transfer.js', 'core/alerts.js', 'core/time.js',
  'core/i18n.js', 'core/ticket.js', 'adapters/memoryRepo.js']) {
  FILES[`/shared/${name}`] = [`../src/${name}`, 'text/javascript'];
}
const PUBLIC = new URL('../public/', import.meta.url);

const json = (status, body) => ({ status, type: 'application/json', body: JSON.stringify(body) });
const notFound = (error = 'Not found') => json(404, { error });
const time = (value) => {
  if (!Number.isFinite(value)) throw new InputError('Missing current time.');
  return value;
};

export function createApi({ service, pushKey, family }) {
  // One change at a time per trip, so a timer and a request can't overwrite each other.
  const queues = new Map();
  function inTurn(id, task) {
    const run = (queues.get(id) ?? Promise.resolve()).then(task);
    const settled = run.catch(() => {}).then(() => { if (queues.get(id) === settled) queues.delete(id); });
    queues.set(id, settled);
    return run;
  }

  const findTrip = (id) => service.getTrip(id).catch((error) => {
    if (error instanceof InputError) return null;
    throw error;
  });

  async function checkLive(id, date = new Date()) {
    const trip = await service.getTrip(id);
    const first = await railFeed.getTrain(trip.firstId);
    const next = await railFeed.getTrain(trip.nextId);
    return inTurn(id, () => service.checkTrip(id, liveMinute(date, first.dep, next.dep, trip.date)));
  }

  async function read(path, query) {
    if (path === '/api/meta') return json(200, { patterns: railFeed.patterns(), pushKey });
    if (path === '/api/search/trains') return json(200, railFeed.searchTrains(query('q'), query('from'), Number(query('after')) || 0));
    if (path === '/api/search/stations') return json(200, railFeed.searchStations(query('q')));
    if (path === '/api/train') {
      const route = railFeed.getRoute(query('no'));
      return route ? json(200, route) : notFound('Train not found.');
    }
    if (path === '/api/connections') {
      const list = await railFeed.getConnections(query('from'), query('to'), Number(query('after')) || 0, 25);
      return json(200, list.filter((t) => t.number !== query('not')));
    }
    if (path === '/api/scenario') {
      const found = railFeed.getScenario(query('id'));
      if (!found) return notFound('Unknown demo.');
      const { reports, ...rest } = found;
      return json(200, rest);
    }
    const asked = path.match(/^\/api\/trips\/([\w-]+)$/);
    if (asked) return (await findTrip(asked[1])) ? json(200, { exists: true }) : notFound('Trip not found.');
    return notFound();
  }

  async function write(path, body) {
    if (path === '/api/trips') {
      const trip = await service.createTrip(body);
      return json(201, { id: trip.id });
    }
    const match = path.match(/^\/api\/trips\/([\w-]+)\/(check|report|pack|sync|push|end|family)$/);
    if (!match) return notFound();
    const [, id, action] = match;
    if (action === 'end') {
      await inTurn(id, async () => {
        // A failure to close the email channel must not keep the journey running.
        await family.stop(id).catch((error) => console.error('Family sharing:', error.message));
        await service.endTrip(id);
      });
      return json(200, { ok: true });
    }
    if (action === 'family') {
      await inTurn(id, () => family.invite(id, body.email));
      return json(200, { ok: true });
    }
    if (action === 'push') {
      await inTurn(id, () => service.setPush(id, body.subscription));
      return json(200, { ok: true });
    }
    if (action === 'pack') {
      // Everything saved on the phone before the signal goes. The push address stays on the server.
      const { push, family: shared, ...trip } = await service.getTrip(id);
      const first = await railFeed.getTrain(trip.firstId);
      const next = await railFeed.getTrain(trip.nextId);
      const backups = await railFeed.getConnections(first.to, next.to, first.arr);
      const trains = [first, next, ...backups.filter((t) => t.id !== next.id)];
      const stations = { [first.to]: await railFeed.getStation(first.to) };
      return json(200, { trip, zone: await railFeed.getDeadZone(trip.scenarioId), trains, stations });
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
    return { ...json(200, view), view };
  }

  async function handle({ method, path, search, readBody }) {
    try {
      if (method === 'GET' && Object.hasOwn(FILES, path)) {
        const [file, type] = FILES[path];
        return { status: 200, type: `${type}; charset=utf-8`, body: await readFile(new URL(file, PUBLIC), 'utf8') };
      }
      if (method === 'GET') return await read(path, (name) => search.get(name) ?? '');
      if (method !== 'POST') return notFound();
      const raw = await readBody();
      if (raw.length > 100_000) throw new InputError('Request too large.');
      let body;
      try { body = JSON.parse(raw || '{}'); } catch { throw new InputError('Invalid JSON.'); }
      return await write(path, body ?? {});
    } catch (error) {
      if (error instanceof InputError) return json(400, { error: error.message });
      console.error(error);
      return json(500, { error: 'Something went wrong.' });
    }
  }

  return { handle, checkLive };
}
