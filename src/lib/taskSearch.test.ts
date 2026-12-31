import { describe, expect, it } from "vitest";
import { emptyFilter, searchTasks, sortTasks, TaskFilter } from "@/lib/taskSearch";
import { member, task, WED } from "@/lib/testFixtures";

const projects = [{ id: "p1", name: "予約システム", color: "#000000" }];
const members = [member("a")];
const tasks = [
  task({ id: "1", title: "ＡＰＩ設計", deadline: "2026-03-03", priority: "high", tags: ["Web"] }),
  task({ id: "2", title: "試験", deadline: "2026-03-10", memberIds: [], description: "帳票の確認" }),
  task({ id: "3", title: "完了分", deadline: "2026-03-02", workStatus: "done" }),
];
const ids = (patch: Partial<TaskFilter>) =>
  searchTasks({ tasks, projects, members }, { ...emptyFilter(), ...patch }, WED).map((t) => t.id);

describe("task search", () => {
  it("SCH-01 matches all words, ignoring width and case, across several fields", () => {
    expect(ids({ text: "api web" })).toEqual(["1"]);
    expect(ids({ text: "帳票　予約" })).toEqual(["2"]);
    expect(ids({ text: "api 帳票" })).toEqual([]);
  });
  it("SCH-02 hides finished tasks unless asked", () => {
    expect(ids({})).toEqual(["1", "2"]);
    expect(ids({ showDone: true })).toHaveLength(3);
    expect(ids({ workStatuses: ["done"] })).toEqual(["3"]);
  });
  it("SCH-03 takes any value within a field and every field together", () => {
    expect(ids({ memberIds: ["a"], includeUnassigned: true })).toEqual(["1", "2"]);
    expect(ids({ includeUnassigned: true })).toEqual(["2"]);
    expect(ids({ memberIds: ["a"], priorities: ["medium"] })).toEqual([]);
    expect(ids({ projectIds: ["other"] })).toEqual([]);
  });
  it("SCH-04 narrows by deadline", () => {
    expect(ids({ due: "overdue" })).toEqual(["1"]);
    expect(ids({ due: "week" })).toEqual(["2"]);
    expect(ids({ due: "today" })).toEqual([]);
    expect(ids({ due: { from: "2026-03-04", to: "2026-03-31" } })).toEqual(["2"]);
  });
  it("SCH-05 sorts, falling back to the deadline and the name", () => {
    const by = (key: Parameters<typeof sortTasks>[1], direction: "asc" | "desc" = "asc") =>
      sortTasks(tasks, key, direction, projects, WED).map((t) => t.id);
    expect(by("deadline")).toEqual(["3", "1", "2"]);
    expect(by("priority")).toEqual(["1", "3", "2"]);
    expect(by("project", "desc")).toEqual(["3", "1", "2"]);
    for (const key of ["title", "status", "estimated", "actual", "consumed", "progress", "diff"] as const) {
      expect(by(key)).toHaveLength(3);
    }
  });
});
