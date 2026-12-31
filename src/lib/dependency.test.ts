import { describe, expect, it } from "vitest";
import {
  canAddDependency,
  collectAncestors,
  findViolations,
  getEndDate,
  groupByProject,
} from "@/lib/dependency";
import { FRI, MON, task, TUE, WED } from "@/lib/testFixtures";
import { Dependency } from "@/types";

const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const NEXT_MON = "2026-03-09";
const link = (predecessorId: string, successorId: string, lagDays = 0): Dependency => ({
  predecessorId,
  successorId,
  lagDays,
});
const on = (id: string, date: string, patch = {}) =>
  task({ id, title: id.toUpperCase(), placements: [{ memberId: "a", date, hours: 8 }], ...patch });
const tasks = ["a", "b", "c", "d"].map((id) => on(id, MON));

describe("dependency", () => {
  it("DEP-01 refuses itself, a duplicate and a missing task", () => {
    expect(canAddDependency([], tasks, "a", "a").ok).toBe(false);
    expect(canAddDependency([link("a", "b")], tasks, "a", "b").ok).toBe(false);
    expect(canAddDependency([], tasks, "a", "gone").ok).toBe(false);
  });
  it("DEP-02 refuses a loop of two or three, naming the way round", () => {
    expect(canAddDependency([link("a", "b")], tasks, "b", "a").ok).toBe(false);
    const result = canAddDependency([link("a", "b"), link("b", "c")], tasks, "c", "a");
    expect(result).toEqual({ ok: false, message: "循環するため設定できません（A → B → C → A）" });
  });
  it("DEP-03 allows branches that join again", () => {
    const deps = [link("a", "b"), link("a", "c"), link("b", "d")];
    expect(canAddDependency(deps, tasks, "c", "d").ok).toBe(true);
    expect([...collectAncestors(deps, ["d"])].sort()).toEqual(["a", "b"]);
  });
  it.each([
    ["the same day", 0, FRI, true],
    ["the next working day", 0, NEXT_MON, false],
    ["the same day with lag -1", -1, FRI, false],
    ["too soon for lag 1", 1, NEXT_MON, true],
  ])("DEP-04 judges a successor placed on %s", (_, lag, start, early) => {
    const found = findViolations([on("a", FRI), on("b", start)], [link("a", "b", lag)], settings);
    expect(found.length > 0).toBe(early);
  });
  it("DEP-05 doesn't judge unplaced tasks or finished successors", () => {
    const deps = [link("a", "b")];
    expect(findViolations([task({ id: "a" }), on("b", MON)], deps, settings)).toEqual([]);
    expect(findViolations([on("a", FRI), on("b", MON, { workStatus: "done" })], deps, settings)).toEqual([]);
  });
  it("DEP-06 ends a finished task on its last day worked, else when it was finished", () => {
    const worked = task({
      workStatus: "done",
      completedOn: FRI,
      placements: [
        { memberId: "a", date: MON, hours: 8, actualHours: 8 },
        { memberId: "a", date: WED, hours: 8 },
      ],
    });
    expect(getEndDate(worked)).toBe(MON);
    expect(getEndDate(task({ workStatus: "done", completedOn: TUE }))).toBe(TUE);
  });
  it("DEP-07 counts links between projects per direction", () => {
    const two = [on("a", MON), on("b", MON, { projectId: "p2" }), on("c", MON)];
    const deps = [link("a", "b"), link("c", "b"), link("b", "c"), link("a", "c")];
    expect(groupByProject(two, deps)).toEqual([
      { fromProjectId: "p1", toProjectId: "p2", count: 2 },
      { fromProjectId: "p2", toProjectId: "p1", count: 1 },
    ]);
  });
});
