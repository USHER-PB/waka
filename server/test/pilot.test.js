import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoster } from '../src/roster.js';
import { buildReport } from '../src/report.js';
import { applyEvent, applyNudge, setAboard } from '../src/trip.js';
import { createApp } from '../src/server.js';

test('roster: parses commas, tabs, semicolons, bags words; reports bad lines', () => {
  const rows = parseRoster('Ngono Marie, 650000001, yes\nTchamba Paul;650000002;no\nFotso\t+237 650 000 003\toui\n, 650000004, no\nBad Phone, 12, no\n\n');
  assert.deepEqual(rows.map((r) => [r.name, r.phone, r.hasLuggage, !!r.error]), [
    ['Ngono Marie', '650000001', true, false],
    ['Tchamba Paul', '650000002', false, false],
    ['Fotso', '+237650000003', true, false],
    [undefined, undefined, undefined, true],
    [undefined, undefined, undefined, true],
  ]);
  assert.equal(rows[3].error, 'missing name');
  assert.equal(rows[4].error, 'phone looks too short');
});

const mk = () => ({
  id: 't', route: 'Douala - Yaounde', origin: 'Douala', destination: 'Yaounde', scheduledAt: '18:00',
  state: 'BOOKED', events: [], nudges: [],
  passengers: ['a', 'b', 'c'].map((id) => ({ id, phone: id, hasLuggage: false, aboard: false, push: id === 'a' ? [{}] : [] })),
});
const at = (hhmm) => new Date(`2026-12-02T${hhmm}:00Z`); // 17:xx UTC == 18:xx in Cameroon (UTC+1)

test('report: delay vs ticket, announcement error, break with someone left behind', () => {
  const t = mk();
  applyEvent(t, { id: '1', to: 'BOARDING', mins: 30 }, at('17:40')); // 18:40 local
  applyEvent(t, { id: '2', to: 'DEPARTED' }, at('18:20'));           // 19:20 local = +80 vs 18:00
  applyEvent(t, { id: '3', to: 'ON_BREAK', mins: 20 }, at('19:00'));
  setAboard(t, 'a'); setAboard(t, 'b');
  applyNudge(t, { id: 'n1' }, at('19:15'));
  applyEvent(t, { id: '4', to: 'ROLLING', mins: 10 }, at('19:20'));
  applyEvent(t, { id: '5', to: 'ARRIVED' }, at('19:30'));            // left while 'c' was still out
  const r = buildReport(t);
  assert.equal(r.departure.minutesAfterTicketTime, 80);
  assert.equal(r.departure.boardingToDepartedMins, 40);
  assert.equal(r.departure.announcementErrorMins, 10);          // said 30, took 40
  assert.deepEqual(r.conductor.skippedSteps, ['LOADING_BAGS']);
  assert.equal(r.conductor.buttonPresses, 5);
  assert.equal(r.breaks.length, 1);
  assert.deepEqual(r.breaks[0].backWhenLeaving, { back: 2, total: 3 });
  assert.equal(r.breaks[0].leftBehind, 1);
  assert.equal(r.breaks[0].actualBreakMins, 30);
  assert.equal(r.breaks[0].hurryUpsSent, 1);
  assert.equal(r.alerts.passengersWithAlertsOn, 1);
  assert.equal(r.alerts.hurryUps, 1);
});

test('report: empty trip and unparseable ticket time do not crash', () => {
  assert.equal(buildReport(mk()).empty, true);
  const t = mk(); t.scheduledAt = 'evening';
  applyEvent(t, { id: '1', to: 'BOARDING', mins: 5 }, at('17:00'));
  applyEvent(t, { id: '2', to: 'DEPARTED' }, at('17:10'));
  assert.equal(buildReport(t).departure.minutesAfterTicketTime, undefined);
});

test('API: demo trip, bulk paste, simulate returning, report', async () => {
  const { server } = createApp({ log: () => {}, demoDelayMs: 30 });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);

  const [s1, demo] = await post('/api/demo');
  assert.equal(s1, 201);
  const id = demo.id, k = demo.conductor.split('key=')[1], q = `?key=${k}`;
  let cv = await (await fetch(`${base}/api/trips/${id}${q}`)).json();
  assert.equal(cv.demo, true);
  assert.equal(cv.passengers.length, 12);
  assert.equal((await post(`/api/trips/${id}/simulate${q}`))[0], 409);   // not on a break yet
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) await post(`/api/trips/${id}/events${q}`, { id: `e${i}`, to, mins: 15 });
  const [s2, sim] = await post(`/api/trips/${id}/simulate${q}`);
  assert.equal(s2, 200);
  assert.equal(sim.scheduled, 11);                                     // everyone outside except "You (demo)"
  await new Promise((r) => setTimeout(r, 200));
  cv = await (await fetch(`${base}/api/trips/${id}${q}`)).json();
  assert.equal(cv.headcount.back, 11);                                // all but "You (demo)"
  assert.equal(cv.missing[0].name, 'You (demo)');

  // a real trip refuses simulation; bulk paste works and flags bad lines
  const [, trip] = await post('/api/trips', { origin: 'A', destination: 'B' });
  const tq = `?key=${trip.conductorKey}`;
  assert.equal((await post(`/api/trips/${trip.id}/simulate${tq}`))[0], 403);
  const [sb, bulk] = await post(`/api/trips/${trip.id}/bulk${tq}`, { text: 'Ada, 650000001, yes\nBo, 12, no\nCy, 650000003, no' });
  assert.equal(sb, 200);
  assert.equal(bulk.added, 2);
  assert.equal(bulk.results[1].error, 'phone looks too short');
  assert.match(bulk.results[0].link, /^\/p\/[0-9a-f]{16}$/);
  assert.equal((await post(`/api/trips/${trip.id}/bulk`, { text: 'x, 650000009, no' }))[0], 401);

  const rep = await (await fetch(`${base}/api/trips/${id}/report${q}`)).json();
  assert.equal(rep.conductor.buttonPresses, 3);
  assert.equal((await fetch(`${base}/r/${id}`)).status, 200);
  server.close();
});
