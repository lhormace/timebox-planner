import { isNonWorkingDay } from "@/lib/calendar";
import { roundHours } from "@/lib/dates";
import { Member, PlannerSettings } from "@/types";

export const DEFAULT_DAILY_HOURS = 8;
export const DEFAULT_ALLOCATION_PCT = 100;

const share = (member: Member, hours: number) =>
  roundHours((hours * (member.allocationPct ?? DEFAULT_ALLOCATION_PCT)) / 100);

// Hours of a usual working day, not counting time off.
export function getNominalCapacity(member: Member): number {
  return share(member, member.dailyHours ?? DEFAULT_DAILY_HOURS);
}

export function getTimeOff(member: Member, date: string): number {
  return member.timeOff?.find((t) => t.date === date)?.hours ?? 0;
}

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function getCapacity(member: Member, date: string, settings: PlannerSettings): number {
  if (isNonWorkingDay(parse(date), settings)) return 0;
  const hours = (member.dailyHours ?? DEFAULT_DAILY_HOURS) - getTimeOff(member, date);
  return share(member, Math.max(0, hours));
}

// Work on a day off isn't flagged.
export function isOverCapacity(
  member: Member,
  date: string,
  hours: number,
  settings: PlannerSettings
): boolean {
  if (isNonWorkingDay(parse(date), settings)) return false;
  return roundHours(hours) > getCapacity(member, date, settings);
}
