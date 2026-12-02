// Notification fan-out. Pilot channels cost nothing:
//  - console + append-only outbox file (copy/paste into WhatsApp manually)
//  - SSE push to passenger pages (set up in server.js)
// Add real WhatsApp / FCM providers by pushing another sender onto `senders`.
import fs from 'node:fs';
import path from 'node:path';

export function createNotifier({ outboxFile, log = console.log } = {}) {
  const senders = [];
  return {
    addSender(fn) { senders.push(fn); },
    send(notices) {
      for (const n of notices) {
        const line = `[${n.at}] -> ${n.phone}: ${n.text}`;
        if (outboxFile) {
          fs.mkdirSync(path.dirname(outboxFile), { recursive: true });
          fs.appendFileSync(outboxFile, line + '\n');
        }
        log(line);
        for (const s of senders) { try { s(n); } catch (e) { log('sender error', e.message); } }
      }
    },
  };
}
