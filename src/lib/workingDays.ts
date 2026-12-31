import { isNonWorkingDay } from "@/lib/calendar";
import { toIsoDate } from "@/lib/dates";
import { PlannerSettings } from "@/types";

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// Working days after `from` up to and including `to`; negative if `to` is
// earlier. With no working weekday at all, every day counts.
export function countWorkingDays(from: string, to: string, settings: PlannerSettings): number {
  if (from > to) return -countWorkingDays(to, from, settings);
  const allOff = new Set(settings.weekendDays).size >= 7;
  const end = parse(to);
  const day = parse(from);
  let count = 0;
  while (day < end) {
    day.setDate(day.getDate() + 1);
    if (allOff || !isNonWorkingDay(day, settings)) count++;
  }
  return count;
}

export type DayAxis = {
  length: number;
  indexOf(date: string): number; // from 1; a date not on the axis gets the next one's
  dateAt(index: number): string;
};

const format = (d: Date) => toIsoDate(d);

// The next day that is a working day, `steps` times.
export function addWorkingDays(from: string, steps: number, settings: PlannerSettings): string {
  const allOff = new Set(settings.weekendDays).size >= 7;
  const day = parse(from);
  for (let left = steps; left > 0; ) {
    day.setDate(day.getDate() + 1);
    if (allOff || !isNonWorkingDay(day, settings)) left--;
  }
  return format(day);
}

// Working days, plus days off that already have work on them, numbered from 1.
// Reaches at least `minLength` days beyond the last of `extraDates`.
export function buildDayAxis(
  from: string,
  minLength: number,
  settings: PlannerSettings,
  extraDates: string[]
): DayAxis {
  const allOff = new Set(settings.weekendDays).size >= 7;
  const extra = new Set(extraDates);
  const start = extraDates.reduce((min, d) => (d < min ? d : min), from);
  const end = extraDates.reduce((max, d) => (d > max ? d : max), from);
  const dates: string[] = [];
  const day = parse(start);
  let beyond = 0;
  while (beyond < Math.max(1, minLength)) {
    const iso = format(day);
    if (allOff || extra.has(iso) || !isNonWorkingDay(day, settings)) {
      dates.push(iso);
      if (iso >= end) beyond++;
    }
    day.setDate(day.getDate() + 1);
  }
  return {
    length: dates.length,
    indexOf(date) {
      let low = 0;
      let high = dates.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (dates[mid] < date) low = mid + 1;
        else high = mid;
      }
      return low + 1;
    },
    dateAt: (index) => dates[Math.min(Math.max(index, 1), dates.length) - 1],
  };
}
