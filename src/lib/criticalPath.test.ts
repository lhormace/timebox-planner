import { describe, expect, it } from "vitest";
import { calculateCriticalPath } from "@/lib/criticalPath";
import { layoutArrows, layoutBars } from "@/lib/ganttLayout";
import { member, MON, task, THU, TUE, WED } from "@/lib/testFixtures";
import { Dependency, Task } from "@/types";

const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const link = (predecessorId: string, successorId: string, lagDays = 0): Dependency => ({
  predecessorId,
  successorId,
  lagDays,
});
// Not placed: the estimate at 8h a day gives the duration.
const work = (id: string, days: number, patch: Partial<Task> = {}) =>
  task({ id, estimatedHours: days * 8, ...patch });
const run = (tasks: Task[], dependencies: Dependency[] = [], patch = {}) => {
  const result = calculateCriticalPath({ tasks, dependencies, settings, today: MON, ...patch });
  if (!result.ok) throw new Error(result.message);
  const by = (id: string) => result.value.tasks.find((t) => t.taskId === id)!;
  return { ...result.value, by };
};
const abcd = [work("a", 3), work("b", 2), work("c", 1), work("d", 2)];
const links = [link("a", "b"), link("a", "c"), link("b", "d"), link("c", "d")];

describe("critical path", () => {
  it("CPM-01 matches the worked example of the design 3.4", () => {
    const { by, finishDate } = run(abcd, links);
    expect(
      ["a", "b", "c", "d"].map((id) => {
        const t = by(id);
        return [t.es, t.ef, t.ls, t.lf, t.float, t.critical];
      })
    ).toEqual([
      [1, 3, 1, 3, 0, true],
      [4, 5, 4, 5, 0, true],
      [4, 4, 5, 5, 1, false],
      [6, 7, 6, 7, 0, true],
    ]);
    expect(finishDate).toBe("2026-03-10");
  });
  it("CPM-02 allows the same day with lag -1", () => {
    expect(run([work("a", 2), work("b", 2)], [link("a", "b", -1)]).by("b").es).toBe(2);
  });
  it("CPM-03 skips days off, except those with work placed", () => {
    expect(run([work("a", 6)]).finishDate).toBe("2026-03-09");
    const saturday = work("a", 1, { placements: [{ memberId: "a", date: "2026-03-07", hours: 8 }] });
    expect(run([saturday]).finishDate).toBe("2026-03-07");
  });
  it("CPM-04 treats an overdue open task as still running today", () => {
    const late = work("a", 1, { placements: [{ memberId: "a", date: MON, hours: 8 }] });
    const { by, axis } = run([late, work("b", 1)], [link("a", "b")], { today: THU });
    expect([axis.dateAt(by("a").es), axis.dateAt(by("a").ef)]).toEqual([MON, "2026-03-06"]);
    expect(axis.dateAt(by("b").es)).toBe("2026-03-09");
  });
  it("CPM-05 adds the days still unplaced to the placed ones", () => {
    const part = work("a", 3, { placements: [{ memberId: "a", date: MON, hours: 8 }] });
    expect(run([part]).by("a")).toMatchObject({ es: 1, ef: 3 });
  });
  it("CPM-06 uses only the end date of a finished predecessor", () => {
    const done = work("a", 1, { workStatus: "done", completedOn: WED });
    const { tasks, by, axis } = run([done, work("b", 1)], [link("a", "b")]);
    expect(tasks.map((t) => t.taskId)).toEqual(["b"]);
    expect(axis.dateAt(by("b").es)).toBe(THU);
  });
  it("CPM-07 includes predecessors from other projects, marked external", () => {
    const tasks = [work("a", 2, { projectId: "other" }), work("b", 1), work("x", 9, { projectId: "other" })];
    const out = run(tasks, [link("a", "b")], { projectId: "p1" });
    expect(out.tasks.map((t) => [t.taskId, t.external])).toEqual([["a", true], ["b", false]]);
  });
  it("CPM-08 divides unplaced hours by what the assignees can do a day", () => {
    const members = [{ ...member("a"), dailyHours: 6, allocationPct: 50 }];
    expect(run([work("a", 1)], [], { members }).by("a").ef).toBe(3);
    expect(run([work("a", 1, { memberIds: [] })], [], { members }).by("a").ef).toBe(1);
  });
  it("CPM-09 gives an empty result for no tasks", () => {
    expect(run([])).toMatchObject({ tasks: [], finishDate: undefined });
  });
  it("CPM-10 reports a loop in broken data", () => {
    const result = calculateCriticalPath({
      tasks: [work("a", 1), work("b", 1)],
      dependencies: [link("a", "b"), link("b", "a")],
      settings,
      today: TUE,
    });
    expect(result.ok).toBe(false);
  });
});

describe("finished tasks", () => {
  it("CPM-11 keeps the days worked by finished tasks apart from the path", () => {
    const worked = task({
      id: "done",
      workStatus: "done",
      placements: [
        { memberId: "a", date: MON, hours: 8, actualHours: 8 },
        { memberId: "a", date: TUE, hours: 0, actualHours: 4 },
      ],
    });
    const result = run([worked]);
    expect(result.tasks).toEqual([]);
    expect(result.finished).toEqual([
      { taskId: "done", es: result.axis.indexOf(MON), ef: result.axis.indexOf(TUE) },
    ]);
    expect(layoutBars(["done"], result.finished)[0].width).toBe(48);
  });
});

describe("gantt layout", () => {
  const { tasks } = run(abcd, links);

  it("GNT-01 places a bar from its start to its end, leaving heading rows empty", () => {
    expect(layoutBars([undefined, "b"], tasks)).toEqual([
      { taskId: "b", x: 72, y: 37, width: 48, height: 16 },
    ]);
  });
  it("GNT-02 draws arrows between visible bars, going back when it starts too early", () => {
    const bars = layoutBars(["a", "b"], tasks);
    expect(layoutArrows(bars, links).map((a) => a.successorId)).toEqual(["b"]);
    const [back] = layoutArrows(bars, [link("b", "a")]);
    expect(back.path.match(/H/g)).toHaveLength(3);
  });
});
