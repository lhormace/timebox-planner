import { isNonWorkingDay } from "@/lib/calendar";
import { toIsoDate } from "@/lib/dates";
import { getProgressPct, getTaskVariance, sumVariance } from "@/lib/variance";
import { PlannerSettings, Task, TaskHistory } from "@/types";

export function snapshot(task: Task, date: string): TaskHistory {
  const entry: TaskHistory = {
    taskId: task.id,
    date,
    estimatedHours: task.estimatedHours,
    deadline: task.deadline,
  };
  const progress = getProgressPct(task);
  if (progress !== undefined) entry.progressPct = progress;
  if (task.workStatus === "done") entry.done = true;
  return entry;
}

// Adds the task's values for today, replacing an earlier entry of the same
// day. Returns the same array when nothing that is tracked has changed.
export function recordHistory(
  history: TaskHistory[],
  before: Task | undefined,
  after: Task,
  today: string
): TaskHistory[] {
  if (
    before &&
    getProgressPct(before) === getProgressPct(after) &&
    before.estimatedHours === after.estimatedHours &&
    before.deadline === after.deadline &&
    (before.workStatus === "done") === (after.workStatus === "done")
  ) {
    return history;
  }
  return [
    ...history.filter((h) => !(h.taskId === after.id && h.date === today)),
    snapshot(after, today),
  ];
}

// The newest entry on or before the date.
export function historyAt(
  history: TaskHistory[],
  taskId: string,
  date: string
): TaskHistory | undefined {
  let found: TaskHistory | undefined;
  for (const h of history) {
    if (h.taskId === taskId && h.date <= date && (!found || h.date > found.date)) found = h;
  }
  return found;
}

export type TrendPoint = {
  date: string;
  consumedPct?: number;
  progressPct?: number;
  forecast: number;
};

const MAX_WEEKS = 104;

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// The last working day of the Monday-to-Sunday week.
function lastWorkingDay(monday: Date, settings: PlannerSettings): Date {
  for (let i = 6; i >= 0; i--) {
    const day = addDays(monday, i);
    if (!isNonWorkingDay(day, settings)) return day;
  }
  return addDays(monday, 6);
}

// One point per week, the current week as of today.
export function buildTrend(
  tasks: Task[],
  history: TaskHistory[],
  projectId: string,
  settings: PlannerSettings,
  today: string
): TrendPoint[] {
  const projectTasks = tasks.filter((t) => t.projectId === projectId);
  const ids = new Set(projectTasks.map((t) => t.id));
  const first = history
    .filter((h) => ids.has(h.taskId))
    .reduce((min, h) => (h.date < min ? h.date : min), "9999-12-31");
  if (first > today) return [];

  const [y, m, d] = today.split("-").map(Number);
  const now = new Date(y, m - 1, d);
  const thisMonday = addDays(now, -((now.getDay() + 6) % 7));
  const dates: string[] = [today];
  for (let week = 1; week < MAX_WEEKS; week++) {
    const date = toIsoDate(lastWorkingDay(addDays(thisMonday, -7 * week), settings));
    if (date < first) break;
    dates.unshift(date);
  }

  return dates.map((date) => {
    const items = projectTasks.flatMap((task) => {
      const entry = historyAt(history, task.id, date);
      if (!entry) return []; // not created yet
      const then: Task = {
        ...task,
        estimatedHours: entry.estimatedHours,
        deadline: entry.deadline,
        progressPct: entry.progressPct,
        workStatus: entry.done ? "done" : "doing",
        placements: task.placements.filter((p) => p.date <= date),
      };
      return [getTaskVariance(then, date)];
    });
    const sum = sumVariance(items);
    return {
      date,
      consumedPct: sum.consumedPct,
      progressPct: sum.progressPct,
      forecast: sum.forecast,
    };
  });
}
