# 03 — MVP Spec

> Contains hypotheses. Anything not yet confirmed by
> `02-discovery-interview-guide.md` is an assumption, not a fact.

## MVP in one sentence

One **trip room** per departure, one **conductor button**, live alerts to
everyone booked on that trip — via app push and WhatsApp.

## The trip state machine (the whole invention)

```
BOOKED → LOADING_BAGS → BOARDING → DEPARTED → ON_BREAK → ROLLING → ARRIVED
```

| State | Who triggers | Auto-notify | Sent to |
|---|---|---|---|
| `BOOKED` | system (on booking) | "Trip created — we'll keep you posted" | all |
| `LOADING_BAGS` | conductor button | "Baggage loading NOW — come if you have bags" | pax **with** bags |
| `BOARDING` | conductor button | "Boarding now — bus leaves in ~30 min" | pax **without** bags |
| `DEPARTED` | conductor button | "We've departed" | all |
| `ON_BREAK` | conductor button | "Break — back in ~20 min" | all |
| `ROLLING` | conductor button | "Leaving in 10 min — come back now" | all |
| `ARRIVED` | conductor button | "Arrived at {destination}" | all |

## Notification routing (no sub-groups!)

- Passengers are **auto-enrolled by booking** — a "trip room" is simply the
  booking roster for that departure.
- The ticket's `has_luggage` flag decides whether the passenger receives the
  `LOADING_BAGS` alert or the `BOARDING` alert.
- **No manual group admin. Ever.** The roster does the routing.

### Why the break flow is the strongest feature

At a break the bus is **already moving**, so there is no "what time does it
really leave?" uncertainty. "We leave in 10 min" is precise and actionable
today — and nobody offers it. Lead the product with the break/roll flow.

## Conductor control (build this FIRST — it decides everything)

- ONE screen, ONE mode: a vertical list of states, tap to advance.
- **Offline-first:** queue the event locally, send when signal returns.
- If no signal and no queue: passengers see "estimated", **never silence**.
- Optional: GPS auto-suggests "bus is moving → ROLLING?" (confirm, not auto).

## Explicitly OUT of scope for v1

Payments, seat selection, cross-operator history, advanced UI, driver
analytics. Booking is **integrated**, not built.

## Success metrics (define BEFORE building)

| Metric | Why it matters |
|---|---|
| **#1 Conductor button-press rate per trip** | If low, the product is dead regardless of UI |
| % passengers receiving alerts | Delivery health |
| Drop in "left behind" complaints | Core value proof |
| Agency retention after pilot | Willingness to pay |
