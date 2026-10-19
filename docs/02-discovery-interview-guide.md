# 02 — Discovery Interview Guide (Phase 1)

**Goal:** kill the riskiest assumptions *before* building.
Talk to real people. ~15 min each. Listen more than you talk.

> This is the **next action**. Do not skip to building.
> Output of this doc feeds `03-mvp-spec.md`.

## A. Conductors / Drivers (5–10) — THE critical group

- Walk me through a normal departure: when do you *actually* decide to leave?
- What makes you leave later than planned? Earlier?
- At a break, how do you decide when to go? Do you count passengers?
- If an app sent "we leave in 10 min" to passengers, would you press it?
  - Who would press it — you or the conductor?
- What would stop you from pressing it? (battery, data, forgetting, unwilling?)
- Have you ever left someone behind at a stop? What happened?

**Signal to watch:** do they *volunteer* that it would help them, or just
agree politely? Polite agreement is not validation.

## B. Agencies (2–3)

- How do you communicate departure changes today? (WhatsApp? Shouting? Nothing?)
- What are your biggest complaints from passengers?
- Would you pay for this? How much? Per trip or per month?
- Would you require passengers to install an app, or prefer WhatsApp/SMS?

## C. Passengers (10–20)

- Last trip: did it leave when the ticket said? By how much was it off?
- At a break, what do you do? Do you feel rushed?
- Have you ever been left behind, or nearly?
- Would you install an app for this? Or prefer WhatsApp / SMS?

## Output format

Fill a simple table and keep it honest:

| Assumption | Who said what | Verdict (confirmed / busted) |
|---|---|---|
| Conductor will press the button | | |
| Agency will pay/cooperate | | |
| Passenger acts on notification | | |

**Decision gate:** if assumption #1 is busted, stop and rethink the trigger
before writing any product code.
