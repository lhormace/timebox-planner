// How each task is using its hours, compared with what the plan had used by today.
import { roundHours } from "@/lib/dates";
import { getTaskVariance } from "@/lib/variance";
import { Task } from "@/types";

// In the order they need attention.
export const CONSUMPTION_STATUSES = ["over", "unrecorded", "behind", "slow", "ok", "upcoming"] as const;
export type ConsumptionStatus = (typeof CONSUMPTION_STATUSES)[number];

export type Consumption = {
  task: Task;
  status: ConsumptionStatus;
  estimated: number;
  actual: number;
  plannedToDate: number; // planned hours up to and including today, and of days already recorded
  progressPct?: number;
  amount: number; // hours over or behind, or the number of unrecorded days
};

const LAG_HOURS = 1; // smaller gaps are rounding, not a delay
const PROGRESS_GAP_PT = 10;

export function getConsumption(task: Task, today: string): Consumption {
  const v = getTaskVariance(task, today);
  const plannedToDate = roundHours(
    task.placements
      .filter((p) => p.date <= today || p.actualHours !== undefined) // today counts in full
      .reduce((sum, p) => sum + p.hours, 0)
  );
  const over = roundHours(v.actual - v.estimated);
  const lag = roundHours(plannedToDate - v.actual);
  const [status, amount]: [ConsumptionStatus, number] =
    over > 0 ? ["over", over]
    : v.unrecordedCount > 0 ? ["unrecorded", v.unrecordedCount]
    : lag >= LAG_HOURS ? ["behind", lag]
    : v.actual > 0 && v.progressPct !== undefined && (v.consumedPct ?? 0) - v.progressPct > PROGRESS_GAP_PT ? ["slow", 0]
    : v.actual === 0 && plannedToDate === 0 ? ["upcoming", 0]
    : ["ok", 0];
  return { task, status, amount, estimated: v.estimated, actual: v.actual, plannedToDate, progressPct: v.progressPct };
}

// Tasks with scheduled or recorded time. A finished task stays only if it ran over.
export function listConsumption(tasks: Task[], today: string): Consumption[] {
  return tasks
    .filter((t) => t.kind !== "partner" && t.placements.length > 0)
    .map((t) => getConsumption(t, today))
    .filter((c) => c.task.workStatus !== "done" || c.status === "over")
    .sort(
      (a, b) =>
        CONSUMPTION_STATUSES.indexOf(a.status) - CONSUMPTION_STATUSES.indexOf(b.status) ||
        a.task.deadline.localeCompare(b.task.deadline)
    );
}
