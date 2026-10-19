# 01 — Problem & Users

## One-line pitch

Intercity buses in Cameroon don't leave when the ticket says.
Waka tells passengers the *real* boarding and break moments, live.

## The problem (evidence-backed)

1. **No reliable departure time.** Agencies sell a nominal time (e.g. 08:00)
   that routinely slips by hours. Douala–Yaoundé has taken up to 7h for
   240 km (should be 3–4h). Deposits are taken, seats are assigned, but the
   departure moment is not honoured.
2. **Passengers fear being left.** At breaks (toilet / meal) people rush or
   skip necessities because the bus may leave without them. There are
   documented cases of buses departing during stops, leaving passengers behind
   with luggage still on board.
3. **Wasted waiting.** Passengers without luggage sit at the agency for hours
   because they cannot distinguish "loading luggage" from "actually boarding".

## What Waka is NOT

- Not a booking / ticketing app — that market is already served
  (Motoboy, Travada, Tixzy, Bookaam). We **integrate**, we don't rebuild.
- Not a road-repair or punctuality-guarantee company.
- Not a WhatsApp chat group. WhatsApp is a **delivery channel**, not the product.

## Core value

> We don't sell punctuality. We sell **truth about the real moment.**

The ticket's printed time is fiction. Waka replaces it with a live, honest
signal of what is actually happening right now.

## Users

| Role | Wants | Notes |
|---|---|---|
| **Passenger** (primary) | To know exactly when to be present; to relax during breaks | Acts on the notification; does not chat |
| **Conductor / Driver** (key secondary) | A fast, low-effort way to move the trip forward | **The trigger. If they don't act, the product is dead.** |
| **Agency** (buyer — hypothesis) | Less station crowding, fewer complaints, seat/bag planning | Willingness to pay is unproven — validate in Phase 1 |

## Riskiest assumptions (in order of danger)

1. **A conductor or driver will reliably press a button at each event.**
   Battery, credit, forgetting, or unwillingness (added accountability) can
   break this. If it breaks, every downstream feature is silent.
2. **Agencies will pay (or at least cooperate) to enable it.**
   Today's ambiguity partly benefits the operator; transparency shifts power
   to the passenger. The incentive must be checked.
3. **Passengers will act on the notifications** — leave home later, take a
   full break — rather than ignoring them and staying anxious.

Each assumption is a gate. Validate in `02-discovery-interview-guide.md`
before building anything in `03-mvp-spec.md`.
