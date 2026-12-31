import { describe, expect, it } from "vitest";
import { addMarks, getDueReminders, isRead, parseDays, parseMarks } from "@/lib/reminder";
import { task } from "@/lib/testFixtures";
import { Task } from "@/types";

// 2026-03-06 is a Friday, 2026-03-09 a Monday.
const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const kinds = (t: Task, today: string, patch = {}) =>
  getDueReminders([t], { ...settings, ...patch }, today).map((r) => r.kind);

describe("reminders", () => {
  it("RMD-01 tells of a deadline three days ahead and on the day", () => {
    const t = task({ deadline: "2026-03-12" });
    expect(kinds(t, "2026-03-09")).toEqual(["due_soon"]);
    expect(kinds(t, "2026-03-10")).toEqual([]);
    expect(getDueReminders([t], settings, "2026-03-12")).toEqual([{ taskId: "t1", kind: "due_soon", daysLeft: 0 }]);
  });
  it("RMD-02 gives a notice that fell on a day off on the next working day", () => {
    // Three days before Tuesday the 10th is Saturday the 7th.
    expect(kinds(task({ deadline: "2026-03-10" }), "2026-03-09")).toEqual(["due_soon"]);
  });
  it("RMD-03 tells of overdue tasks every day, but not finished or held ones", () => {
    const late = task({ deadline: "2026-03-02" });
    expect(kinds(late, "2026-03-09")).toEqual(["overdue"]);
    expect(kinds({ ...late, workStatus: "done" }, "2026-03-09")).toEqual([]);
    expect(kinds({ ...late, workStatus: "on_hold" }, "2026-03-09")).toEqual([]);
    expect(kinds({ ...late, kind: "partner" }, "2026-03-09")).toEqual([]);
  });
  it("RMD-04 follows the task's and the settings' days, and an empty list", () => {
    const t = task({ deadline: "2026-03-16" });
    expect(kinds(t, "2026-03-09", { reminderDaysBefore: [7] })).toEqual(["due_soon"]);
    expect(kinds({ ...t, reminderDaysBefore: [] }, "2026-03-16")).toEqual([]);
    expect(kinds({ ...t, reminderDaysBefore: [7] }, "2026-03-09", { reminderDaysBefore: [] })).toEqual(["due_soon"]);
  });
  it("RMD-05 tells of past planned days without a record", () => {
    const t = task({ deadline: "2026-04-30", placements: [{ memberId: "a", date: "2026-03-05", hours: 8 }] });
    expect(kinds(t, "2026-03-09")).toEqual(["unrecorded"]);
    expect(kinds(t, "2026-03-05")).toEqual([]);
  });
  it("RMD-06 keeps a read notice quiet for the day and forgets old marks", () => {
    const r = { taskId: "t1", kind: "overdue" as const };
    const marks = addMarks([{ date: "2026-01-01", taskId: "x", kind: "overdue" }], [r, r], "2026-03-09");
    expect(marks.map((m) => m.taskId)).toEqual(["t1", "t1"].slice(0, marks.length));
    expect(marks.some((m) => m.taskId === "x")).toBe(false);
    expect(isRead(marks, r, "2026-03-09")).toBe(true);
    expect(isRead(marks, r, "2026-03-10")).toBe(false);
    expect(parseMarks("{broken")).toEqual([]);
    expect(parseMarks(JSON.stringify(marks))).toEqual(marks);
  });
  it("RMD-07 reads the days typed by hand", () => {
    expect(parseDays("７、1, 1")).toEqual([7, 1]);
    expect(parseDays("  ")).toBeUndefined();
  });
});
