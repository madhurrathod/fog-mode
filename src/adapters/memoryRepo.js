// Storage port: get / save / listActive. DynamoDB replaces this in AWS.
export function createMemoryRepo() {
  const trips = new Map();
  const counts = new Map();
  return {
    /** Counts one use of `key`; false once it has been used `max` times. */
    async claim(key, max) {
      const used = counts.get(key) ?? 0;
      if (used >= max) return false;
      counts.set(key, used + 1);
      return true;
    },
    async get(id) { return trips.has(id) ? structuredClone(trips.get(id)) : null; },
    async save(trip) { trips.set(trip.id, structuredClone(trip)); },
    async listActive() { return [...trips.values()].filter((t) => !t.done).map((t) => structuredClone(t)); },
  };
}
