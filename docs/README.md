# Waka — Docs

Intercity buses in Cameroon don't leave when the ticket says.
Waka tells passengers the **real** boarding and break moments, live.

## Reading order

| # | Doc | Purpose |
|---|---|---|
| 01 | [Problem & Users](./01-problem-and-users.md) | Why this exists, who it's for, riskiest assumptions |
| 02 | [Discovery Interview Guide](./02-discovery-interview-guide.md) | **Next action** — validate assumptions with real people |
| 03 | [MVP Spec](./03-mvp-spec.md) | What to build: state machine, notification routing, conductor control |
| 04 | [Architecture](./04-architecture.md) | How: build vs. borrow, entities, offline fallback |

**Order matters.** 01 proves *why*, 02 is what you *do next*, 03 is *what*,
04 is *how*. Don't skip 02 — it's the cheapest way to avoid building the
wrong thing.

## Status legend

- Sections marked as *hypothesis* / *assumption* are **not yet validated**.
- `02` is the gate: if conductors won't press the button, the design changes.

## Open questions

- Target stack (mobile framework / backend) — undecided, affects `04`.
- Booking-provider API access (roster + luggage flag) — blocking unknown.
