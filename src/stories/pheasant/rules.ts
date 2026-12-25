/** Who polices the island. France: 1 August to 31 January. Spain: 1 February to 31 July. */
export type Side = 'France' | 'Spain';

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const YEAR = 365;

/** The first day of a month, counted from 0 on 1 January. Months count from 0 too. */
export const firstOf = (month: number) => DAYS.slice(0, month).reduce((a, b) => a + b, 0);

/** Where a real date sits in an ordinary year. 29 February shares a place with the 28th. */
export const dayOf = (date: Date) => firstOf(date.getMonth()) + Math.min(date.getDate(), DAYS[date.getMonth()]) - 1;

export function dateOf(day: number): string {
  let month = 0;
  while (month < 11 && day >= firstOf(month + 1)) month++;
  return `${day - firstOf(month) + 1} ${MONTHS[month]}`;
}

export const inCharge = (day: number): Side => (day >= firstOf(1) && day < firstOf(7) ? 'Spain' : 'France');
