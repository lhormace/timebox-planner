import { isNonWorkingDay } from "@/lib/calendar";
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
