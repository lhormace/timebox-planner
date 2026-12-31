import { roundHours, toIsoDate } from "@/lib/dates";
import { validateActual, validateProgress } from "@/lib/validation";
import { Task } from "@/types";

export type WeekCell = { date: string; planned: number; actual?: number; future: boolean };
export type WeekRow = { taskId: string; cells: WeekCell[] };
export type Week = { memberId: string; days: string[]; rows: WeekRow[] };

// hours: null clears the record.
export type ActualEdit = { taskId: string; date: string; hours: number | null };
export type ProgressEdit = { taskId: string; value: string };
export type WeekError = { taskId: string; date?: string; message: string };

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const plusDays = (iso: string, days: number) => {
  const date = parse(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
};
// Monday of the week the date is in.
export const weekStartOf = (date: string) => plusDays(date, -((parse(date).getDay() + 6) % 7));
export const shiftWeek = (weekStart: string, weeks: number) => plusDays(weekStart, 7 * weeks);

// Tasks the member has days on that week, open tasks of theirs, and any added by hand.
export function buildWeek(
  tasks: Task[],
  memberId: string,
  weekStart: string,
  today: string,
  extraTaskIds: string[] = []
): Week {
  const days = Array.from({ length: 7 }, (_, i) => plusDays(weekStart, i));
  const inWeek = new Set(days);
  const rows = tasks
    .filter(
      (t) =>
        t.kind !== "partner" &&
        (extraTaskIds.includes(t.id) ||
          t.placements.some((p) => p.memberId === memberId && inWeek.has(p.date)) ||
          (t.workStatus !== "done" && !!t.memberIds?.includes(memberId)))
    )
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title, "ja"))
    .map((t) => ({
      taskId: t.id,
      cells: days.map((date) => {
        const p = t.placements.find((x) => x.memberId === memberId && x.date === date);
        return {
          date,
          planned: p?.hours ?? 0,
          ...(p?.actualHours !== undefined && { actual: p.actualHours }),
          future: date > today,
        };
      }),
    }));
  return { memberId, days, rows };
}

// Blank days up to today, filled with the planned hours. Nothing is saved yet.
export function fillFromPlan(week: Week, typed: Record<string, string>): Record<string, string> {
  const out = { ...typed };
  for (const row of week.rows) {
    for (const cell of row.cells) {
      const key = cellKey(row.taskId, cell.date);
      const blank = key in out ? out[key].trim() === "" : cell.actual === undefined;
      if (!cell.future && cell.planned > 0 && blank) out[key] = String(cell.planned);
    }
  }
  return out;
}

export const cellKey = (taskId: string, date: string) => `${taskId}|${date}`;

// The tasks as they would be after the edits.
export function applyEdits(tasks: Task[], memberId: string, edits: ActualEdit[]): Task[] {
  return tasks.map((task) => {
    const own = edits.filter((e) => e.taskId === task.id);
    if (own.length === 0) return task;
    let placements = task.placements;
    let memberIds = task.memberIds ?? [];
    let recorded = false;
    for (const { date, hours } of own) {
      const same = (p: { memberId: string; date: string }) => p.memberId === memberId && p.date === date;
      if (hours === null) {
        // An unplanned day has nothing left once its actual is cleared.
        placements = placements.flatMap((p) => {
          if (!same(p)) return [p];
          return p.hours === 0 ? [] : [{ memberId, date, hours: p.hours }];
        });
        continue;
      }
      recorded = true;
      placements = placements.some(same)
        ? placements.map((p) => (same(p) ? { ...p, actualHours: roundHours(hours) } : p))
        : [...placements, { memberId, date, hours: 0, actualHours: roundHours(hours) }];
      if (!memberIds.includes(memberId)) memberIds = [...memberIds, memberId];
    }
    return {
      ...task,
      placements,
      memberIds,
      workStatus: recorded && task.workStatus === "todo" ? "doing" : task.workStatus,
    };
  });
}

// Checks the whole week and reports every mistake, so nothing is half saved.
export function validateWeek(
  tasks: Task[],
  memberId: string,
  edits: ActualEdit[],
  progress: ProgressEdit[],
  today: string
): WeekError[] {
  // Totals per day are judged on the week as it will be.
  const after = applyEdits(tasks, memberId, edits);
  const errors: WeekError[] = edits.flatMap(({ taskId, date, hours }) => {
    if (hours === null) return [];
    const result = validateActual(after, { taskId, memberId, date, hours }, today);
    return result.ok ? [] : [{ taskId, date, message: result.message }];
  });
  for (const { taskId, value } of progress) {
    const result = validateProgress(value);
    if (!result.ok) errors.push({ taskId, message: result.message });
  }
  return errors;
}
