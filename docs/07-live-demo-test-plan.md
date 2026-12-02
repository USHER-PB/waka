# 07 — Live Demo & Test Plan

Goal: in about 45 minutes, prove the idea works end to end on **real phones**,
find what feels wrong, and have something to show a conductor or station owner.

> Everything marked "expected" was checked in a desktop browser and by
> automated tests. **Never yet tried on real phones**: that is what this plan is for.
> Write what actually happens in the Result column.

## 0. What you need

| Item | Why |
|---|---|
| Laptop with Node 20+ | Runs the app |
| 1 Android phone (Chrome) | Passenger "You". Best for push alerts |
| 1 more phone or a 2nd laptop tab | Driver screen |
| Optional: an iPhone | Tests the "Add to Home Screen" path |
| Optional: 2 to 4 friends | Realistic rehearsal (section 4) |
| Free tunnel (`cloudflared`) | Gives phones a secure `https://` address, required for push alerts |

Why a tunnel: phones only allow push alerts on `https://`. `http://192.168.x.x`
over Wi-Fi will show the pages but **push will not work**.

## 1. Start the app (10 min)

```bash
git pull
cd server
npm install
WAKA_ADMIN_KEY=demo123 npm start        # http://localhost:3000
```
Second terminal (install `cloudflared` from Cloudflare's site first):
```bash
cloudflared tunnel --url http://localhost:3000
```
It prints a `https://....trycloudflare.com` address. **Open that address (not
localhost) on the laptop too**, so every link and QR code points to it.

- [ ] Open the tunnel address on your phone: the setup page loads.
- [ ] Type admin key `demo123` and tap **Try a demo trip**. Four links appear:
      **1 Desk, 2 Driver, 3 Passenger ("You"), 4 Report**.

The demo is a Douala to Yaounde trip, 18:00, **14 seats**, 12 fake passengers.
Everyone except "You (demo)" is already checked in. Four people have bags:
You, Fotso Alain, Kamga Yves, Essomba Luc.

## 2. The 15-minute demo script (say it as a story)

Set up the screens: **Driver** on the laptop, **Passenger** on your Android
phone, **Desk** in another tab. On the phone, open link 3.

| # | Do | Expected | Result |
|---|---|---|---|
| 1 | Phone: tap **Turn on alerts**, allow | Card disappears; page still works | |
| 2 | Phone: look at the page | Big 4-digit **boarding code** and a QR. Message "No update yet" | |
| 3 | Driver: tap **Loading bags**, enter 50 | Phone gets a notification **"Baggage loading NOW... within 50 min"** (You have bags) | |
| 4 | Driver: tap **Boarding**, enter 30 | Phone gets **no** alert (You have bags; boarding alert goes to people without) | |
| 5 | Desk: type the code from the phone, tap **Check in** | Green "You (demo) (bags) checked in". Phone shows "Checked in at the door". Driver "not yet at the bus" drops to 0 | |
| 6 | Desk: type `0000`, **Check in** | Red "not registered on this trip" (the stranger test) | |
| 7 | Desk: register "Walk Up", phone `650111222` | QR appears. Seats become 13/14. Driver shows 1 not at the bus | |
| 8 | Desk: register 2 more people | The 1st works (seats 14/14); the 2nd is refused with **"bus is full"** | |
| 9 | Driver: **Departed** | Phone: "The bus has departed Douala". Report later shows time vs ticket | |
| 10 | Driver: **Break stop**, enter 15 | Phone: **"Break stop. Back on the bus in 15 min"**. Driver shows **"0 of 14 back"**, everyone listed as still outside | |
| 11 | Driver: tap **Demo: simulate passengers returning** | Over a few seconds the counter rises to **13 of 14**. Only "You (demo)" stays outside | |
| 12 | Driver: tap **Hurry up** | Phone: red banner "The bus is waiting for you", vibrates, a notification | |
| 13 | Phone: tap **I am back on the bus** | Driver counter **14 of 14**, message "All back. Ready to go." (within about a second) | |
| 14 | Driver: **Leaving soon!**, enter 5 | Phone turns **red**, pulses, notification "LEAVING: back on the bus!" | |
| 15 | Driver: **Arrived** | Phone: "Arrived at Yaounde" | |
| 16 | Open the **Report** | Shows presses, skipped step (if any), the break and "left with 14 of 14", hurry-ups 1, alerts sent | |

Tip: do a **second break** to see the problem this app exists to solve. After
step 14 press **Break stop** again, simulate passengers returning, but **don't**
tap "I am back" on the phone. Press **Leaving soon!** and then **Arrived**.
The report shows the bus left with **13 of 14 back (1 left behind)**.

## 3. Extra tests

| ID | Test | How | Expected | Result |
|---|---|---|---|---|
| E1 | Phone closed | Lock the phone, press a driver button | Notification arrives on the lock screen | |
| E2 | Offline driver | Driver phone in airplane mode, press a button | "Offline: 1 update(s) waiting". Turn airplane mode off: it sends when the phone reconnects (at most about 15 s later) and passengers get the alert | |
| E3 | No signal passenger | Passenger phone in airplane mode | Page shows "No signal: showing the last known update" and "Last update N min ago" | |
| E4 | Double press | Press the same driver button twice quickly | State changes once; no duplicate alerts | |
| E5 | Wrong order | Try to press **Arrived** before **Departed** | Not offered (only valid next steps are shown) | |
| E6 | Phone vs desktop | Open driver screen on a phone, then a laptop | Phone: buttons stuck at the bottom. Laptop: two-column dashboard | |
| E7 | Lite mode | Driver page, tap **Toggle lite mode** | Blur and animation off, colors kept. Check on a cheap phone | |
| E8 | iPhone | Open link 3 on an iPhone in Safari | Card says to use Share > Add to Home Screen; after doing it, **Turn on alerts** works | |
| E9 | Wrong keys | Edit the driver link's `key=` to garbage | Page cannot load data (401). The driver key cannot register passengers | |
| E10 | Admin key | Setup page with a wrong admin key | "Wrong or missing admin key." | |
| E11 | Outbox | Open `server/data/outbox.log` | One line per alert sent (name, phone, text) | |
| E12 | Door code scan (Android Chrome) | Desk page: **Scan boarding pass**, point at the passenger QR | Checks the person in. **Untested; typing the code is the fallback** | |

## 4. Rehearsal with real people (optional, 30 min)

Create a **real** trip on the setup page (not demo), 10 to 20 seats. Roles:

- **Desk person:** registers each friend with their real phone, shows the QR, friend scans and taps "Turn on alerts".
- **Conductor:** has only the driver screen. **Never** touch individual people.
- **Friends:** keep phones in pockets; go for a "break" outside; come back **only** when they get the alert.

Run: bags loading, boarding, departed, a 5-minute break, hurry-up, leaving.
Then read the Report together.

## 5. What to measure (go / no-go)

From doc 03. Fill in after the rehearsal or a real trip.

| Question | Target | Actual |
|---|---|---|
| Did the conductor press every step without being reminded? | Yes | |
| How many seconds did a break cost the conductor? | under 15 | |
| % of people who got the alert on their phone | over 90% | |
| % who turned alerts on at the desk | over 80% | |
| Anyone left behind at a break? | 0 | |
| Did the "minutes" they typed match reality? | within 10 min | |

## 6. Questions for a conductor or station owner

1. Would you tap these buttons at every stop? What would make you stop?
2. Is typing a number of minutes (30, 20, 10) easy or annoying?
3. Is the driver screen readable in the sun, with one hand?
4. Would the desk register passengers at booking? Where do they struggle?
5. Do your passengers have smartphones and data? What share?
6. Would it make your station look more trustworthy? Would you pay for it, and how much?

## 7. If something goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| "Turn on alerts" missing or "blocked" | Not on `https://`, or permission denied | Use the tunnel address; reset the site's permission in the browser |
| Notification never arrives | Phone asleep with battery saver, or alerts not enabled | Turn alerts on again; check E11 that the server did send |
| Links stopped working | Tunnel restarted, new address | Restart the demo from the new address |
| Everything gone after a restart | Data folder was deleted | `server/data/` holds trips and push keys; don't delete it mid-demo |
| QR opens `localhost` | Setup opened via `localhost` | Open the tunnel address, then create the trip again |
| Camera scan does nothing | Browser lacks `BarcodeDetector` | Type the 4-digit code |

## 8. Known limits (so you are not surprised)

- Passengers **without a smartphone** are not handled yet.
- The free tunnel address changes every restart; the laptop must stay on.
- Camera scanning is untested and only on some Android browsers.
- Push needs a phone with data or Wi-Fi; there is no SMS/WhatsApp fallback.
- Time in the report uses Cameroon time (UTC+1) for the ticket comparison.
- A demo trip's report shows odd numbers (for example "-120 min vs ticket"), because the fake ticket is 18:00.

## 9. Results sheet

```
Date / place:           Devices:
Tester:                 Network:
Steps that failed:
What confused people:
What they asked for:
Go / no-go:
```
