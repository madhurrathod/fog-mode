// The server's push identity. From the environment in the cloud, from a private local file otherwise.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVapidKey } from './adapters/webPush.js';

export function loadVapidKey(env = process.env, path = new URL('../data/vapid.json', import.meta.url)) {
  if (env.VAPID_KEY) return JSON.parse(env.VAPID_KEY);
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const jwk = generateVapidKey();
    mkdirSync(new URL('.', path), { recursive: true });
    writeFileSync(path, JSON.stringify(jwk), { mode: 0o600 });
    return jwk;
  }
}
