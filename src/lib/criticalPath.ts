import { getNominalCapacity, DEFAULT_DAILY_HOURS } from "@/lib/capacity";
import { collectAncestors, getEndDate } from "@/lib/dependency";
import { Result } from "@/lib/result";
import { getFuturePlacements, getRemainingHours } from "@/lib/variance";
import { buildDayAxis, DayAxis } from "@/lib/workingDays";
import { Dependency, Member, PlannerSettings, Task } from "@/types";

export type ScheduledTask = {
  taskId: string;
  es: number; // earliest start and finish, latest start and finish
  ef: number;
  ls: number;
  lf: number;
  float: number; // days it can slip without moving the finish
  critical: boolean;
  external: boolean; // a predecessor outside the chosen project
};

export type CriticalPathResult = {
  tasks: ScheduledTask[]; // in dependency order
  axis: DayAxis;
  finishDate?: string;
  // Finished tasks with the days they took. Drawn, but not part of the path.
  finished: { taskId: string; es: number; ef: number }[];
};

const plannedDates = (task: Task) =>
  task.placements.filter((p) => p.hours > 0).map((p) => p.date).sort();

// The days worked; the planned days when nothing was recorded.
function finishedPeriod(task: Task): { start: string; end: string } | undefined {
  const worked = task.placements.filter((p) => (p.actualHours ?? 0) > 0).map((p) => p.date).sort();
  const days = worked.length > 0 ? worked : plannedDates(task);
  const end = getEndDate(task) ?? days.at(-1);
  if (!end) return undefined;
  return { start: days[0] && days[0] < end ? days[0] : end, end };
}

export function calculateCriticalPath(input: {
  tasks: Task[];
  members?: Member[];
  dependencies: Dependency[];
  settings: PlannerSettings;
  projectId?: string;
  today: string;
}): Result<CriticalPathResult> {
  const { tasks, members = [], dependencies, settings, projectId, today } = input;
  const own = new Set(
    tasks.filter((t) => !projectId || t.projectId === projectId).map((t) => t.id)
  );
  const scope = new Set([...own, ...collectAncestors(dependencies, own)]);
  const targets = tasks.filter((t) => scope.has(t.id));
  const open = targets.filter((t) => t.workStatus !== "done");
  const openIds = new Set(open.map((t) => t.id));
  const byId = new Map(targets.map((t) => [t.id, t]));
  const links = dependencies.filter(
    (d) => openIds.has(d.successorId) && byId.has(d.predecessorId)
  );

  // Hours a day the assignees can put in together.
  const capacityOf = (task: Task) => {
    const total = (task.memberIds ?? []).reduce((sum, id) => {
      const member = members.find((m) => m.id === id);
      return sum + (member ? getNominalCapacity(member) : 0);
    }, 0);
    return total > 0 ? total : DEFAULT_DAILY_HOURS;
  };
  // Days of work that have no date yet.
  const unplacedDays = (task: Task) => {
    const scheduled = getFuturePlacements(task, today).reduce((s, p) => s + p.hours, 0);
    return Math.ceil(Math.max(0, getRemainingHours(task) - scheduled) / capacityOf(task));
  };

  const periods = targets.flatMap((t) => {
    const period = t.workStatus === "done" ? finishedPeriod(t) : undefined;
    return period ? [{ taskId: t.id, ...period }] : [];
  });
  const dates = [
    ...targets.flatMap(plannedDates),
    ...periods.flatMap((p) => [p.start, p.end]),
  ];
  const slack =
    open.reduce((s, t) => s + Math.max(1, unplacedDays(t)), 0) +
    links.reduce((s, d) => s + Math.max(0, d.lagDays) + 1, 0) +
    1;
  const axis = buildDayAxis(today, slack, settings, dates);
  const now = axis.indexOf(today);

  const duration = new Map<string, number>();
  const start = new Map<string, number>();
  for (const task of open) {
    const planned = plannedDates(task);
    if (planned.length === 0) {
      start.set(task.id, now);
      duration.set(task.id, Math.max(1, unplacedDays(task)));
      continue;
    }
    const first = axis.indexOf(planned[0]);
    // Once every planned day is past, the task is at least still running today.
    const last = Math.max(axis.indexOf(planned[planned.length - 1]), now);
    start.set(task.id, first);
    duration.set(task.id, last - first + 1 + unplacedDays(task));
  }

  // Dependency order (Kahn). Whatever is left over is part of a loop.
  const incoming = new Map<string, Dependency[]>(open.map((t) => [t.id, []]));
  const outgoing = new Map<string, Dependency[]>(open.map((t) => [t.id, []]));
  for (const d of links) {
    incoming.get(d.successorId)!.push(d);
    outgoing.get(d.predecessorId)?.push(d);
  }
  const waiting = new Map(
    open.map((t) => [t.id, incoming.get(t.id)!.filter((d) => openIds.has(d.predecessorId)).length])
  );
  const order = open.filter((t) => waiting.get(t.id) === 0).map((t) => t.id);
  for (let i = 0; i < order.length; i++) {
    for (const d of outgoing.get(order[i])!) {
      const left = waiting.get(d.successorId)! - 1;
      waiting.set(d.successorId, left);
      if (left === 0) order.push(d.successorId);
    }
  }
  if (order.length < open.length) {
    return { ok: false, message: "前後関係が循環しているため、計算できません" };
  }

  const es = new Map<string, number>();
  const ef = new Map<string, number>();
  for (const id of order) {
    let earliest = start.get(id)!;
    for (const d of incoming.get(id)!) {
      let end = ef.get(d.predecessorId);
      if (end === undefined) {
        const done = getEndDate(byId.get(d.predecessorId)!);
        end = done ? axis.indexOf(done) : undefined;
      }
      if (end !== undefined) earliest = Math.max(earliest, end + 1 + d.lagDays);
    }
    es.set(id, earliest);
    ef.set(id, earliest + duration.get(id)! - 1);
  }

  const finish = order.filter((id) => own.has(id)).reduce((max, id) => Math.max(max, ef.get(id)!), 0);
  const ls = new Map<string, number>();
  const lf = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const latest = outgoing
      .get(id)!
      .reduce((min, d) => Math.min(min, ls.get(d.successorId)! - 1 - d.lagDays), finish);
    lf.set(id, latest);
    ls.set(id, latest - duration.get(id)! + 1);
  }

  const result = order.map((taskId) => {
    const float = ls.get(taskId)! - es.get(taskId)!;
    return {
      taskId,
      es: es.get(taskId)!,
      ef: ef.get(taskId)!,
      ls: ls.get(taskId)!,
      lf: lf.get(taskId)!,
      float,
      critical: float <= 0,
      external: !own.has(taskId),
    };
  });
  return {
    ok: true,
    value: {
      tasks: result,
      axis,
      finishDate: finish > 0 ? axis.dateAt(finish) : undefined,
      finished: periods.map((p) => ({
        taskId: p.taskId,
        es: axis.indexOf(p.start),
        ef: axis.indexOf(p.end),
      })),
    },
  };
}
