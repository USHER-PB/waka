// Tiny JSON-file store. Local, free, good enough for a pilot.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class Store {
  constructor(file) {
    this.file = file;
    this.data = { trips: {} };
    if (file && fs.existsSync(file)) this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
  token() { return crypto.randomBytes(8).toString('hex'); }
  createTrip({ route, origin, destination, scheduledAt, capacity }) {
    const trip = {
      id: this.token(), conductorKey: this.token(), deskKey: this.token(),
      capacity: Math.min(100, Math.max(1, Math.round(Number(capacity)) || 56)), route, origin, destination, scheduledAt,
      state: 'BOOKED', stateMins: null, stateAt: new Date().toISOString(), actualDepartAt: null,
      passengers: [], events: [], nudges: [],
    };
    this.data.trips[trip.id] = trip;
    this.save();
    return trip;
  }
  getTrip(id) { return this.data.trips[id] || null; }
  // Returns null when the bus is full (registration is the source of truth for seats).
  addPassenger(trip, { name, phone, hasLuggage }) {
    if (trip.passengers.length >= (trip.capacity || 56)) return null;
    let code;
    do { code = String(Math.floor(1000 + Math.random() * 9000)); } while (trip.passengers.some((x) => x.code === code));
    const p = { id: this.token(), token: this.token(), name, phone, hasLuggage: !!hasLuggage, aboard: false, aboardBy: null, push: [],
      code, boarded: false, boardedAt: null };
    trip.passengers.push(p);
    this.save();
    return p;
  }
  findPassenger(token) {
    for (const trip of Object.values(this.data.trips)) {
      const p = trip.passengers.find((x) => x.token === token);
      if (p) return { trip, passenger: p };
    }
    return null;
  }
}
