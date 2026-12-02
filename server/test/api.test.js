import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

test('end to end: trip, passengers, conductor events, headcount', async () => {
  const { server } = createApp({ log: () => {} });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);

  const [, trip] = await post('/api/trips', { origin: 'Douala', destination: 'Yaoundé', scheduledAt: '18:00' });
  const k = `?key=${trip.conductorKey}`;
  const [, pa] = await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'Ada', phone: '650000001', hasLuggage: true });
  await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'Bo', phone: '650000002', hasLuggage: false });

  assert.equal((await post(`/api/trips/${trip.id}/events`, { id: '1', to: 'BOARDING' }))[0], 401);
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) {
    assert.equal((await post(`/api/trips/${trip.id}/events${k}`, { id: `e${i}`, to, mins: 20 }))[0], 200);
  }
  const pv = await (await fetch(`${base}/api/p/${pa.link.split('/')[2]}`)).json();
  assert.equal(pv.state, 'ON_BREAK');
  assert.equal(pv.onBreakOrRolling, true);
  const [, after] = await post(`/api/p/${pa.link.split('/')[2]}/aboard`, {});
  assert.equal(after.aboard, true);
  const cv = await (await fetch(`${base}/api/trips/${trip.id}${k}`)).json();
  assert.deepEqual(cv.missing.map((m) => m.name), ['Bo']);
  server.close();
});

test('serves the shared stylesheet and pages', async () => {
  const { server } = createApp({ log: () => {} });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const css = await fetch(`${base}/static/waka.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await fetch(`${base}/static/waka.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(`${base}/static/../src/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/`)).status, 200);
  server.close();
});

test('conductor live stream, headcount and hurry-up nudge', async () => {
  const lines = [];
  const { server } = createApp({ log: (l) => lines.push(l) });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);
  const [, trip] = await post('/api/trips', { origin: 'A', destination: 'B' });
  const k = `?key=${trip.conductorKey}`;
  const [, p1] = await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'One', phone: '1', hasLuggage: false });
  await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'Two', phone: '2', hasLuggage: false });
  assert.equal((await post(`/api/trips/${trip.id}/nudge${k}`, { id: 'x' }))[0], 409); // not on break
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) await post(`/api/trips/${trip.id}/events${k}`, { id: `e${i}`, to, mins: 15 });

  // live stream pings the conductor when a passenger taps "I'm back"
  const ac = new AbortController();
  const stream = await fetch(`${base}/api/trips/${trip.id}/stream${k}`, { signal: ac.signal });
  const reader = stream.body.getReader();
  await reader.read(); // retry line
  await post(`/api/p/${p1.link.split('/')[2]}/aboard`, {});
  const { value } = await reader.read();
  assert.match(new TextDecoder().decode(value), /data:/);
  ac.abort();

  let cv = await (await fetch(`${base}/api/trips/${trip.id}${k}`)).json();
  assert.deepEqual(cv.headcount, { back: 1, total: 2, outside: 1, allBack: false });
  assert.equal(cv.passengers.find((p) => p.name === 'One').aboardBy, 'self');

  const [st, n] = await post(`/api/trips/${trip.id}/nudge${k}`, { id: 'n1' });
  assert.equal(st, 200);
  assert.equal(n.sentTo, 1);
  assert.ok(lines.some((l) => l.includes('-> 2:') && l.includes('waiting for you')));
  assert.ok(!lines.some((l) => l.includes('-> 1:') && l.includes('waiting for you')));
  server.close();
});

test('web push: subscribe, deliver to subscribed passenger only, prune dead subscriptions, admin key', async () => {
  const sent = [];
  let dead = false;
  const pushSend = async (sub, payload) => {
    if (dead) { const e = new Error('gone'); e.statusCode = 410; throw e; }
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  };
  const { server, store } = createApp({ log: () => {}, pushSend, adminKey: 'secret' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);

  assert.equal((await post('/api/trips', { origin: 'A', destination: 'B' }))[0], 401);
  assert.equal((await post('/api/trips?key=wrong', { origin: 'A', destination: 'B' }))[0], 401);
  const [st, trip] = await post('/api/trips?key=secret', { origin: 'A', destination: 'B' });
  assert.equal(st, 201);
  const k = `?key=${trip.conductorKey}`;
  const [, a] = await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'Ada', phone: '1', hasLuggage: false });
  await post(`/api/trips/${trip.id}/passengers${k}`, { name: 'Bo', phone: '2', hasLuggage: false });
  const tok = a.link.split('/')[2];

  assert.match((await (await fetch(`${base}/api/push/key`)).json()).publicKey, /^[\w-]{80,}$/);
  assert.equal((await post(`/api/p/${tok}/push`, { nope: 1 }))[0], 400);
  assert.equal((await post(`/api/p/${tok}/push`, { endpoint: 'https://push.example/ada', keys: { p256dh: 'x', auth: 'y' } }))[0], 200);
  assert.equal((await (await fetch(`${base}/api/trips/${trip.id}${k}`)).json()).passengers.find((p) => p.name === 'Ada').alertsOn, true);
  // the conductor view never exposes subscription secrets
  assert.ok(!JSON.stringify(await (await fetch(`${base}/api/trips/${trip.id}${k}`)).json()).includes('push.example'));

  await post(`/api/trips/${trip.id}/events${k}`, { id: 'e1', to: 'BOARDING', mins: 30 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 1);            // Bo is not subscribed: no push
  assert.equal(sent[0].endpoint, 'https://push.example/ada');
  assert.match(sent[0].payload.body, /Boarding now/);
  assert.equal(sent[0].payload.url, `/p/${tok}`);

  dead = true;                              // browser unsubscribed: server prunes it
  await post(`/api/trips/${trip.id}/events${k}`, { id: 'e2', to: 'DEPARTED' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(store.findPassenger(tok).passenger.push.length, 0);
  server.close();
});

test('deploy basics: healthz, security headers, backup export, rate limit', async () => {
  const { server } = createApp({ log: () => {}, adminKey: 'k', rateLimit: 3 });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const h = await fetch(`${base}/healthz`);
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await fetch(`${base}/api/admin/export`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/export?key=bad`)).status, 401);
  const ok = await fetch(`${base}/api/admin/export?key=k`);
  assert.equal(ok.status, 200);
  assert.ok(!JSON.stringify(await ok.json()).includes('privateKey'));
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await fetch(`${base}/api/trips?key=k`, { method: 'POST', body: JSON.stringify({ origin: 'A', destination: 'B' }) })).status);
  assert.deepEqual(codes.slice(0, 3), [201, 201, 201]);
  assert.equal(codes[4], 429);
  server.close();
});

test('export is refused when no admin key is configured', async () => {
  const { server } = createApp({ log: () => {}, adminKey: undefined });
  await new Promise((r) => server.listen(0, r));
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/admin/export`)).status, 401);
  server.close();
});
