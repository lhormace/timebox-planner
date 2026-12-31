import { getMemberFullName } from "@/lib/member";
import { getTaskVariance } from "@/lib/variance";
import { toIsoDate } from "@/lib/dates";
import { Member, Priority, Project, Task, WorkStatus } from "@/types";

export type TaskFilter = {
  text: string;
  projectIds: string[];
  memberIds: string[];
  includeUnassigned: boolean;
  workStatuses: WorkStatus[];
  priorities: Priority[];
  due?: "overdue" | "today" | "week" | { from?: string; to?: string };
  showDone: boolean;
};

export const emptyFilter = (): TaskFilter => ({
  text: "",
  projectIds: [],
  memberIds: [],
  includeUnassigned: false,
  workStatuses: [],
  priorities: [],
  showDone: false,
});

export type SortKey =
  | "title" | "project" | "status" | "priority" | "deadline"
  | "estimated" | "actual" | "consumed" | "progress" | "diff";

export const PRIORITY_LABEL: Record<Priority, string> = { high: "高", medium: "中", low: "低" };
const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const STATUS_RANK: Record<WorkStatus, number> = { todo: 0, doing: 1, review: 1, on_hold: 1, done: 2 };

// The screens offer three statuses; the others count as in progress.
export const shownStatus = (status: WorkStatus): WorkStatus =>
  status === "todo" || status === "done" ? status : "doing";

// Width and case don't matter.
export const normalizeText = (s: string) => s.normalize("NFKC").toLowerCase();

const plusDays = (iso: string, days: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return toIsoDate(new Date(y, m - 1, d + days));
};

function matchesDue(task: Task, due: NonNullable<TaskFilter["due"]>, today: string): boolean {
  if (due === "overdue") return task.workStatus !== "done" && task.deadline < today;
  if (due === "today") return task.deadline === today;
  if (due === "week") return task.deadline >= today && task.deadline <= plusDays(today, 7);
  return (!due.from || task.deadline >= due.from) && (!due.to || task.deadline <= due.to);
}

// Empty lists don't narrow. Every word of the text must appear somewhere.
export function searchTasks(
  data: { tasks: Task[]; projects: Project[]; members: Member[] },
  filter: TaskFilter,
  today: string
): Task[] {
  const words = normalizeText(filter.text).split(/\s+/).filter(Boolean);
  const projectName = new Map(data.projects.map((p) => [p.id, p.name]));
  const memberName = new Map(data.members.map((m) => [m.id, getMemberFullName(m)]));

  return data.tasks.filter((task) => {
    const status = shownStatus(task.workStatus);
    const assignees = task.memberIds ?? [];
    if (status === "done" && !filter.showDone && !filter.workStatuses.includes("done")) return false;
    if (filter.projectIds.length > 0 && !filter.projectIds.includes(task.projectId)) return false;
    if (filter.memberIds.length > 0 || filter.includeUnassigned) {
      const hit =
        assignees.some((id) => filter.memberIds.includes(id)) ||
        (filter.includeUnassigned && assignees.length === 0);
      if (!hit) return false;
    }
    if (filter.workStatuses.length > 0 && !filter.workStatuses.includes(status)) return false;
    if (filter.priorities.length > 0 && !filter.priorities.includes(task.priority)) return false;
    if (filter.due && !matchesDue(task, filter.due, today)) return false;
    if (words.length === 0) return true;
    const haystack = normalizeText(
      [
        task.title,
        task.description ?? "",
        ...task.tags,
        projectName.get(task.projectId) ?? "",
        ...assignees.map((id) => memberName.get(id) ?? ""),
      ].join("\n")
    );
    return words.every((w) => haystack.includes(w));
  });
}

// Ties fall back to deadline and name, so the order doesn't change on redraw.
export function sortTasks(
  tasks: Task[],
  key: SortKey,
  direction: "asc" | "desc",
  projects: Project[] = [],
  today: string = toIsoDate(new Date())
): Task[] {
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const value = (t: Task): string | number => {
    switch (key) {
      case "title": return t.title;
      case "project": return projectName.get(t.projectId) ?? "";
      case "status": return STATUS_RANK[t.workStatus];
      case "priority": return PRIORITY_RANK[t.priority];
      case "deadline": return t.deadline;
      case "estimated": return t.estimatedHours;
      case "actual": return getTaskVariance(t, today).actual;
      case "consumed": return getTaskVariance(t, today).consumedPct ?? -1;
      case "progress": return getTaskVariance(t, today).progressPct ?? -1;
      case "diff": return getTaskVariance(t, today).forecastDiff;
    }
  };
  const compare = (a: string | number, b: string | number) =>
    typeof a === "number" ? a - (b as number) : a.localeCompare(b as string, "ja");
  const sign = direction === "asc" ? 1 : -1;
  return [...tasks].sort(
    (a, b) =>
      sign * compare(value(a), value(b)) ||
      a.deadline.localeCompare(b.deadline) ||
      a.title.localeCompare(b.title, "ja")
  );
}
