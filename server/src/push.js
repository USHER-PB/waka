// Web push: free, standard, no third-party account. VAPID keys are generated
// once and kept in data/vapid.json (git-ignored). Never commit them.
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';

export function loadVapid(file) {
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const keys = webpush.generateVAPIDKeys();
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  }
  return keys;
}

const TITLES = {
  LOADING_BAGS: 'Bring your bags', BOARDING: 'Come and board', DEPARTED: 'On the road',
  ON_BREAK: 'Break stop', ROLLING: 'LEAVING: back on the bus!', ARRIVED: 'You have arrived',
};

// Returns a notifier sender. `send` is injectable so tests need no network.
export function createPushSender({ store, vapid, subject = 'mailto:admin@waka.local', send, log = console.log }) {
  if (!send) {
    webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey);
    send = (sub, payload) => webpush.sendNotification(sub, payload, { TTL: 600, urgency: 'high' });
  }
  return async (n) => {
    const found = [...Object.values(store.data.trips)].flatMap((t) => t.passengers).find((p) => p.id === n.passengerId);
    if (!found?.push?.length) return;
    const urgent = n.kind === 'nudge' || n.state === 'ROLLING';
    const payload = JSON.stringify({
      title: n.kind === 'nudge' ? 'The bus is waiting for you!' : TITLES[n.state] || 'Waka',
      body: n.text, urgent, url: `/p/${found.token}`, tag: n.kind === 'nudge' ? 'nudge' : 'trip',
    });
    for (const sub of [...found.push]) {
      try { await send(sub, payload); } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { found.push = found.push.filter((s) => s.endpoint !== sub.endpoint); store.save(); }
        else log('push error', e.statusCode || e.message);
      }
    }
  };
}
