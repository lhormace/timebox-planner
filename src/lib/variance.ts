import { roundHours } from "@/lib/dates";
import { Placement, Task } from "@/types";

// Planned vs. actual figures of a task or of a group of tasks. `today` is
// always passed in, so results don't depend on when the code runs.
export type Variance = {
  estimated: number; // E
  planned: number; // P
  actual: number; // A: hours worked so far
  plannedRecorded: number; // Pr: planned hours of placements that have actuals
  consumedPct?: number; // A / E
  consumedDiff?: number; // A - Pr
  progressPct?: number; // G
  progressMissing: number; // number of tasks without a progress value
  gapPt?: number; // consumedPct - progressPct
  forecast: number; // C: hours expected at completion
  forecastDiff: number; // C - E
  remaining: number; // R = C - A
  unrecordedCount: number; // past planned days without an actual
};

export type ForecastDate =
  | { kind: "done"; date?: string }
  | { kind: "date"; date: string }
  | { kind: "short"; hours: number };

// Below this progress, dividing by it swings the forecast too much.
const MIN_PROGRESS_FOR_FORECAST = 10;

const sum = (values: number[]) => roundHours(values.reduce((a, b) => a + b, 0));
const actualOf = (task: Task) => sum(task.placements.map((p) => p.actualHours ?? 0));

export function getProgressPct(task: Task): number | undefined {
  return task.workStatus === "done" ? 100 : task.progressPct;
}

export function getForecastHours(task: Task): number {
  const actual = actualOf(task);
  if (task.workStatus === "done") return actual;
  const progress = task.progressPct;
  if (progress !== undefined && progress >= MIN_PROGRESS_FOR_FORECAST && actual > 0) {
    return roundHours((actual * 100) / progress);
  }
  return Math.max(task.estimatedHours, actual);
}

export function getRemainingHours(task: Task): number {
  return roundHours(getForecastHours(task) - actualOf(task));
}

// Scheduled work from today on that hasn't been recorded yet, in date order.
export function getFuturePlacements(task: Task, today: string): Placement[] {
  return task.placements
    .filter((p) => p.date >= today && p.hours > 0 && p.actualHours === undefined)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function getTaskVariance(task: Task, today: string): Variance {
  const recorded = task.placements.filter((p) => p.actualHours !== undefined);
  const estimated = task.estimatedHours;
  const actual = actualOf(task);
  const plannedRecorded = sum(recorded.map((p) => p.hours));
  const consumedPct = estimated > 0 ? (actual / estimated) * 100 : undefined;
  const progressPct = getProgressPct(task);
  const forecast = getForecastHours(task);
  return {
    estimated,
    planned: sum(task.placements.map((p) => p.hours)),
    actual,
    plannedRecorded,
    consumedPct,
    consumedDiff: recorded.length > 0 ? roundHours(actual - plannedRecorded) : undefined,
    progressPct,
    progressMissing: progressPct === undefined ? 1 : 0,
    gapPt:
      consumedPct !== undefined && progressPct !== undefined
        ? consumedPct - progressPct
        : undefined,
    forecast,
    forecastDiff: roundHours(forecast - estimated),
    remaining: roundHours(forecast - actual),
    unrecordedCount: task.placements.filter(
      (p) => p.date < today && p.hours > 0 && p.actualHours === undefined
    ).length,
  };
}

export function getForecastDate(task: Task, today: string): ForecastDate {
  if (task.workStatus === "done") return { kind: "done", date: task.completedOn };
  const remaining = getRemainingHours(task);
  if (remaining <= 0) return { kind: "date", date: today };
  let scheduled = 0;
  for (const p of getFuturePlacements(task, today)) {
    scheduled = roundHours(scheduled + p.hours);
    if (scheduled >= remaining) return { kind: "date", date: p.date };
  }
  return { kind: "short", hours: roundHours(remaining - scheduled) };
}

export function sumVariance(items: Variance[]): Variance {
  const total = (pick: (v: Variance) => number) => sum(items.map(pick));
  const estimated = total((v) => v.estimated);
  const actual = total((v) => v.actual);
  const plannedRecorded = total((v) => v.plannedRecorded);
  const consumedPct = estimated > 0 ? (actual / estimated) * 100 : undefined;
  // Weighted by estimate; tasks without a value count as 0%.
  const progressPct =
    estimated > 0 && items.some((v) => v.progressPct !== undefined)
      ? items.reduce((s, v) => s + v.estimated * (v.progressPct ?? 0), 0) / estimated
      : undefined;
  const forecast = total((v) => v.forecast);
  return {
    estimated,
    planned: total((v) => v.planned),
    actual,
    plannedRecorded,
    consumedPct,
    consumedDiff: items.some((v) => v.consumedDiff !== undefined)
      ? roundHours(actual - plannedRecorded)
      : undefined,
    progressPct,
    progressMissing: total((v) => v.progressMissing),
    gapPt:
      consumedPct !== undefined && progressPct !== undefined
        ? consumedPct - progressPct
        : undefined,
    forecast,
    forecastDiff: roundHours(forecast - estimated),
    remaining: total((v) => v.remaining),
    unrecordedCount: total((v) => v.unrecordedCount),
  };
}
