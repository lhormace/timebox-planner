import { beforeEach, describe, expect, it } from "vitest";
import { buildWeek, fillFromPlan, validateWeek, weekStartOf, shiftWeek } from "@/lib/timesheet";
import { normalizePlannerData } from "@/lib/normalize";
import { MON, task, THU, TUE, WED } from "@/lib/testFixtures";
import { usePlannerStore } from "@/store/usePlannerStore";

const tasks = [
  task({ id: "t1", placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 6 }, { memberId: "a", date: TUE, hours: 8 }, { memberId: "a", date: THU, hours: 8 }] }),
  task({ id: "t2", title: "済", workStatus: "done", placements: [] }),
  task({ id: "t3", title: "他", memberIds: ["b"] }),
];

describe("week sheet", () => {
  it("TSH-01 lists the week from Monday with the member's tasks and those added", () => {
    expect([weekStartOf(WED), weekStartOf("2026-03-08"), shiftWeek(MON, 1)]).toEqual([MON, MON, "2026-03-09"]);
    const week = buildWeek(tasks, "a", MON, WED);
    expect(week.rows.map((r) => r.taskId)).toEqual(["t1"]);
    expect(week.rows[0].cells[0]).toEqual({ date: MON, planned: 8, actual: 6, future: false });
    expect(week.rows[0].cells[3].future).toBe(true);
    expect(buildWeek(tasks, "a", MON, WED, ["t3"]).rows).toHaveLength(2);
  });
  it("TSH-02 fills blank past days from the plan only", () => {
    const week = buildWeek(tasks, "a", MON, WED);
    expect(fillFromPlan(week, {})).toEqual({ [`t1|${TUE}`]: "8" });
    expect(fillFromPlan(week, { [`t1|${TUE}`]: "3" })).toEqual({ [`t1|${TUE}`]: "3" });
  });
  it("TSH-03 reports every mistake, counting the day's total", () => {
    const errors = validateWeek(
      tasks,
      "a",
      [
        { taskId: "t1", date: MON, hours: 20 },
        { taskId: "t3", date: MON, hours: 8 },
        { taskId: "t1", date: THU, hours: 1 },
      ],
      [{ taskId: "t1", value: "101" }],
      WED
    );
    expect(errors.map((e) => e.date)).toEqual([MON, MON, THU, undefined]);
  });
});

const store = () => usePlannerStore.getState();

describe("saving a week", () => {
  beforeEach(() => {
    store().resetAll();
    store().addTask(task({ id: "t", projectId: "p1", memberIds: ["m1"], placements: [{ memberId: "m1", date: MON, hours: 8 }] }));
  });
  const placements = () => store().tasks[0].placements;

  it("TSH-04 saves nothing when one value is wrong", () => {
    const errors = store().saveWeek({
      memberId: "m1",
      edits: [{ taskId: "t", date: MON, hours: 8 }, { taskId: "t", date: TUE, hours: 25 }],
      progress: [],
      today: WED,
    });
    expect(errors).toHaveLength(1);
    expect(placements()[0].actualHours).toBeUndefined();
  });
  it("TSH-05 saves actuals and progress together, and clears blanks", () => {
    store().saveWeek({
      memberId: "m1",
      edits: [{ taskId: "t", date: MON, hours: 6 }, { taskId: "t", date: TUE, hours: 2 }],
      progress: [{ taskId: "t", value: "40" }],
      today: WED,
    });
    expect(store().tasks[0]).toMatchObject({ progressPct: 40, workStatus: "doing" });
    expect(placements()).toHaveLength(2);
    store().saveWeek({
      memberId: "m1",
      edits: [{ taskId: "t", date: MON, hours: null }, { taskId: "t", date: TUE, hours: null }],
      progress: [],
      today: WED,
    });
    expect(placements()).toEqual([{ memberId: "m1", date: MON, hours: 8 }]);
  });
  it("TSH-06 keeps the reminder days through loading", () => {
    store().updateSettings({ reminderDaysBefore: [5] });
    const loaded = normalizePlannerData(store());
    expect(loaded.ok && loaded.value.settings.reminderDaysBefore).toEqual([5]);
  });
});
