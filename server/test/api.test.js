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
