import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, missing, setAboard } from '../src/trip.js';

const mk = () => ({
  id: 't', origin: 'Douala', destination: 'Yaoundé', state: 'BOOKED', events: [],
  passengers: [
    { id: 'a', phone: '1', hasLuggage: true, aboard: false },
    { id: 'b', phone: '2', hasLuggage: false, aboard: false },
  ],
});

test('LOADING_BAGS notifies only passengers with bags; BOARDING only without', () => {
  const t = mk();
  const r1 = applyEvent(t, { id: '1', to: 'LOADING_BAGS', mins: 50 });
  assert.deepEqual(r1.notices.map((n) => n.passengerId), ['a']);
  assert.match(r1.notices[0].text, /50 min/);
  const r2 = applyEvent(t, { id: '2', to: 'BOARDING', mins: 30 });
  assert.deepEqual(r2.notices.map((n) => n.passengerId), ['b']);
});

test('illegal transitions are rejected', () => {
  assert.throws(() => applyEvent(mk(), { id: '1', to: 'ROLLING' }), /illegal/);
});

test('events are idempotent by id (offline retry safe)', () => {
  const t = mk();
  applyEvent(t, { id: '1', to: 'BOARDING', mins: 30 });
  const again = applyEvent(t, { id: '1', to: 'BOARDING', mins: 30 });
  assert.equal(again.duplicate, true);
  assert.equal(t.events.length, 1);
});

test('break headcount: everyone outside until counted back; breaks can repeat', () => {
  const t = mk();
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) applyEvent(t, { id: String(i), to, mins: 20 });
  assert.equal(missing(t).length, 2);
  applyEvent(t, { id: 'r', to: 'ROLLING', mins: 10 });
  setAboard(t, 'a');
  assert.deepEqual(missing(t).map((p) => p.id), ['b']);
  applyEvent(t, { id: 'b2', to: 'ON_BREAK', mins: 15 }); // second break
  assert.equal(missing(t).length, 2);
  applyEvent(t, { id: 'x', to: 'ROLLING', mins: 5 });
  applyEvent(t, { id: 'y', to: 'ARRIVED' });
  assert.equal(t.state, 'ARRIVED');
});

import { headcount, applyNudge } from '../src/trip.js';

test('headcount counts who is back; allBack flips when everyone is', () => {
  const t = mk();
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) applyEvent(t, { id: String(i), to, mins: 20 });
  assert.deepEqual(headcount(t), { back: 0, total: 2, outside: 2, allBack: false });
  setAboard(t, 'a', true, 'self');
  assert.equal(t.passengers[0].aboardBy, 'self');
  setAboard(t, 'b');
  assert.equal(headcount(t).allBack, true);
  setAboard(t, 'b', false);
  assert.equal(t.passengers[1].aboardBy, null);
});

test('nudge alerts only people still outside, only during a break, idempotent', () => {
  const t = mk();
  assert.throws(() => applyNudge(t, { id: 'n0' }), /during a break/);
  for (const [i, to] of ['BOARDING', 'DEPARTED', 'ON_BREAK'].entries()) applyEvent(t, { id: String(i), to, mins: 20 });
  setAboard(t, 'a');
  const r = applyNudge(t, { id: 'n1' });
  assert.deepEqual(r.notices.map((n) => n.passengerId), ['b']);
  assert.equal(r.notices[0].kind, 'nudge');
  assert.equal(applyNudge(t, { id: 'n1' }).duplicate, true);
  assert.equal(t.nudges.length, 1);
});
