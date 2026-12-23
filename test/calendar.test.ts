import { expect, it } from "vitest";
import { dayWindow, isWarStart, warDayNumber, warStart } from "../shared/war/calendar.js";

it("runs Tuesday to Sunday in UTC, with Monday for rewards", () => {
  expect(warStart(new Date("2026-12-23T15:00:00Z"))).toBe("2026-12-22");
  expect(warDayNumber(new Date("2026-12-23T15:00:00Z"))).toBe(2);
  expect(warDayNumber(new Date("2026-12-21T23:59:59Z"))).toBe(7);
  expect(warStart(new Date("2026-12-21T23:59:59Z"))).toBe("2026-12-15");
  expect(warDayNumber(new Date("2026-12-22T00:00:00Z"))).toBe(1);
  expect(warDayNumber(new Date("2026-12-27T12:00:00Z"))).toBe(6);
});
it("ends a day at the next 00:00 UTC", () => {
  expect(dayWindow("2026-12-22", 2).endsAt.toISOString()).toBe("2026-12-24T00:00:00.000Z");
});
it("only accepts Tuesdays as a war start", () => {
  expect(isWarStart("2026-12-22")).toBe(true);
  expect(isWarStart("2026-12-23")).toBe(false);
  expect(isWarStart("nope")).toBe(false);
});
