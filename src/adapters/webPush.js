// Web Push with Node's own crypto: payload encryption (RFC 8291) and server identity (VAPID, RFC 8292).
import { createCipheriv, createECDH, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const b64 = (buffer) => Buffer.from(buffer).toString('base64url');
const from64 = (text) => Buffer.from(text, 'base64url');
const hkdf = (secret, salt, info, length) => Buffer.from(hkdfSync('sha256', secret, salt, info, length));

// The server sends requests to this address, so only real push services are allowed.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

export function validSubscription(sub) {
  try {
    const url = new URL(sub.endpoint);
    return url.protocol === 'https:' && PUSH_HOSTS.test(url.hostname) && sub.endpoint.length < 1000 &&
      from64(sub.keys.p256dh).length === 65 && from64(sub.keys.auth).length === 16;
  } catch {
    return false;
  }
}

export function encrypt(payload, subscription, { salt = randomBytes(16), privateKey } = {}) {
  const browserKey = from64(subscription.keys.p256dh);
  const ecdh = createECDH('prime256v1');
  if (privateKey) ecdh.setPrivateKey(privateKey);
  else ecdh.generateKeys();
  const serverKey = ecdh.getPublicKey();

  const ikm = hkdf(ecdh.computeSecret(browserKey), from64(subscription.keys.auth),
    Buffer.concat([Buffer.from('WebPush: info\0'), browserKey, serverKey]), 32);
  const key = hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12);
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const sealed = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([serverKey.length]), serverKey, sealed]);
}

export const generateVapidKey = () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });

/** The key browsers need when they subscribe. */
export const publicKeyOf = (jwk) => b64(Buffer.concat([Buffer.from([4]), from64(jwk.x), from64(jwk.y)]));

export function vapidHeader(endpoint, jwk, subject, now = Date.now()) {
  const part = (value) => b64(JSON.stringify(value));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const signature = sign('sha256', Buffer.from(unsigned), { key: createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64(signature)}, k=${publicKeyOf(jwk)}`;
}
export const publicKeyObject = (jwk) => createPublicKey({ key: jwk, format: 'jwk' });

/** Returns false when the browser has dropped the subscription. */
export async function sendPush(subscription, message, { jwk, subject, fetcher = fetch }) {
  const response = await fetcher(subscription.endpoint, {
    method: 'POST',
    headers: {
      authorization: vapidHeader(subscription.endpoint, jwk, subject),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: '3600',
      urgency: 'high',
    },
    body: encrypt(JSON.stringify(message), subscription),
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  });
  if (response.status === 404 || response.status === 410) return false;
  if (!response.ok) throw new Error(`Push service answered ${response.status}`);
  return true;
}
