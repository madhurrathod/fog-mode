import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, verify } from 'node:crypto';
import { encrypt, generateVapidKey, publicKeyObject, sendPush, validSubscription, vapidHeader } from '../src/adapters/webPush.js';

const from64 = (text) => Buffer.from(text, 'base64url');

test('encryption reproduces the worked example in RFC 8291', () => {
  const subscription = { keys: {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  } };
  const out = encrypt('When I grow up, I want to be a watermelon', subscription, {
    salt: from64('DGv6ra1nlYgDCS1FRnbzlw'), privateKey: from64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
  });
  assert.equal(out.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('the server identity header is signed with its key', () => {
  const jwk = generateVapidKey();
  const [, token] = vapidHeader('https://fcm.googleapis.com/fcm/send/x', jwk, 'https://example.com').match(/t=([^,]+)/);
  const [head, claims, signature] = token.split('.');
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKeyObject(jwk), dsaEncoding: 'ieee-p1363' }, from64(signature)));
  assert.equal(JSON.parse(from64(claims)).aud, 'https://fcm.googleapis.com');
});

const browser = createECDH('prime256v1');
browser.generateKeys();
const subscription = (endpoint) => ({ endpoint, keys: { p256dh: browser.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } });

test('only real push services are accepted', () => {
  assert.ok(validSubscription(subscription('https://fcm.googleapis.com/fcm/send/abc')));
  assert.ok(validSubscription(subscription('https://web.push.apple.com/abc')));
  for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.example/x']) {
    assert.equal(validSubscription(subscription(bad)), false, bad);
  }
});

test('a dropped subscription is reported, not thrown', async () => {
  const options = { jwk: generateVapidKey(), subject: 'https://example.com' };
  const target = subscription('https://fcm.googleapis.com/fcm/send/abc');
  assert.equal(await sendPush(target, {}, { ...options, fetcher: async () => ({ ok: false, status: 410 }) }), false);
  assert.equal(await sendPush(target, {}, { ...options, fetcher: async () => ({ ok: true, status: 201 }) }), true);
});

test('the Lambda handler serves the app, creates a journey and runs the schedule', async () => {
  Object.assign(process.env, { STORE: 'memory', VAPID_KEY: JSON.stringify(generateVapidKey()) });
  const { handler } = await import('../src/aws/lambda.js');
  const call = (method, rawPath, body, rawQueryString = '') =>
    handler({ requestContext: { http: { method } }, rawPath, rawQueryString, body: body && JSON.stringify(body) });

  assert.match((await call('GET', '/')).body, /Fog Mode/);
  assert.equal((await call('GET', '/shared/core/i18n.js')).statusCode, 200);
  assert.equal((await call('GET', '/../package.json')).statusCode, 404);

  const firstId = '22424~NDLS~CNB~0';
  const list = JSON.parse((await call('GET', '/api/connections', null, 'from=CNB&to=LKO&after=1114')).body);
  const nextId = list.find((t) => t.dep - 1114 >= 45).id;
  const scenarioId = `fog|${firstId}|${nextId}`;
  const { id } = JSON.parse((await call('POST', '/api/trips', { firstId, nextId, scenarioId })).body);
  assert.equal((await call('POST', `/api/trips/${id}/push`, { subscription: subscription('https://evil.example/x') })).statusCode, 400);

  await call('POST', `/api/trips/${id}/check`, { now: 900 });
  const followed = await call('GET', `/api/trips/${id}/stream`);
  assert.match(followed.body, /retry: 15000[\s\S]*"poll":true/);
  assert.equal((await call('GET', '/api/trips/nope/stream')).statusCode, 404);

  assert.deepEqual(await handler({ source: 'aws.events' }), { checked: 0 });
});
