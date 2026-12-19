// Storage port: get / save / listActive. DynamoDB replaces this in AWS.
export function createMemoryRepo() {
  const trips = new Map();
  return {
    async get(id) { return trips.has(id) ? structuredClone(trips.get(id)) : null; },
    async save(trip) { trips.set(trip.id, structuredClone(trip)); },
    async listActive() { return [...trips.values()].filter((t) => !t.done).map((t) => structuredClone(t)); },
  };
}
