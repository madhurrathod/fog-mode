// Lambda handler for an EventBridge schedule, e.g. rate(5 minutes).
import { buildService } from '../container.js';

let service;

export async function handler() {
  service ??= await buildService();
  // Trip times are minutes from midnight IST of the travel day. This prototype assumes trips
  // were created today; store a travel date on the trip before real multi-day use.
  const ist = new Date(Date.now() + 330 * 60_000);
  const now = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const results = await service.checkAll(now);
  return { checked: results.length };
}
