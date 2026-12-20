// Storage that survives a restart, for running locally. Same port as memoryRepo.
// Each save touches one row, so the cost does not grow with the number of trips.
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

export function createSqliteRepo(path = fileURLToPath(new URL('../../data/trips.db', import.meta.url))) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, done INTEGER NOT NULL, createdAt INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS active ON trips (done);
    CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, used INTEGER NOT NULL, until INTEGER NOT NULL);`);
  db.prepare('DELETE FROM limits WHERE until < ?').run(Date.now());
  // One statement, so two requests at once can't both take the last place.
  const take = db.prepare(`INSERT INTO limits VALUES (?, 1, ?)
    ON CONFLICT (key) DO UPDATE SET used = used + 1 WHERE used < ?`);
  // A journey booked ahead carries its own, later, expiry.
  db.prepare("DELETE FROM trips WHERE createdAt < ? AND COALESCE(json_extract(body, '$.keepUntil'), 0) < ?")
    .run(Date.now() - KEEP_MS, Date.now());

  const read = db.prepare('SELECT body FROM trips WHERE id = ?');
  const write = db.prepare(`INSERT INTO trips VALUES (?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET done = excluded.done, body = excluded.body`);
  const active = db.prepare('SELECT body FROM trips WHERE done = 0');

  return {
    async claim(key, max, until) { return take.run(key, until, max).changes === 1; },
    async get(id) { const row = read.get(id); return row ? JSON.parse(row.body) : null; },
    async save(trip) { write.run(trip.id, trip.done ? 1 : 0, trip.createdAt, JSON.stringify(trip)); },
    async listActive() { return active.all().map((row) => JSON.parse(row.body)); },
  };
}
