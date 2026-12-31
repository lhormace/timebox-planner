import { describe, expect, it } from "vitest";
import { calculateCriticalPath } from "@/lib/criticalPath";
import { buildPhaseTree, canSetParent, checkMilestones, removePhase } from "@/lib/phase";
import { FRI, MON, task, TUE, WED } from "@/lib/testFixtures";
import { Milestone, Phase } from "@/types";

const phase = (id: string, parentId?: string, projectId = "p1"): Phase => ({
  id,
  projectId,
  name: id,
  sortOrder: 0,
  ...(parentId && { parentId }),
});
const phases = [phase("up"), phase("low", "up"), phase("other", undefined, "p2")];
const tasks = [
  task({ id: "1", phaseId: "up", estimatedHours: 8 }),
  task({ id: "2", phaseId: "low", estimatedHours: 16 }),
  task({ id: "3", estimatedHours: 4 }),
];
const milestone = (patch: Partial<Milestone> = {}): Milestone => ({
  id: "m",
  projectId: "p1",
  name: "納品",
  date: FRI,
  kind: "delivery",
  ...patch,
});

describe("phases", () => {
  it("PHS-01 sums a phase with its child phase", () => {
    const tree = buildPhaseTree(phases, tasks, "p1", MON);
    expect(tree.children.map((n) => n.variance.estimated)).toEqual([24]);
    expect(tree.tasks.map((t) => t.id)).toEqual(["3"]);
    expect(tree.variance.estimated).toBe(28);
  });
  it("PHS-02 allows two levels only, within one project", () => {
    expect(canSetParent(phases, "new", "up").ok).toBe(true);
    expect(canSetParent(phases, "new", "low").ok).toBe(false);
    expect(canSetParent(phases, "up", "other").ok).toBe(false);
    expect(canSetParent(phases, "up", "up").ok).toBe(false);
  });
  it("PHS-03 moves the contents up when a phase is removed", () => {
    const low = removePhase(phases, tasks, [milestone({ phaseId: "low" })], "low");
    expect(low.tasks[1].phaseId).toBe("up");
    expect(low.milestones[0].phaseId).toBe("up");
    const up = removePhase(phases, tasks, [], "up");
    expect(up.tasks[0]).not.toHaveProperty("phaseId");
    expect(up.phases.find((p) => p.id === "low")?.parentId).toBeUndefined();
    expect(up.tasks).toHaveLength(3);
  });
});

describe("milestones", () => {
  const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
  // 8h, 16h and 4h of one day each at 8h: ends Monday, Tuesday, Monday.
  const schedule = calculateCriticalPath({ tasks, dependencies: [], settings, today: MON });
  if (!schedule.ok) throw new Error(schedule.message);
  const check = (m: Milestone, today = MON) =>
    checkMilestones([m], phases, tasks, schedule.value, today)[0];

  it("PHS-04 warns when the last task it waits for ends later", () => {
    expect(check(milestone({ date: MON }))).toMatchObject({ state: "at_risk", expected: TUE });
    expect(check(milestone({ date: TUE })).state).toBe("ok");
  });
  it("PHS-07 can wait only for the tasks due by the date", () => {
    // Every task here is due on Friday.
    expect(check(milestone({ date: MON, dueOnly: true }))).toMatchObject({ state: "ok" });
    expect(check(milestone({ date: MON, dueOnly: true })).expected).toBeUndefined();
    expect(check(milestone({ date: FRI, dueOnly: true })).expected).toBe(TUE);
  });
  it("PHS-05 limits the tasks to the phase and its children", () => {
    expect(check(milestone({ phaseId: "up" })).expected).toBe(TUE);
    expect(check(milestone({ phaseId: "other" })).expected).toBeUndefined();
  });
  it("PHS-06 shows passed and reached milestones", () => {
    expect(check(milestone({ date: MON }), WED).state).toBe("overdue");
    expect(check(milestone({ date: MON, completedOn: MON }), WED).state).toBe("done");
  });
});
