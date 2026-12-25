/** Clocks on both sides of the line, always worked out from the time zones. */
export const LITTLE = 'America/Nome';
export const BIG = 'Asia/Anadyr';

export type Clock = { weekday: string; day: number; time: string; /** Whole days since 1970 on the local calendar. */ date: number };

const readers = new Map<string, Intl.DateTimeFormat>();
function partsOf(zone: string, now: number) {
  if (!readers.has(zone)) {
    const options = { timeZone: zone, hourCycle: 'h23', weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' } as const;
    readers.set(zone, new Intl.DateTimeFormat('en-GB', options));
  }
  return Object.fromEntries(readers.get(zone)!.formatToParts(now).map((p) => [p.type, p.value]));
}

/** What the clock and the calendar on the wall say, counted in minutes as if they were in UTC. */
function wallMinutes(zone: string, now: number) {
  const p = partsOf(zone, now);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 60_000;
}

export function clockIn(zone: string, now: number): Clock {
  const p = partsOf(zone, now);
  return { weekday: p.weekday, day: +p.day, time: `${p.hour}:${p.minute}`, date: Math.floor(wallMinutes(zone, now) / 1440) };
}

/** How far the clocks on Big Diomede are ahead of those on Little Diomede: 21 hours, or 20 in the American summer. */
export const hoursAhead = (now: number) => (wallMinutes(BIG, now) - wallMinutes(LITTLE, now)) / 60;

/** What to say when someone steps over the line. For a few hours after midnight in Alaska, both sides share a date. */
export function stepOver(now: number, toBig: boolean): string {
  const hours = hoursAhead(now);
  const sameDay = clockIn(BIG, now).date === clockIn(LITTLE, now).date;
  if (toBig) return sameDay ? `It's nearly tomorrow here. You've jumped ahead ${hours} hours.` : `It's tomorrow here. You've jumped ahead ${hours} hours.`;
  return sameDay ? `Back ${hours} hours, to the small hours of the morning.` : 'Back to yesterday.';
}
