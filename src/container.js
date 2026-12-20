// The only file that chooses implementations. Swap adapters here (or via env vars).
import { createTripService } from './core/tripService.js';
import { createPushNotifier } from './adapters/pushNotifier.js';
import { publicKeyOf, validSubscription } from './adapters/webPush.js';
import { loadVapidKey } from './vapid.js';
import { createFamilyShare } from './familyShare.js';

export async function buildApp(env = process.env) {
  const feed = env.FEED === 'mock'
    ? (await import('./adapters/mockFeed.js')).mockFeed
    : (await import('./adapters/railFeed.js')).railFeed;

  const repo = env.STORE === 'dynamodb'
    ? (await import('./aws/dynamoRepo.js')).createDynamoRepo(env.TRIPS_TABLE)
    : env.STORE === 'memory'
      ? (await import('./adapters/memoryRepo.js')).createMemoryRepo()
      : (await import('./adapters/sqliteRepo.js')).createSqliteRepo();

  const also = env.NOTIFIER === 'sns'
    ? (await import('./aws/snsNotifier.js')).createSnsNotifier(env.TOPIC_ARN)
    : (await import('./adapters/consoleNotifier.js')).consoleNotifier;

  const mailer = env.FAMILY === 'sns'
    ? (await import('./aws/snsMailer.js')).createSnsMailer()
    : (await import('./adapters/consoleMailer.js')).consoleMailer;
  const family = createFamilyShare({ repo, mailer });

  const jwk = loadVapidKey(env);
  // Push services want a way to identify the sender. Set VAPID_SUBJECT to your site's address.
  const notifier = createPushNotifier({ jwk, subject: env.VAPID_SUBJECT ?? 'https://example.com', also, family });

  return { service: createTripService({ repo, feed, notifier, validPush: validSubscription }), pushKey: publicKeyOf(jwk), family };
}
