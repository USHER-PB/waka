// Trip state machine: pure logic, no I/O.

export const STATES = [
  'BOOKED', 'LOADING_BAGS', 'BOARDING', 'DEPARTED', 'ON_BREAK', 'ROLLING', 'ARRIVED',
];

// Breaks can repeat: ROLLING -> ON_BREAK -> ROLLING ...
export const TRANSITIONS = {
  BOOKED: ['LOADING_BAGS', 'BOARDING'],
  LOADING_BAGS: ['BOARDING'],
  BOARDING: ['DEPARTED'],
  DEPARTED: ['ON_BREAK', 'ARRIVED'],
  ON_BREAK: ['ROLLING'],
  ROLLING: ['ON_BREAK', 'ARRIVED'],
  ARRIVED: [],
};

// audience: all | with_bags | without_bags
// {mins} comes from the conductor (the real, human estimate).
export const MESSAGES = {
  LOADING_BAGS: { audience: 'with_bags', text: 'Baggage loading NOW. Come with your bags within {mins} min.' },
  BOARDING: { audience: 'without_bags', text: 'Boarding now. The bus leaves in about {mins} min.' },
  DEPARTED: { audience: 'all', text: 'The bus has departed {origin}.' },
  ON_BREAK: { audience: 'all', text: 'Break stop. Back on the bus in {mins} min. Do not wander far.' },
  ROLLING: { audience: 'all', text: 'LEAVING in {mins} min. Come back to the bus NOW.' },
  ARRIVED: { audience: 'all', text: 'Arrived at {destination}.' },
};

export function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

export function audienceFor(state, passenger) {
  const m = MESSAGES[state];
  if (!m) return false;
  if (m.audience === 'all') return true;
  return m.audience === 'with_bags' ? passenger.hasLuggage : !passenger.hasLuggage;
}

export function render(state, trip, mins) {
  const m = MESSAGES[state];
  if (!m) return null;
  return m.text
    .replace('{mins}', String(mins ?? '?'))
    .replace('{origin}', trip.origin)
    .replace('{destination}', trip.destination);
}

// Apply a conductor event. Returns { trip, event, notices } or throws.
// Idempotent on event.id so an offline queue can safely retry.
export function applyEvent(trip, input, now = new Date()) {
  const { id, to, mins, source = 'conductor' } = input;
  if (!id) throw new Error('event id required');
  if (trip.events.some((e) => e.id === id)) {
    return { trip, event: trip.events.find((e) => e.id === id), notices: [], duplicate: true };
  }
  if (!canTransition(trip.state, to)) {
    throw new Error(`illegal transition ${trip.state} -> ${to}`);
  }
  const at = now.toISOString();
  // snapshot BEFORE the state changes: at a roll-out this is who was back when the bus left
  const event = { id, type: to, from: trip.state, mins: mins ?? null, at, source, headcount: headcount(trip) };
  trip.events.push(event);
  trip.state = to;
  trip.stateMins = mins ?? null;
  trip.stateAt = at;
  if (to === 'DEPARTED' && !trip.actualDepartAt) trip.actualDepartAt = at;
  // New break/roll round: everyone is "outside" until counted back in.
  if (to === 'ON_BREAK') for (const p of trip.passengers) { p.aboard = false; p.aboardBy = null; }
  if (to === 'DEPARTED') for (const p of trip.passengers) { p.aboard = true; p.aboardBy = 'system'; }

  const notices = trip.passengers
    .filter((p) => audienceFor(to, p))
    .map((p) => ({ tripId: trip.id, passengerId: p.id, phone: p.phone, state: to, text: render(to, trip, mins), at }));
  event.notified = notices.length;
  return { trip, event, notices };
}

// Who is not yet counted back on the bus (break headcount).
export function missing(trip) {
  if (trip.state !== 'ON_BREAK' && trip.state !== 'ROLLING') return [];
  return trip.passengers.filter((p) => !p.aboard);
}

// "20 of 30 back" for the current break.
export function headcount(trip) {
  const total = trip.passengers.length;
  const back = trip.passengers.filter((p) => p.aboard).length;
  const onBreak = trip.state === 'ON_BREAK' || trip.state === 'ROLLING';
  return { back, total, outside: total - back, allBack: onBreak && total > 0 && back === total };
}

// by: 'self' (passenger tapped "I'm back"), 'conductor' (driver ticked/confirmed).
export function setAboard(trip, passengerId, aboard = true, by = 'conductor') {
  const p = trip.passengers.find((x) => x.id === passengerId);
  if (!p) throw new Error('passenger not found');
  p.aboard = aboard;
  p.aboardBy = aboard ? by : null;
  return p;
}

// "Hurry up": alert only the people still outside. Idempotent on id.
export function applyNudge(trip, { id }, now = new Date()) {
  if (!id) throw new Error('nudge id required');
  trip.nudges = trip.nudges || [];
  if (trip.nudges.some((n) => n.id === id)) return { duplicate: true, notices: [] };
  if (trip.state !== 'ON_BREAK' && trip.state !== 'ROLLING') throw new Error('nudges only during a break');
  const at = now.toISOString();
  const out = missing(trip);
  trip.nudges.push({ id, at, count: out.length });
  const text = 'The bus is waiting for you. Come back NOW!';
  const notices = out.map((p) => ({ tripId: trip.id, passengerId: p.id, phone: p.phone, state: trip.state, kind: 'nudge', text, at }));
  return { duplicate: false, notices, count: out.length };
}

// Door check-in: the boarding pass code proves a passenger is registered (and paid).
export function checkIn(trip, code, now = new Date()) {
  const p = trip.passengers.find((x) => x.code === String(code || '').trim());
  if (!p) return { ok: false, error: 'unknown code: not registered on this trip' };
  const already = p.boarded;
  if (!already) { p.boarded = true; p.boardedAt = now.toISOString(); }
  return { ok: true, already, passenger: p };
}

export function undoCheckIn(trip, passengerId) {
  const p = trip.passengers.find((x) => x.id === passengerId);
  if (!p) throw new Error('passenger not found');
  p.boarded = false; p.boardedAt = null;
  return p;
}

// Seats: registered vs capacity, boarded vs registered.
export function seats(trip) {
  const registered = trip.passengers.length;
  const capacity = trip.capacity || 56;
  const boarded = trip.passengers.filter((p) => p.boarded).length;
  return { capacity, registered, left: capacity - registered, boarded, notBoarded: registered - boarded };
}
