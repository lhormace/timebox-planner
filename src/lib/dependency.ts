import { Result } from "@/lib/result";
import { addWorkingDays } from "@/lib/workingDays";
import { Dependency, PlannerSettings, Task } from "@/types";

export const MIN_LAG = -1;
export const MAX_LAG = 365;

export const isValidLag = (lag: number) => Number.isInteger(lag) && lag >= MIN_LAG && lag <= MAX_LAG;

export const getPredecessors = (deps: Dependency[], taskId: string) =>
  deps.filter((d) => d.successorId === taskId);
export const getSuccessors = (deps: Dependency[], taskId: string) =>
  deps.filter((d) => d.predecessorId === taskId);

function neighbours(deps: Dependency[], from: "predecessorId" | "successorId") {
  const to = from === "predecessorId" ? "successorId" : "predecessorId";
  const map = new Map<string, string[]>();
  for (const d of deps) {
    const list = map.get(d[from]);
    if (list) list.push(d[to]);
    else map.set(d[from], [d[to]]);
  }
  return map;
}

// Every task that has to finish before one of the given tasks, at any depth.
// Written as a loop so a long chain can't overflow the stack.
export function collectAncestors(deps: Dependency[], taskIds: Iterable<string>): Set<string> {
  const previous = neighbours(deps, "successorId");
  const found = new Set<string>();
  const queue = [...taskIds];
  for (let i = 0; i < queue.length; i++) {
    for (const id of previous.get(queue[i]) ?? []) {
      if (found.has(id)) continue;
      found.add(id);
      queue.push(id);
    }
  }
  return found;
}

// The shortest chain of successors from one task to another.
function findPath(deps: Dependency[], from: string, to: string): string[] | undefined {
  const next = neighbours(deps, "predecessorId");
  const cameFrom = new Map<string, string>([[from, from]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    if (queue[i] === to) {
      const path = [to];
      while (path[0] !== from) path.unshift(cameFrom.get(path[0])!);
      return path;
    }
    for (const id of next.get(queue[i]) ?? []) {
      if (cameFrom.has(id)) continue;
      cameFrom.set(id, queue[i]);
      queue.push(id);
    }
  }
}

export function canAddDependency(
  deps: Dependency[],
  tasks: Task[],
  predecessorId: string,
  successorId: string
): Result<void> {
  const fail = (message: string) => ({ ok: false as const, message });
  const title = (id: string) => tasks.find((t) => t.id === id)?.title;
  if (!title(predecessorId) || !title(successorId)) return fail("タスクを選んでください");
  if (predecessorId === successorId) return fail("同じタスクどうしは設定できません");
  if (deps.some((d) => d.predecessorId === predecessorId && d.successorId === successorId)) {
    return fail("すでに設定されています");
  }
  const path = findPath(deps, successorId, predecessorId);
  if (path) {
    const names = [...path, successorId].map((id) => title(id) ?? "不明").join(" → ");
    return fail(`循環するため設定できません（${names}）`);
  }
  return { ok: true, value: undefined };
}

const plannedDates = (task: Task) =>
  task.placements.filter((p) => p.hours > 0).map((p) => p.date).sort();

// The day a task's work ends: for a finished task, the last day worked.
export function getEndDate(task: Task): string | undefined {
  if (task.workStatus !== "done") return plannedDates(task).at(-1);
  const worked = task.placements
    .filter((p) => p.actualHours !== undefined)
    .map((p) => p.date)
    .sort();
  return worked.at(-1) ?? task.completedOn;
}

export type Violation = { predecessorId: string; successorId: string; earliest: string };

// Successors placed before their predecessor has ended. Nothing is moved.
export function findViolations(
  tasks: Task[],
  deps: Dependency[],
  settings: PlannerSettings
): Violation[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return deps.flatMap(({ predecessorId, successorId, lagDays }) => {
    const predecessor = byId.get(predecessorId);
    const successor = byId.get(successorId);
    if (!predecessor || !successor || successor.workStatus === "done") return [];
    const end = getEndDate(predecessor);
    const start = plannedDates(successor)[0];
    if (!end || !start) return [];
    const earliest = addWorkingDays(end, lagDays + 1, settings);
    return start < earliest ? [{ predecessorId, successorId, earliest }] : [];
  });
}

export type ProjectLink = { fromProjectId: string; toProjectId: string; count: number };

// Links that cross projects, counted per pair and direction.
export function groupByProject(tasks: Task[], deps: Dependency[]): ProjectLink[] {
  const projectOf = new Map(tasks.map((t) => [t.id, t.projectId]));
  const links = new Map<string, ProjectLink>();
  for (const d of deps) {
    const fromProjectId = projectOf.get(d.predecessorId);
    const toProjectId = projectOf.get(d.successorId);
    if (!fromProjectId || !toProjectId || fromProjectId === toProjectId) continue;
    const key = JSON.stringify([fromProjectId, toProjectId]);
    const link = links.get(key) ?? { fromProjectId, toProjectId, count: 0 };
    links.set(key, { ...link, count: link.count + 1 });
  }
  return [...links.values()];
}
