import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { createNotifier } from './notify.js';
import { createPushSender, loadVapid } from './push.js';
import { applyEvent, applyNudge, headcount, missing, setAboard, render, MESSAGES, TRANSITIONS } from './trip.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.join(here, '..', 'web');

export function createApp({ dataFile, outboxFile, vapidFile, pushSend, adminKey = process.env.WAKA_ADMIN_KEY, rateLimit = 240, log = console.log } = {}) {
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
    next: TRANSITIONS[trip.state], passengers: trip.passengers.map(({ token, push, ...p }) => ({ ...p, alertsOn: !!push?.length })),
    missing: missing(trip).map((p) => ({ id: p.id, name: p.name, phone: p.phone })),
    headcount: headcount(trip), nudges: trip.nudges || [],
    events: trip.events,
  });
  const passengerView = (trip, p) => ({
    name: p.name, hasLuggage: p.hasLuggage, aboard: p.aboard, route: trip.route,
    scheduledAt: trip.scheduledAt, state: trip.state, stateAt: trip.stateAt, mins: trip.stateMins,
    message: MESSAGES[trip.state] ? render(trip.state, trip, trip.stateMins) : null,
    // honest "estimated" fallback: tell the passenger how stale the last real update is
    lastRealUpdateAt: trip.stateAt,
    onBreakOrRolling: trip.state === 'ON_BREAK' || trip.state === 'ROLLING',
    // set only while this passenger is still outside and was nudged this break
    nudgedAt: (!p.aboard && (trip.state === 'ON_BREAK' || trip.state === 'ROLLING') && (trip.nudges || []).length)
      ? trip.nudges[trip.nudges.length - 1].at : null,
  });

  // tiny in-memory rate limit for writes: protects a public deployment from floods
  const hits = new Map();
  const limited = (req) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const minute = Math.floor(Date.now() / 60000);
    const h = hits.get(ip);
    if (!h || h.minute !== minute) { hits.set(ip, { minute, n: 1 }); if (hits.size > 5000) hits.clear(); return false; }
    return ++h.n > rateLimit;
  };

  const handler = async (req, res) => {
    try {
      // keys live in URLs, so never leak them through Referer; no sniffing
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/healthz') return json(res, 200, { ok: true });
      if (req.method === 'POST' && limited(req)) return json(res, 429, { error: 'slow down' });
      const parts = url.pathname.split('/').filter(Boolean);
      const key = url.searchParams.get('key');

      if (req.method === 'GET' && parts[0] === 'c' && parts[1]) return page(res, 'conductor.html');
      if (req.method === 'GET' && parts[0] === 'p' && parts[1]) return page(res, 'passenger.html');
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
      // Backup: download all trips (never the push keys). Needs an admin key to be set.
      if (req.method === 'GET' && url.pathname === '/api/admin/export') {
        if (!adminKey || key !== adminKey) return json(res, 401, { error: 'admin key required' });
        res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="waka-backup.json"' });
        return res.end(JSON.stringify(store.data, null, 2));
      }
      if (req.method === 'GET' && url.pathname === '/api/push/key') return json(res, 200, { publicKey: vapid.publicKey });

      if (parts[0] !== 'api') return json(res, 404, { error: 'not found' });

      // POST /api/trips  (agency/admin)
      if (req.method === 'POST' && parts[1] === 'trips' && parts.length === 2) {
        if (adminKey && key !== adminKey) return json(res, 401, { error: 'admin key required' });
        const b = await readBody(req);
        if (!b.origin || !b.destination) return json(res, 400, { error: 'origin and destination required' });
        const trip = store.createTrip({ route: `${b.origin} - ${b.destination}`, ...b });
        return json(res, 201, { id: trip.id, conductorKey: trip.conductorKey });
      }

      if (parts[1] === 'trips' && parts[2]) {
        const trip = store.getTrip(parts[2]);
        if (!trip) return json(res, 404, { error: 'trip not found' });

        // POST /api/trips/:id/passengers  (registration at booking)
        if (req.method === 'POST' && parts[3] === 'passengers') {
          if (adminKey && key !== adminKey && key !== trip.conductorKey) return json(res, 401, { error: 'key required' });
          const b = await readBody(req);
          if (!b.name || !b.phone) return json(res, 400, { error: 'name and phone required' });
          const p = store.addPassenger(trip, b);
          return json(res, 201, { id: p.id, link: `/p/${p.token}` });
        }

        // Everything below is conductor-only.
        if (key !== trip.conductorKey) return json(res, 401, { error: 'conductor key required' });

        if (req.method === 'GET' && parts.length === 3) return json(res, 200, conductorView(trip));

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

        if (req.method === 'GET' && parts[3] === 'stream') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
          res.write('retry: 3000\n\n');
          if (!watchers.has(trip.id)) watchers.set(trip.id, new Set());
          watchers.get(trip.id).add(res);
          req.on('close', () => watchers.get(trip.id)?.delete(res));
          return;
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
  // WAKA_DATA_DIR: point this at a persistent disk/volume when hosting.
  const dataDir = process.env.WAKA_DATA_DIR || path.join(here, '..', 'data');
  const { server, store } = createApp({
    dataFile: path.join(dataDir, 'waka.json'),
    outboxFile: path.join(dataDir, 'outbox.log'),
    vapidFile: path.join(dataDir, 'vapid.json'),
  });
  server.listen(port, '0.0.0.0', () => console.log(`Waka on port ${port}, data in ${dataDir}${process.env.WAKA_ADMIN_KEY ? '' : ' (WARNING: no WAKA_ADMIN_KEY set)'}`));
  const stop = () => { store.save(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
