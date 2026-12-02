import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { createNotifier } from './notify.js';
import { createPushSender, loadVapid } from './push.js';
import { parseRoster } from './roster.js';
import { buildReport } from './report.js';
import QRCode from 'qrcode';
import { applyEvent, applyNudge, checkIn, undoCheckIn, headcount, missing, seats, setAboard, render, MESSAGES, TRANSITIONS } from './trip.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.join(here, '..', 'web');

export function createApp({ dataFile, outboxFile, vapidFile, pushSend, adminKey = process.env.WAKA_ADMIN_KEY, tzOffsetMin = Number(process.env.WAKA_TZ_OFFSET_MIN ?? 60), demoDelayMs = 15000, log = console.log } = {}) {
  const store = new Store(dataFile);
  const notifier = createNotifier({ outboxFile, log });
  const vapid = loadVapid(vapidFile);
  const streams = new Map(); // passengerId -> Set(res)
  const watchers = new Map(); // tripId -> Set(res) (conductor screens, live)
  const ping = (tripId) => { for (const r of watchers.get(tripId) || []) r.write('data: {}\n\n'); };

  notifier.addSender((n) => {
    for (const res of streams.get(n.passengerId) || []) res.write(`data: ${JSON.stringify({ state: n.state, kind: n.kind || 'state' })}\n\n`);
  });

  notifier.addSender(createPushSender({ store, vapid, send: pushSend, log }));

  const json = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e5) reject(new Error('too large')); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { reject(new Error('bad json')); } });
  });
  const page = (res, file) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(webDir, file)));
  };

  const conductorView = (trip) => ({
    id: trip.id, route: trip.route, origin: trip.origin, destination: trip.destination,
    scheduledAt: trip.scheduledAt, state: trip.state, stateAt: trip.stateAt,
    demo: !!trip.demo, seats: seats(trip), next: TRANSITIONS[trip.state],
    notBoarded: trip.passengers.filter((p) => !p.boarded).map((p) => ({ id: p.id, name: p.name })), passengers: trip.passengers.map(({ token, push, code, ...p }) => ({ ...p, alertsOn: !!push?.length })),
    missing: missing(trip).map((p) => ({ id: p.id, name: p.name, phone: p.phone })),
    headcount: headcount(trip), nudges: trip.nudges || [],
    events: trip.events,
  });
  const passengerView = (trip, p) => ({
    name: p.name, hasLuggage: p.hasLuggage, aboard: p.aboard, code: p.code, boarded: p.boarded, route: trip.route,
    scheduledAt: trip.scheduledAt, state: trip.state, stateAt: trip.stateAt, mins: trip.stateMins,
    message: MESSAGES[trip.state] ? render(trip.state, trip, trip.stateMins) : null,
    // honest "estimated" fallback: tell the passenger how stale the last real update is
    lastRealUpdateAt: trip.stateAt,
    history: trip.events.map((e) => ({ type: e.type, at: e.at, mins: e.mins })),
    onBreakOrRolling: trip.state === 'ON_BREAK' || trip.state === 'ROLLING',
    // set only while this passenger is still outside and was nudged this break
    nudgedAt: (!p.aboard && (trip.state === 'ON_BREAK' || trip.state === 'ROLLING') && (trip.nudges || []).length)
      ? trip.nudges[trip.nudges.length - 1].at : null,
  });

  // The desk sees everything about registration, including each passenger's personal link.
  const deskView = (trip) => ({
    id: trip.id, route: trip.route, scheduledAt: trip.scheduledAt, state: trip.state, seats: seats(trip),
    passengers: trip.passengers.map((p) => ({ id: p.id, name: p.name, phone: p.phone, hasLuggage: p.hasLuggage, code: p.code,
      boarded: p.boarded, alertsOn: !!p.push?.length, link: `/p/${p.token}` })),
  });

  const handler = async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/').filter(Boolean);
      const key = url.searchParams.get('key');

      if (req.method === 'GET' && parts[0] === 'c' && parts[1]) return page(res, 'conductor.html');
      if (req.method === 'GET' && parts[0] === 'p' && parts[1]) return page(res, 'passenger.html');
      if (req.method === 'GET' && parts[0] === 'r' && parts[1]) return page(res, 'report.html');
      if (req.method === 'GET' && parts[0] === 'd' && parts[1]) return page(res, 'desk.html');
      if (req.method === 'GET' && url.pathname === '/') return page(res, 'index.html');
      const STATIC = { '/static/waka.css': 'text/css', '/static/waka.js': 'text/javascript', '/static/icon.svg': 'image/svg+xml' };
      if (req.method === 'GET' && STATIC[url.pathname]) {
        res.writeHead(200, { 'content-type': STATIC[url.pathname], 'cache-control': 'public, max-age=3600' });
        return res.end(fs.readFileSync(path.join(webDir, path.basename(url.pathname))));
      }

      if (req.method === 'GET' && url.pathname === '/sw.js') {
        res.writeHead(200, { 'content-type': 'text/javascript', 'service-worker-allowed': '/', 'cache-control': 'no-cache' });
        return res.end(fs.readFileSync(path.join(webDir, 'sw.js')));
      }
      if (req.method === 'GET' && url.pathname === '/manifest.webmanifest') {
        res.writeHead(200, { 'content-type': 'application/manifest+json' });
        return res.end(fs.readFileSync(path.join(webDir, 'manifest.webmanifest')));
      }
      if (req.method === 'GET' && url.pathname === '/api/push/key') return json(res, 200, { publicKey: vapid.publicKey });

      if (req.method === 'GET' && url.pathname === '/api/qr') {
        const data = url.searchParams.get('data') || '';
        if (!data || data.length > 300) return json(res, 400, { error: 'data required (max 300 chars)' });
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' });
        return res.end(await QRCode.toString(data, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
      }

      if (parts[0] !== 'api') return json(res, 404, { error: 'not found' });

      // POST /api/demo: a fake trip with fake passengers to try the whole idea alone
      if (req.method === 'POST' && parts[1] === 'demo' && parts.length === 2) {
        if (adminKey && key !== adminKey) return json(res, 401, { error: 'admin key required' });
        const trip = store.createTrip({ route: 'Douala - Yaounde (demo)', origin: 'Douala', destination: 'Yaounde', scheduledAt: '18:00', capacity: 14 });
        trip.demo = true;
        const names = ['You (demo)', 'Ngono Marie', 'Tchamba Paul', 'Fotso Alain', 'Mbarga Josiane', 'Nkeng Brice', 'Atangana Rose', 'Kamga Yves', 'Biya Claire', 'Essomba Luc', 'Ndi Sandrine', 'Abena Joel'];
        names.forEach((n, i) => store.addPassenger(trip, { name: n, phone: `65000000${String(i).padStart(2, '0')}`, hasLuggage: i % 3 === 0 }));
        // everyone except "You" is already checked in at the door, so you can try the check-in yourself
        trip.passengers.slice(1).forEach((p) => { p.boarded = true; p.boardedAt = new Date().toISOString(); });
        return json(res, 201, { id: trip.id, desk: `/d/${trip.id}?key=${trip.deskKey}`, conductor: `/c/${trip.id}?key=${trip.conductorKey}`, passenger: `/p/${trip.passengers[0].token}`, report: `/r/${trip.id}?key=${trip.conductorKey}` });
      }

      // POST /api/trips  (agency/admin)
      if (req.method === 'POST' && parts[1] === 'trips' && parts.length === 2) {
        if (adminKey && key !== adminKey) return json(res, 401, { error: 'admin key required' });
        const b = await readBody(req);
        if (!b.origin || !b.destination) return json(res, 400, { error: 'origin and destination required' });
        const trip = store.createTrip({ route: `${b.origin} - ${b.destination}`, ...b });
        return json(res, 201, { id: trip.id, conductorKey: trip.conductorKey, deskKey: trip.deskKey, capacity: trip.capacity });
      }

      if (parts[1] === 'trips' && parts[2]) {
        const trip = store.getTrip(parts[2]);
        if (!trip) return json(res, 404, { error: 'trip not found' });

        // ---- Station desk: registration + door check-in (desk key, or the admin key) ----
        const isDesk = key === trip.deskKey || (adminKey && key === adminKey);
        if (parts[3] === 'passengers' || parts[3] === 'bulk' || parts[3] === 'checkin' || parts[3] === 'desk' || parts[3] === 'undo-checkin') {
          if (!isDesk) return json(res, 401, { error: 'desk key required' });

          if (req.method === 'GET' && parts[3] === 'desk') return json(res, 200, deskView(trip));

          if (req.method === 'POST' && parts[3] === 'passengers') {
            const b = await readBody(req);
            if (!b.name || !b.phone) return json(res, 400, { error: 'name and phone required' });
            const p = store.addPassenger(trip, b);
            if (!p) return json(res, 409, { error: `bus is full (${trip.capacity}/${trip.capacity} seats)` });
            ping(trip.id);
            return json(res, 201, { id: p.id, link: `/p/${p.token}`, code: p.code, seats: seats(trip) });
          }

          // paste a whole bus at once: "name, phone, bags" per line; stops at capacity
          if (req.method === 'POST' && parts[3] === 'bulk') {
            const b = await readBody(req);
            const rows = parseRoster(b.text);
            if (rows.length > 200) return json(res, 400, { error: 'max 200 passengers at a time' });
            const results = rows.map((r) => {
              if (r.error) return { line: r.line, error: r.error, raw: r.raw };
              const p = store.addPassenger(trip, r);
              if (!p) return { line: r.line, error: 'bus is full', raw: r.raw };
              return { line: r.line, id: p.id, name: r.name, hasLuggage: r.hasLuggage, link: `/p/${p.token}`, code: p.code };
            });
            ping(trip.id);
            return json(res, 200, { added: results.filter((x) => x.link).length, seats: seats(trip), results });
          }

          if (req.method === 'POST' && parts[3] === 'checkin') {
            const b = await readBody(req);
            const r = checkIn(trip, b.code);
            if (!r.ok) return json(res, 404, { error: r.error });
            store.save(); ping(trip.id);
            return json(res, 200, { already: r.already, name: r.passenger.name, hasLuggage: r.passenger.hasLuggage, seats: seats(trip) });
          }

          if (req.method === 'POST' && parts[3] === 'undo-checkin') {
            const b = await readBody(req);
            try { undoCheckIn(trip, b.passengerId); } catch (e) { return json(res, 404, { error: e.message }); }
            store.save(); ping(trip.id);
            return json(res, 200, deskView(trip));
          }
        }

        if (req.method === 'GET' && parts[3] === 'stream') {
          if (!isDesk && key !== trip.conductorKey) return json(res, 401, { error: 'key required' });
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
          res.write('retry: 3000\n\n');
          if (!watchers.has(trip.id)) watchers.set(trip.id, new Set());
          watchers.get(trip.id).add(res);
          req.on('close', () => watchers.get(trip.id)?.delete(res));
          return;
        }

        // Everything below is conductor-only.
        if (key !== trip.conductorKey) return json(res, 401, { error: 'conductor key required' });

        if (req.method === 'GET' && parts.length === 3) return json(res, 200, conductorView(trip));

        if (req.method === 'GET' && parts[3] === 'report') return json(res, 200, buildReport(trip, { tzOffsetMin }));

        // demo only: passengers (except "You") drift back from the break at random moments
        if (req.method === 'POST' && parts[3] === 'simulate') {
          if (!trip.demo) return json(res, 403, { error: 'simulation is for demo trips only' });
          if (trip.state !== 'ON_BREAK' && trip.state !== 'ROLLING') return json(res, 409, { error: 'start a break first' });
          const who = missing(trip).filter((p) => !p.name.startsWith('You'));
          who.forEach((p, i) => setTimeout(() => {
            if (trip.state !== 'ON_BREAK' && trip.state !== 'ROLLING') return;
            setAboard(trip, p.id, true, 'self'); store.save(); ping(trip.id);
          }, Math.round(demoDelayMs * Math.random() * (0.3 + (i % 3) / 3))).unref());
          return json(res, 200, { scheduled: who.length });
        }

        if (req.method === 'POST' && parts[3] === 'events') {
          const b = await readBody(req);
          let r;
          try { r = applyEvent(trip, b); } catch (e) { return json(res, 409, { error: e.message }); }
          if (!r.duplicate) { store.save(); notifier.send(r.notices); ping(trip.id); }
          return json(res, 200, { duplicate: !!r.duplicate, trip: conductorView(trip) });
        }

        if (req.method === 'POST' && parts[3] === 'nudge') {
          const b = await readBody(req);
          let r;
          try { r = applyNudge(trip, b); } catch (e) { return json(res, 409, { error: e.message }); }
          if (!r.duplicate) { store.save(); notifier.send(r.notices); ping(trip.id); }
          return json(res, 200, { duplicate: r.duplicate, sentTo: r.count ?? 0, trip: conductorView(trip) });
        }

        if (req.method === 'POST' && parts[3] === 'aboard') {
          const b = await readBody(req);
          try { setAboard(trip, b.passengerId, b.aboard !== false, 'conductor'); } catch (e) { return json(res, 404, { error: e.message }); }
          store.save(); ping(trip.id);
          return json(res, 200, conductorView(trip));
        }
      }

      if (parts[1] === 'p' && parts[2]) {
        const found = store.findPassenger(parts[2]);
        if (!found) return json(res, 404, { error: 'not found' });
        const { trip, passenger } = found;
        if (req.method === 'GET' && parts[3] === 'stream') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
          res.write('retry: 3000\n\n');
          if (!streams.has(passenger.id)) streams.set(passenger.id, new Set());
          streams.get(passenger.id).add(res);
          req.on('close', () => streams.get(passenger.id)?.delete(res));
          return;
        }
        if (req.method === 'POST' && parts[3] === 'push') {
          const sub = await readBody(req);
          if (!sub.endpoint || !sub.keys) return json(res, 400, { error: 'invalid subscription' });
          passenger.push = (passenger.push || []).filter((x) => x.endpoint !== sub.endpoint).concat(sub).slice(-3);
          store.save();
          return json(res, 200, { ok: true });
        }
        if (req.method === 'GET' && parts.length === 3) return json(res, 200, passengerView(trip, passenger));
        if (req.method === 'POST' && parts[3] === 'aboard') {
          setAboard(trip, passenger.id, true, 'self');
          store.save(); ping(trip.id);
          return json(res, 200, passengerView(trip, passenger));
        }
      }
      json(res, 404, { error: 'not found' });
    } catch (e) {
      json(res, 400, { error: e.message });
    }
  };

  return { server: http.createServer(handler), store };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 3000);
  const { server } = createApp({
    dataFile: path.join(here, '..', 'data', 'waka.json'),
    vapidFile: path.join(here, '..', 'data', 'vapid.json'),
    outboxFile: path.join(here, '..', 'data', 'outbox.log'),
  });
  server.listen(port, () => console.log(`Waka prototype on http://localhost:${port}`));
}
