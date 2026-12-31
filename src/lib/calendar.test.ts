import { describe, expect, it } from "vitest";
import { getDayColor, isNonWorkingDay } from "@/lib/calendar";
import { getJapanHolidays, getJapanHolidaysForYears } from "@/lib/japanHolidays";
import { countWorkingDays } from "@/lib/workingDays";
import { businessDayTarget } from "@/lib/viewRange";

const settings = { weekendDays: [0, 6], holidays: ["2026-03-04"], fiscalYearStartMonth: 4 };
const day = (d: number) => new Date(2026, 2, d); // 2026-03-02 is a Monday.

describe("calendar", () => {
  it("CAL-02 treats weekends and listed holidays as days off", () => {
    expect([2, 4, 7, 8].map((d) => isNonWorkingDay(day(d), settings))).toEqual([
      false, true, true, true,
    ]);
  });
  it("CAL-03 colours Saturdays, Sundays and holidays", () => {
    expect([2, 4, 7, 8].map((d) => getDayColor(day(d), settings))).toEqual([
      "normal", "sunday-or-holiday", "saturday", "sunday-or-holiday",
    ]);
  });
  it("CAL-04 skips holidays when counting working days", () => {
    expect(countWorkingDays("2026-03-02", "2026-03-06", settings)).toBe(3);
    expect(countWorkingDays("2026-03-02", "2026-03-02", settings)).toBe(0);
  });
  it("CAL-05 counts every day when the whole week is off", () => {
    const allOff = { ...settings, weekendDays: [0, 1, 2, 3, 4, 5, 6] };
    expect(countWorkingDays("2026-03-02", "2026-03-06", allOff)).toBe(4);
  });
  it("CAL-06 lists the Japanese holidays of 2026", () => {
    expect(getJapanHolidays(2026).map((d) => d.slice(5))).toEqual([
      "01-01", "01-12", "02-11", "02-23", "03-20", "04-29", "05-03", "05-04", "05-05",
      "05-06", "07-20", "08-11", "09-21", "09-22", "09-23", "10-12", "11-03", "11-23",
    ]);
  });
  it("CAL-07 joins several years without duplicates", () => {
    const both = getJapanHolidaysForYears([2026, 2027, 2026]);
    expect(both).toEqual([...getJapanHolidays(2026), ...getJapanHolidays(2027)]);
  });
  it("CAL-08 converts a calendar span to business days", () => {
    expect([1, 7, 30].map(businessDayTarget)).toEqual([1, 5, 21]);
  });
});
