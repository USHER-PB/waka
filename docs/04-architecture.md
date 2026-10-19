# 04 — Architecture & Build-vs-Borrow

> The target stack (mobile framework, backend language) is **not yet decided**.
> This doc records decisions, not implementations. Revisit once the stack is set.

## Principle

Building = cost. **Integrate anything that is not the wedge.**
The wedge is the live trip-state layer.

## Build (ours)

- Trip state machine + immutable event log
- Notification fan-out (app push + WhatsApp)
- Conductor control app (minimal, offline-first)
- Trip room roster (booking → passenger list)

## Borrow / integrate (not ours)

- Booking & payment (Mobile Money) — Motoboy / Travada / Tixzy
- WhatsApp messaging — Business API / provider
- Push delivery — FCM

## Core entities

```
Trip(id, route, scheduled_at, state, actual_depart_at)
Passenger(id, trip_id, has_luggage, phone)
TripEvent(trip_id, type, at, source[conductor|auto])
Notification(trip_id, target_group, channel, sent_at)
```

## The hard problem (design it — don't hand-wave)

Reliable event capture when:

- no data / no credit / dead battery
- conductor forgets or refuses

**Fallback ladder:** app queue → WhatsApp fallback → "estimated" UI.
Silence is never an acceptable state.

## Open technical questions

- How are passengers linked to a trip if we don't own the booking?
- Minimum viable identity (phone number?) given we store no tokens.
- Offline-first storage strategy for the conductor app.
- How do we detect "bus is moving" without draining the phone battery?

## Integration assumption to verify

If we integrate an existing booking provider, do we get the passenger roster
and `has_luggage` flag via API — or must the conductor/agency build the trip
room manually? **This is a blocking unknown for the whole design.**
