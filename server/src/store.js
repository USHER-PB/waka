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
  createTrip({ route, origin, destination, scheduledAt }) {
    const trip = {
      id: this.token(), conductorKey: this.token(), route, origin, destination, scheduledAt,
      state: 'BOOKED', stateMins: null, stateAt: new Date().toISOString(), actualDepartAt: null,
      passengers: [], events: [], nudges: [],
    };
    this.data.trips[trip.id] = trip;
    this.save();
    return trip;
  }
  getTrip(id) { return this.data.trips[id] || null; }
  addPassenger(trip, { name, phone, hasLuggage }) {
    const p = { id: this.token(), token: this.token(), name, phone, hasLuggage: !!hasLuggage, aboard: false, aboardBy: null, push: [] };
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
