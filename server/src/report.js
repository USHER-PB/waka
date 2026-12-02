// Pilot report: turns the immutable event log into the numbers that prove (or kill) the idea.
const t = (iso) => new Date(iso).getTime();
const mins = (a, b) => Math.round(((t(b) - t(a)) / 60000) * 10) / 10;

// Cameroon is UTC+1 all year (no DST). Override with tzOffsetMin if needed.
function ticketTimeMs(scheduledAt, refIso, tzOffsetMin) {
  const m = /^(\d{1,2})[:hH](\d{2})$/.exec(String(scheduledAt || '').trim());
  if (!m) return null;
  const local = new Date(t(refIso) + tzOffsetMin * 60000);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), +m[1], +m[2]) - tzOffsetMin * 60000;
}

export function buildReport(trip, { tzOffsetMin = 60 } = {}) {
  const ev = trip.events;
  if (!ev.length) return { empty: true, route: trip.route, passengers: trip.passengers.length };
  const first = ev[0];
  const find = (type) => ev.find((e) => e.type === type);
  const loading = find('LOADING_BAGS'), boarding = find('BOARDING'), departed = find('DEPARTED');

  const out = {
    route: trip.route, scheduledAt: trip.scheduledAt, state: trip.state,
    timeline: ev.map((e) => ({ type: e.type, at: e.at, minutesIn: mins(first.at, e.at), announcedMins: e.mins, source: e.source, notified: e.notified ?? null, headcount: e.headcount || null })),
    conductor: {
      buttonPresses: ev.filter((e) => e.source === 'conductor').length,
      skippedSteps: [loading ? null : 'LOADING_BAGS'].filter(Boolean),
    },
  };

  // The headline number: how long people really waited versus the ticket and versus what we announced.
  out.departure = {};
  if (departed) {
    const ticket = ticketTimeMs(trip.scheduledAt, departed.at, tzOffsetMin);
    if (ticket != null) out.departure.minutesAfterTicketTime = Math.round((t(departed.at) - ticket) / 60000);
    if (boarding) {
      out.departure.boardingToDepartedMins = mins(boarding.at, departed.at);
      out.departure.announcedBoardingMins = boarding.mins;
      if (boarding.mins != null) out.departure.announcementErrorMins = Math.round(out.departure.boardingToDepartedMins - boarding.mins);
    }
    if (loading && boarding) out.departure.bagsLoadingMins = mins(loading.at, boarding.at);
  }

  // One entry per break: how long it really was, and who was missing when the bus rolled.
  out.breaks = [];
  ev.forEach((e, i) => {
    if (e.type !== 'ON_BREAK') return;
    const roll = ev.slice(i + 1).find((x) => x.type === 'ROLLING');
    const left = roll ? ev[ev.indexOf(roll) + 1] : null;
    const end = left ? left.at : null;
    const nudges = (trip.nudges || []).filter((n) => t(n.at) >= t(e.at) && (!end || t(n.at) <= t(end)));
    out.breaks.push({
      startedAt: e.at, announcedBreakMins: e.mins,
      actualBreakMins: end ? mins(e.at, end) : null,
      rollingAnnouncedMins: roll ? roll.mins : null,
      rollingActualMins: roll && end ? mins(roll.at, end) : null,
      backWhenLeaving: left?.headcount ? { back: left.headcount.back, total: left.headcount.total } : null,
      leftBehind: left?.headcount ? left.headcount.total - left.headcount.back : null,
      hurryUpsSent: nudges.length,
      ongoing: !left,
    });
  });

  out.seats = { capacity: trip.capacity || null, registered: trip.passengers.length, boardedAtDoor: trip.passengers.filter((p) => p.boarded).length };
  const alertsOn = trip.passengers.filter((p) => p.push?.length).length;
  out.alerts = {
    passengers: trip.passengers.length, passengersWithAlertsOn: alertsOn,
    messagesQueued: ev.reduce((n, e) => n + (e.notified || 0), 0) + (trip.nudges || []).reduce((n, x) => n + x.count, 0),
    hurryUps: (trip.nudges || []).length,
  };
  return out;
}
