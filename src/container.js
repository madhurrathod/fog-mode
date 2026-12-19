// The only file that chooses implementations. Swap adapters here (or via env vars).
import { createTripService } from './core/tripService.js';

export async function buildService(env = process.env) {
  const feed = env.FEED === 'mock'
    ? (await import('./adapters/mockFeed.js')).mockFeed
    : (await import('./adapters/railFeed.js')).railFeed;

  const repo = env.STORE === 'dynamodb'
    ? (await import('./aws/dynamoRepo.js')).createDynamoRepo(env.TRIPS_TABLE)
    : env.STORE === 'memory'
      ? (await import('./adapters/memoryRepo.js')).createMemoryRepo()
      : (await import('./adapters/sqliteRepo.js')).createSqliteRepo();

  const notifier = env.NOTIFIER === 'sns'
    ? (await import('./aws/snsNotifier.js')).createSnsNotifier(env.TOPIC_ARN)
    : (await import('./adapters/consoleNotifier.js')).consoleNotifier;

  return createTripService({ repo, feed, notifier });
}
