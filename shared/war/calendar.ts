import type { WarDay } from "./data.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Wars start on Tuesday at 00:00 UTC. Returns that Tuesday as YYYY-MM-DD. */
export function warStart(now: Date): string {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const sinceTuesday = (now.getUTCDay() - 2 + 7) % 7;
  return new Date(midnight - sinceTuesday * DAY).toISOString().slice(0, 10);
}

/** 1 to 6 while the war runs, 7 on Monday when rewards are claimed. */
export function warDayNumber(now: Date): WarDay | 7 {
  return (((now.getUTCDay() - 2 + 7) % 7) + 1) as WarDay | 7;
}

export function dayWindow(start: string, day: WarDay): { startsAt: Date; endsAt: Date } {
  const startsAt = new Date(Date.parse(`${start}T00:00:00Z`) + (day - 1) * DAY);
  return { startsAt, endsAt: new Date(startsAt.getTime() + DAY) };
}

/**
 * The middle of a war day, for naming its weekday. In the US a war day starts
 * the evening before, so its start would give the wrong name.
 */
export const dayMiddle = (start: string, day: WarDay) => new Date(dayWindow(start, day).startsAt.getTime() + DAY / 2);

export const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR;

export function isWarStart(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date.getUTCDay() === 2;
}
