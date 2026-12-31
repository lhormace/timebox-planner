import { isNonWorkingDay } from "@/lib/calendar";
import { toIsoDate } from "@/lib/dates";
import { PlannerSettings, Task } from "@/types";

export type ReminderKind = "due_soon" | "overdue" | "unrecorded";
export type Reminder = { taskId: string; kind: ReminderKind; daysLeft?: number };

export const DEFAULT_REMINDER_DAYS = [3, 0];
export const READ_KEY = "timebox-planner-reminders-read";
const KEEP_DAYS = 30;

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const plusDays = (iso: string, days: number) => {
  const date = parse(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
};
const daysBetween = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);

// The last working day before `today`; a week back at most.
function previousWorkingDay(today: string, settings: PlannerSettings): string {
  for (let i = 1; i <= 14; i++) {
    const day = plusDays(today, -i);
    if (!isNonWorkingDay(parse(day), settings)) return day;
  }
  return plusDays(today, -1);
}

// Also meant to run on the server later, so no browser features here.
export function getDueReminders(tasks: Task[], settings: PlannerSettings, today: string): Reminder[] {
  const previous = previousWorkingDay(today, settings);
  return tasks.flatMap((task): Reminder[] => {
    if (task.kind === "partner" || task.workStatus === "done" || task.workStatus === "on_hold") {
      return [];
    }
    const out: Reminder[] = [];
    const before = task.reminderDaysBefore ?? settings.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS;
    // An empty list turns the deadline reminders off.
    if (before.length > 0) {
      if (task.deadline < today) {
        out.push({ taskId: task.id, kind: "overdue", daysLeft: daysBetween(today, task.deadline) });
      } else if (
        // A notice that fell on a day off comes on the next working day.
        before.some((n) => {
          const notice = plusDays(task.deadline, -n);
          return notice > previous && notice <= today;
        })
      ) {
        out.push({ taskId: task.id, kind: "due_soon", daysLeft: daysBetween(today, task.deadline) });
      }
    }
    if (task.placements.some((p) => p.hours > 0 && p.date < today && p.actualHours === undefined)) {
      out.push({ taskId: task.id, kind: "unrecorded" });
    }
    return out;
  });
}

// "7、1" → [7, 1]; nothing usable means "use the default".
export function parseDays(text: string): number[] | undefined {
  const days = text
    .normalize("NFKC")
    .split(/[,、\s]+/)
    .filter((t) => t !== "")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 365);
  return days.length > 0 ? [...new Set(days)] : undefined;
}

export type ReadMark = { date: string; taskId: string; kind: ReminderKind };

// A reminder read today is quiet until tomorrow.
export const isRead = (marks: ReadMark[], r: Reminder, today: string) =>
  marks.some((m) => m.date === today && m.taskId === r.taskId && m.kind === r.kind);

export function addMarks(marks: ReadMark[], reminders: Reminder[], today: string): ReadMark[] {
  const oldest = plusDays(today, -KEEP_DAYS);
  const kept = marks.filter((m) => m.date >= oldest);
  const added = reminders
    .filter((r) => !isRead(kept, r, today))
    .map(({ taskId, kind }) => ({ date: today, taskId, kind }));
  return [...kept, ...added];
}

export function parseMarks(json: string | null): ReadMark[] {
  try {
    const list: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(list)
      ? list.filter((m): m is ReadMark => !!m && typeof m.date === "string" && typeof m.taskId === "string")
      : [];
  } catch {
    return [];
  }
}
