# Waka

Real-time trip companion for Cameroon intercity bus travel.

Intercity buses in Cameroon don't leave when the ticket says. Waka tells
passengers the **real** boarding and break moments, live — via app push and
WhatsApp.

> We don't sell punctuality. We sell **truth about the real moment.**

## Documentation

Start here: [`docs/`](./docs/README.md)

- [01 — Problem & Users](./docs/01-problem-and-users.md)
- [02 — Discovery Interview Guide](./docs/02-discovery-interview-guide.md) ← next action
- [03 — MVP Spec](./docs/03-mvp-spec.md)
- [04 — Architecture](./docs/04-architecture.md)
- [05 — Competitor Check](./docs/05-competitors.md)
- [06 — Run the pilot (free)](./docs/06-run-the-pilot.md)
- [07 — Live demo & test plan](./docs/07-live-demo-test-plan.md)

## Scope (MVP)

One **trip room** per departure, one **conductor button**, live alerts to
everyone booked on that trip. Booking itself is integrated (Motoboy / Travada
/ Tixzy), not rebuilt.

## Status

Design phase + first local prototype (`server/`): trip state machine,
conductor button, passenger alerts, break headcount. Zero dependencies, runs
locally for free.

```bash
cd server && npm install && npm test
npm start                  # http://localhost:3000  (create trip, add passengers)
```

Pilot alerts go to `server/data/outbox.log` (copy into WhatsApp by hand) and
live to passenger pages. Real WhatsApp/FCM senders plug in via `notify.js`.
