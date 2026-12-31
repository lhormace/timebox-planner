import { isOverCapacity } from "@/lib/capacity";
import { isIsoDate, roundHours } from "@/lib/dates";
import { Result } from "@/lib/result";
import { Member, Placement, PlannerSettings, Task } from "@/types";

export type HandoverInput = {
  taskId: string;
  fromId: string;
  toId: string;
  startDate: string;
  splitPartial: boolean;
};

export type HandoverPlan = {
  task: Task; // the task after the handover
  moved: { date: string; hours: number }[];
  overloaded: { date: string; hours: number }[]; // new member's days over capacity
  partialCount: number; // days `splitPartial` applies to
  unrecordedBefore: number; // past days without an actual that stay behind
};

// Without settings no day counts as a day off.
const EVERY_DAY: PlannerSettings = { weekendDays: [], holidays: [], fiscalYearStartMonth: 4 };
const fail = (message: string) => ({ ok: false as const, message });
const on = (memberId: string, date: string) => (p: Placement) =>
  p.memberId === memberId && p.date === date;

// Puts `add` on top of what the member already has that day.
function merge(placements: Placement[], add: Placement): Placement[] {
  const existing = placements.find(on(add.memberId, add.date));
  if (!existing) return [...placements, add];
  const actual =
    existing.actualHours === undefined && add.actualHours === undefined
      ? undefined
      : roundHours((existing.actualHours ?? 0) + (add.actualHours ?? 0));
  const merged: Placement = { ...existing, hours: roundHours(existing.hours + add.hours) };
  if (actual !== undefined) merged.actualHours = actual;
  return placements.map((p) => (p === existing ? merged : p));
}

// Both members' assignments after placements moved from one to the other.
function reassign(task: Task, placements: Placement[], fromId: string, toId: string): string[] {
  const ids = new Set(task.memberIds ?? []);
  ids.add(toId);
  if (!placements.some((p) => p.memberId === fromId)) ids.delete(fromId);
  return [...ids];
}

function findTarget(members: Member[], fromId: string, toId: string): Result<Member> {
  if (fromId === toId) return fail("同じ人には移せません");
  const member = members.find((m) => m.id === toId);
  if (!member) return fail("移し先のメンバーを選んでください");
  if (member.archivedAt) return fail("利用停止のメンバーには移せません");
  return { ok: true, value: member };
}

// The preview and the execution both use this, so they can't disagree.
export function planHandover(
  tasks: Task[],
  members: Member[],
  input: HandoverInput,
  settings: PlannerSettings = EVERY_DAY
): Result<HandoverPlan> {
  const { taskId, fromId, toId, startDate, splitPartial } = input;
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return fail("タスクが見つかりません");
  if (task.workStatus === "done") return fail("完了したタスクは引き継げません");
  if (!task.memberIds?.includes(fromId)) return fail("元の担当者を選んでください");
  if (!isIsoDate(startDate)) return fail("引き継ぐ日を入力してください");
  const target = findTarget(members, fromId, toId);
  if (!target.ok) return target;

  let placements = task.placements.filter((p) => p.memberId !== fromId);
  const moved: HandoverPlan["moved"] = [];
  let partialCount = 0;
  let unrecordedBefore = 0;
  const own = task.placements
    .filter((p) => p.memberId === fromId)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const p of own) {
    let keep: Placement | undefined = p;
    let hours = 0;
    if (p.date < startDate) {
      if (p.actualHours === undefined && p.hours > 0) unrecordedBefore++;
    } else if (p.actualHours === undefined) {
      hours = p.hours;
      keep = undefined;
    } else if (p.actualHours < p.hours) {
      partialCount++;
      if (splitPartial) {
        hours = roundHours(p.hours - p.actualHours);
        // A row with nothing done and nothing left to do is dropped.
        keep = p.actualHours === 0 ? undefined : { ...p, hours: p.actualHours };
      }
    }
    if (keep) placements.push(keep);
    if (hours > 0) {
      placements = merge(placements, { memberId: toId, date: p.date, hours });
      if ((placements.find(on(toId, p.date))?.hours ?? 0) > 24) {
        return fail(`${p.date} の予定が24hを超えるため、引き継げません`);
      }
      moved.push({ date: p.date, hours });
    }
  }

  const after: Task = { ...task, placements, memberIds: reassign(task, placements, fromId, toId) };
  const all = tasks.map((t) => (t.id === taskId ? after : t)).flatMap((t) => t.placements);
  const overloaded = moved
    .map(({ date }) => ({
      date,
      hours: roundHours(all.filter(on(toId, date)).reduce((s, p) => s + p.hours, 0)),
    }))
    .filter((d) => isOverCapacity(target.value, d.date, d.hours, settings));

  return { ok: true, value: { task: after, moved, overloaded, partialCount, unrecordedBefore } };
}

// Correction of who did a day: plan and actual move together.
export function planMovePlacement(
  tasks: Task[],
  members: Member[],
  input: { taskId: string; date: string; fromId: string; toId: string }
): Result<Task> {
  const { taskId, date, fromId, toId } = input;
  const task = tasks.find((t) => t.id === taskId);
  const source = task?.placements.find(on(fromId, date));
  if (!task || !source) return fail("配置が見つかりません");
  const target = findTarget(members, fromId, toId);
  if (!target.ok) return target;

  const placements = merge(
    task.placements.filter((p) => p !== source),
    { ...source, memberId: toId }
  );
  if ((placements.find(on(toId, date))?.hours ?? 0) > 24) return fail("予定が24hを超えます");
  if (source.actualHours !== undefined) {
    const total = tasks
      .flatMap((t) => (t.id === taskId ? placements : t.placements))
      .filter(on(toId, date))
      .reduce((s, p) => s + (p.actualHours ?? 0), 0);
    if (roundHours(total) > 24) return fail("この人のこの日の実績の合計が24hを超えます");
  }
  return {
    ok: true,
    value: { ...task, placements, memberIds: reassign(task, placements, fromId, toId) },
  };
}
