import { withPartnerSchedule } from "@/lib/acceptance";
import { getCapacity } from "@/lib/capacity";
import { isIsoDate, roundHours, toIsoDate } from "@/lib/dates";
import { getEndDate } from "@/lib/dependency";
import { Result } from "@/lib/result";
import { getRemainingHours } from "@/lib/variance";
import { addWorkingDays } from "@/lib/workingDays";
import { Dependency, Member, Placement, PlannerSettings, Priority, Task } from "@/types";
import { ContractData } from "@/types/contracts";

export type RescheduleInput = {
  projectId: string;
  from: string; // days from here on are planned again
  maxPerDay: number; // hours of one task a person takes on a day
  today: string;
};

export type RescheduleChange = {
  taskId: string;
  title: string;
  before?: string; // last planned day
  after?: string;
  deadline: string;
  late: boolean;
  unplaced: number; // hours that found no day
};

export type ReschedulePlan = {
  tasks: Task[]; // the tasks that change, as they will be
  changes: RescheduleChange[];
  skipped: { title: string; reason: string }[];
};

type Data = RescheduleInput &
  Pick<ContractData, "deliverables" | "submissions" | "purchaseOrders"> & {
    tasks: Task[];
    members: Member[];
    dependencies: Dependency[];
    settings: PlannerSettings;
  };

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const STEP = 0.5;
const MAX_DAYS = 730;

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const nextDay = (iso: string) => {
  const date = parse(iso);
  date.setDate(date.getDate() + 1);
  return toIsoDate(date);
};
const lastPlanned = (task: Task) =>
  task.placements.filter((p) => p.hours > 0).map((p) => p.date).sort().at(-1);
// A day without a record, from `from` on, is the part that can be planned again.
const movable = (from: string) => (p: Placement) => p.date >= from && p.actualHours === undefined;

// Places the remaining work again: predecessors first, then by deadline, into
// the hours each assignee has free across all projects.
export function planReschedule(data: Data): Result<ReschedulePlan> {
  const { projectId, from, maxPerDay, today, tasks, members, dependencies, settings } = data;
  if (!isIsoDate(from) || from < today) {
    return { ok: false, message: "開始日は今日以降にしてください" };
  }
  if (!(maxPerDay >= STEP && maxPerDay <= 24)) {
    return { ok: false, message: "1日の上限は0.5〜24hで入力してください" };
  }

  const skipped: ReschedulePlan["skipped"] = [];
  const active = new Map(members.filter((m) => !m.archivedAt).map((m) => [m.id, m]));
  const targets = tasks.filter((t) => {
    if (t.projectId !== projectId || t.kind === "partner" || t.workStatus === "done") return false;
    if (t.workStatus === "on_hold") {
      skipped.push({ title: t.title, reason: "保留中" });
      return false;
    }
    if (!(t.memberIds ?? []).some((id) => active.has(id))) {
      skipped.push({ title: t.title, reason: "担当者がいない" });
      return false;
    }
    return true;
  });
  const targetIds = new Set(targets.map((t) => t.id));

  const planned = new Map(
    tasks.map((t) => [
      t.id,
      targetIds.has(t.id)
        ? { ...t, placements: t.placements.filter((p) => !movable(from)(p)) }
        : t,
    ])
  );
  const used = new Map<string, number>();
  const key = (memberId: string, date: string) => `${memberId}|${date}`;
  const occupy = (p: Placement) =>
    used.set(key(p.memberId, p.date), (used.get(key(p.memberId, p.date)) ?? 0) + (p.actualHours ?? p.hours));
  for (const task of planned.values()) task.placements.forEach(occupy);

  // Partner work ends when the delivery records say.
  const partnerEnd = new Map(
    withPartnerSchedule(tasks, data, settings, today)
      .filter((t) => t.kind === "partner")
      .map((t) => [t.id, lastPlanned(t)])
  );

  const unplaced = new Map<string, number>();
  const waiting = [...targets].sort(
    (a, b) => a.deadline.localeCompare(b.deadline) || RANK[a.priority] - RANK[b.priority]
  );
  while (waiting.length > 0) {
    const open = new Set(waiting.map((t) => t.id));
    const ready = waiting.findIndex((t) =>
      dependencies.every((d) => d.successorId !== t.id || !open.has(d.predecessorId))
    );
    const [original] = waiting.splice(Math.max(0, ready), 1);
    const task = planned.get(original.id)!;

    let earliest = from;
    let blocked = false;
    for (const d of dependencies.filter((d) => d.successorId === task.id)) {
      const predecessor = planned.get(d.predecessorId);
      if (!predecessor) continue;
      if ((unplaced.get(predecessor.id) ?? 0) > 0) blocked = true;
      const end =
        predecessor.kind === "partner"
          ? partnerEnd.get(predecessor.id)
          : predecessor.workStatus === "done"
            ? getEndDate(predecessor)
            : lastPlanned(predecessor);
      if (!end) continue;
      const start = addWorkingDays(end, d.lagDays + 1, settings);
      if (start > earliest) earliest = start;
    }

    let remaining = getRemainingHours(task);
    const assignees = (task.memberIds ?? []).flatMap((id) => active.get(id) ?? []);
    const added: Placement[] = [];
    let date = earliest;
    for (let i = 0; !blocked && remaining > 0 && i < MAX_DAYS; i++, date = nextDay(date)) {
      for (const member of assignees) {
        if (remaining <= 0) break;
        // A recorded day already has its placement.
        if (task.placements.some((p) => p.memberId === member.id && p.date === date)) continue;
        const free = getCapacity(member, date, settings) - (used.get(key(member.id, date)) ?? 0);
        const hours = Math.min(
          Math.floor(free / STEP + 1e-9) * STEP,
          maxPerDay,
          Math.ceil(remaining / STEP - 1e-9) * STEP
        );
        if (hours <= 0) continue;
        const placement = { memberId: member.id, date, hours };
        added.push(placement);
        occupy(placement);
        remaining = roundHours(remaining - hours);
      }
    }
    unplaced.set(task.id, Math.max(0, remaining));
    planned.set(task.id, { ...task, placements: [...task.placements, ...added] });
  }

  const signature = (task: Task) =>
    task.placements
      .map((p) => `${p.memberId}|${p.date}|${p.hours}|${p.actualHours ?? ""}`)
      .sort()
      .join();
  const changed: Task[] = [];
  const changes: RescheduleChange[] = [];
  for (const before of targets) {
    const after = planned.get(before.id)!;
    const left = unplaced.get(before.id) ?? 0;
    const differs = signature(before) !== signature(after);
    if (!differs && left === 0) continue;
    if (differs) changed.push(after);
    const end = lastPlanned(after);
    changes.push({
      taskId: before.id,
      title: before.title,
      before: lastPlanned(before),
      after: end,
      deadline: before.deadline,
      late: left > 0 || (!!end && end > before.deadline),
      unplaced: left,
    });
  }
  return { ok: true, value: { tasks: changed, changes, skipped } };
}
