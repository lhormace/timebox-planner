import { describe, expect, it } from "vitest";
import { planReschedule, RescheduleInput } from "@/lib/reschedule";
import { FRI, member, MON, task, THU, TUE, WED } from "@/lib/testFixtures";
import { Dependency, Task } from "@/types";

const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const day = (date: string, hours: number, actualHours?: number) => ({
  memberId: "a",
  date,
  hours,
  ...(actualHours !== undefined && { actualHours }),
});
const run = (
  tasks: Task[],
  patch: Partial<RescheduleInput> & { dependencies?: Dependency[]; members?: ReturnType<typeof member>[] } = {}
) =>
  planReschedule({
    projectId: "p1",
    from: MON,
    today: MON,
    maxPerDay: 8,
    tasks,
    members: [member("a")],
    dependencies: [],
    settings,
    deliverables: [],
    submissions: [],
    purchaseOrders: [],
    ...patch,
  });
const planned = (tasks: Task[], patch?: Parameters<typeof run>[1]) => {
  const result = run(tasks, patch);
  if (!result.ok) throw new Error(result.message);
  return result.value;
};
const days = (t: Task) => t.placements.map((p) => `${p.date}:${p.hours}`).sort();

describe("re-planning a project", () => {
  it("RSC-01 places what remains again and keeps the records", () => {
    const t = task({ estimatedHours: 16, placements: [day(MON, 8, 4), day(FRI, 8)] });
    const [after] = planned([t], { from: TUE }).tasks;
    expect(days(after)).toEqual([`${MON}:8`, `${TUE}:8`, `${WED}:4`]);
    expect(after.placements.find((p) => p.date === MON)?.actualHours).toBe(4);
  });
  it("RSC-02 starts a successor after its predecessor, sharing the free hours", () => {
    const first = task({ id: "x", estimatedHours: 12, deadline: TUE });
    const next = task({ id: "y", estimatedHours: 4, deadline: FRI });
    const other = task({ id: "z", projectId: "p2", placements: [day(MON, 4)] });
    const plan = planned([next, first, other], {
      dependencies: [{ predecessorId: "x", successorId: "y", lagDays: 0 }],
    });
    const [x, y] = ["x", "y"].map((id) => plan.tasks.find((t) => t.id === id)!);
    expect(days(x)).toEqual([`${MON}:4`, `${TUE}:8`]);
    expect(days(y)).toEqual([`${WED}:4`]);
  });
  it("RSC-03 keeps to the daily limit and flags a missed deadline", () => {
    const plan = planned([task({ estimatedHours: 16, deadline: TUE })], { maxPerDay: 4 });
    expect(days(plan.tasks[0])).toHaveLength(4);
    expect(plan.changes[0]).toMatchObject({ after: THU, late: true, unplaced: 0 });
  });
  it("RSC-04 leaves out finished, held and unassigned tasks", () => {
    const plan = planned([
      task({ id: "d", workStatus: "done" }),
      task({ id: "h", title: "保留", workStatus: "on_hold" }),
      task({ id: "n", title: "未定", memberIds: [] }),
    ]);
    expect(plan.tasks).toEqual([]);
    expect(plan.skipped.map((s) => s.title)).toEqual(["保留", "未定"]);
  });
  it("RSC-05 reports hours that find no day", () => {
    const busy = { ...member("a"), allocationPct: 0 };
    const plan = planned([task({ estimatedHours: 8 })], { members: [busy] });
    expect(plan.changes[0]).toMatchObject({ unplaced: 8, late: true });
  });
  it("RSC-06 refuses a past start and a bad limit", () => {
    expect(run([], { from: MON, today: TUE }).ok).toBe(false);
    expect(run([], { maxPerDay: 0 }).ok).toBe(false);
  });
});
