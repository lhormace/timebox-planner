import { isAfter, parseISO } from "date-fns";
import { Task } from "@/types";

// The last placement date is when a task's work is actually scheduled to
// finish — the real-world signal this tool exists to surface, as opposed to
// the deadline (when it's due) or estimatedHours (how much work it is).
// Days with only unplanned work (hours 0) don't count as scheduled.
export function getCompletionDate(task: Task): string | undefined {
  return latestDate(task.placements.filter((p) => p.hours > 0).map((p) => p.date));
}

function latestDate(dates: string[]): string | undefined {
  return dates.length === 0 ? undefined : dates.reduce((latest, d) => (d > latest ? d : latest));
}

export function getPlacedHours(task: Task): number {
  return task.placements.reduce((sum, p) => sum + p.hours, 0);
}

// For progress purposes, a placement with a recorded actual counts as its
// actual hours; one without is assumed on-plan and counts as its scheduled
// hours. This lets recorded actuals (over- or under-run) move progress
// beyond what pure scheduling would show.
export function getEffectiveHours(task: Task): number {
  return task.placements.reduce((sum, p) => sum + (p.actualHours ?? p.hours), 0);
}

export function isFullyPlaced(task: Task): boolean {
  return getPlacedHours(task) >= task.estimatedHours;
}

// A task is "at risk" if it's not fully scheduled yet, or if the work that
// is scheduled finishes after the deadline.
export function isAtRisk(task: Task): boolean {
  if (task.workStatus === "done") return false;
  if (!isFullyPlaced(task)) return true;
  const completion = getCompletionDate(task);
  return !!completion && isAfter(parseISO(completion), parseISO(task.deadline));
}

// Last scheduled day across every task assigned to a member — the date by
// which that member's current workload is actually done.
export function getMemberFinishDate(tasks: Task[], memberId: string): string | undefined {
  const dates = tasks
    .filter((t) => t.memberIds?.includes(memberId))
    .flatMap((t) =>
      t.placements.filter((p) => p.memberId === memberId && p.hours > 0).map((p) => p.date)
    );
  return latestDate(dates);
}

export type TaskStatus = "not_started" | "in_progress" | "on_track" | "overdue";

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  not_started: "未着手",
  in_progress: "配置中",
  on_track: "予定通り",
  overdue: "遅延",
};

export function getTaskStatus(task: Task): TaskStatus {
  const placed = getPlacedHours(task);
  if (placed === 0) return "not_started";
  const completion = getCompletionDate(task);
  const overdue = !!completion && isAfter(parseISO(completion), parseISO(task.deadline));
  if (overdue) return "overdue";
  return placed < task.estimatedHours ? "in_progress" : "on_track";
}
