// Turns the raw datameet/railways files (CC0, last updated 2016) into one small index.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const root = new URL('../data/', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(`raw/${file}`, root)));
const minutes = (value, day) => {
  if (!value || value === 'None') return null;
  const [h, m] = value.split(':').map(Number);
  return (day - 1) * 1440 + h * 60 + m;
};

const names = Object.fromEntries(read('stations.json').features.map((f) => [f.properties.code, f.properties.name]));

const rows = new Map();
for (const row of read('schedules.json')) {
  if (!rows.has(row.train_number)) rows.set(row.train_number, []);
  rows.get(row.train_number).push(row);
}

const trains = {};
const stations = {};
for (const [number, list] of rows) {
  list.sort((a, b) => a.id - b.id);
  const stops = [];
  let latest = -1;
  list.forEach((row, i) => {
    const day = row.day ?? 1;
    const arr = minutes(row.arrival, day);
    const dep = minutes(row.departure, day);
    if (arr == null && dep == null) return;
    // Equal arrival and departure means the train passes through without stopping.
    if (i > 0 && i < list.length - 1 && arr === dep) return;
    // Drop rows whose time runs backwards.
    if ((arr ?? dep) < latest || (dep != null && arr != null && dep < arr)) return;
    latest = dep ?? arr;
    stops.push([row.station_code, arr, dep]);
    stations[row.station_code] ??= names[row.station_code] ?? row.station_name;
  });
  if (stops.length >= 2) trains[number] = { name: list[0].train_name, stops };
}

mkdirSync(new URL('processed/', root), { recursive: true });
writeFileSync(new URL('processed/rail.json', root), JSON.stringify({ stations, trains }));
console.log(`Indexed ${Object.keys(trains).length} trains and ${Object.keys(stations).length} stations.`);
