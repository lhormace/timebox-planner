import { describe, expect, it } from "vitest";
import { normalizePlannerData, PlannerData } from "@/lib/normalize";
import { buildExport, parseImport } from "@/lib/dataPortability";
import { MON } from "@/lib/testFixtures";

const saved = (taskPatch: object = {}) => ({
  members: [{ id: "a", lastName: "山田", firstName: "太郎", color: "#6366f1" }],
  projects: [{ id: "p1", name: "P", color: "#10b981" }],
  tasks: [
    {
      id: "t1",
      title: "設計",
      projectId: "p1",
      memberIds: ["a"],
      estimatedHours: 16,
      deadline: MON,
      placements: [{ memberId: "a", date: MON, hours: 8 }],
      ...taskPatch,
    },
  ],
  settings: { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 },
});

const ok = (input: unknown): PlannerData => {
  const result = normalizePlannerData(input);
  if (!result.ok) throw new Error(result.message);
  return result.value;
};
const message = (input: unknown) => {
  const result = normalizePlannerData(input);
  return result.ok ? undefined : result.message;
};

describe("normalizePlannerData", () => {
  it("NRM-01 adds the new fields to data of the current shape", () => {
    const [t] = ok(saved()).tasks;
    expect([t.workStatus, t.priority, t.tags]).toEqual(["todo", "medium", []]);
    expect("progressPct" in t).toBe(false);
  });
  it("NRM-02 treats a task with actuals as in progress", () => {
    const data = saved({ placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 0 }] });
    expect(ok(data).tasks[0].workStatus).toBe("doing");
  });
  it("NRM-03 changes nothing the second time", () => {
    const once = ok(saved({ projectId: "gone", memberIds: ["ghost"] }));
    expect(ok(once)).toEqual(once);
  });
  it("NRM-04 keeps work of missing projects and members", () => {
    const data = ok(
      saved({ projectId: "gone", placements: [{ memberId: "ghost", date: MON, hours: 2 }] })
    );
    expect(data.tasks[0].projectId).toBe("unclassified");
    expect(data.tasks[0].memberIds).toContain("ghost");
    expect(data.members.find((m) => m.id === "ghost")?.lastName).toBe("不明なメンバー");
  });
  it("NRM-05 reads the single-member shape of early versions", () => {
    const data = ok(
      saved({ memberIds: undefined, memberId: "a", placements: [{ date: MON, hours: 8 }] })
    );
    expect(data.tasks[0].placements[0].memberId).toBe("a");
    expect(data.tasks[0].memberIds).toEqual(["a"]);
  });
  it("NRM-06 adds up duplicate days", () => {
    const day = { memberId: "a", date: MON, hours: 4, actualHours: 1 };
    expect(ok(saved({ placements: [day, day] })).tasks[0].placements).toEqual([
      { memberId: "a", date: MON, hours: 8, actualHours: 2 },
    ]);
  });
  it("NRM-07 says where bad values are", () => {
    expect(message(saved({ deadline: "2026-02-30" }))).toBe("タスク1件目：期限が正しくありません");
    expect(message(saved({ title: "" }))).toContain("タスク名");
    expect(message(saved({ placements: [{ memberId: "a", date: MON, hours: -1 }] }))).toContain(
      "時間"
    );
    expect(message({ members: [] })).toBeDefined();
  });
  it("NRM-08 drops unknown fields, including __proto__", () => {
    const input = JSON.parse(
      JSON.stringify(saved({ extra: 1 })).replace('"extra":1', '"__proto__":{"x":1},"extra":1')
    );
    const [t] = ok(input).tasks;
    expect("extra" in t).toBe(false);
    expect((t as unknown as { x?: number }).x).toBeUndefined();
  });
  it("NRM-09 replaces bad colours", () => {
    const input = saved();
    input.members[0].color = "red;}";
    expect(ok(input).members[0].color).toBe("#6366f1");
  });
});

describe("files", () => {
  it("IMP-01 reads back what it writes", () => {
    const data = ok(saved());
    expect(parseImport(JSON.stringify(buildExport(data)))).toEqual(data);
  });
  it("IMP-02 refuses a file from a newer version", () => {
    expect(() => parseImport(JSON.stringify({ ...saved(), schemaVersion: 3 }))).toThrow("新しい版");
  });
});

describe("normalizePlannerData: rules of each field", () => {
  const good = { id: "t", title: "x", projectId: "p", deadline: "2026-03-06", estimatedHours: 8 };
  const base = {
    members: [{ id: "a", lastName: "A" }],
    projects: [{ id: "p", name: "P" }],
    tasks: [good],
    settings: {},
  };
  const convert = (patch: object) => normalizePlannerData({ ...base, ...patch }, "2026-03-02");
  const value = (patch: object) => {
    const result = convert(patch);
    if (!result.ok) throw new Error(result.message);
    return result.value;
  };

  it.each([
    ["members is missing", { members: undefined }],
    ["settings is not an object", { settings: [] }],
    ["a member has no name", { members: [{ id: "a" }] }],
    ["a project has no name", { projects: [{ id: "p" }] }],
    ["a team has no name", { teams: [{ id: "g" }] }],
    ["an id is missing", { members: [{ lastName: "A" }] }],
    ["an id is used twice", { tasks: [good, good] }],
    ["a task has no title", { tasks: [{ ...good, title: "" }] }],
    ["an estimate is negative", { tasks: [{ ...good, estimatedHours: -1 }] }],
    ["placements is not a list", { tasks: [{ ...good, placements: {} }] }],
    ["a placement has no member", { tasks: [{ ...good, placements: [{ date: "2026-03-02", hours: 1 }] }] }],
    ["a placement has a bad date", { tasks: [{ ...good, placements: [{ memberId: "a", date: "x", hours: 1 }] }] }],
    ["one day adds up to over 24h", {
      tasks: [{ ...good, placements: [13, 12].map((hours) => ({ memberId: "a", date: "2026-03-02", hours })) }],
    }],
    ["a baseline has no tasks", { baselines: [{ id: "b", projectId: "p", savedOn: "2026-03-02" }] }],
    ["a baseline task is broken", {
      baselines: [{ id: "b", projectId: "p", savedOn: "2026-03-02", tasks: [{ taskId: "t" }] }],
    }],
  ])("NRM-10 rejects data where %s", (_, patch) => {
    expect(convert(patch).ok).toBe(false);
  });
  it("NRM-11 falls back to defaults for unusable optional values", () => {
    const out = value({
      tasks: [{ ...good, progressPct: 101, workStatus: "x", priority: "x", texture: "x", tags: "x",
        reminderDaysBefore: [1, -1, 1.5] }],
      settings: { weekendDays: [0, 9], holidays: ["2026-03-04", "x"], fiscalYearStartMonth: 13 },
    });
    expect(out.tasks[0]).toMatchObject({
      workStatus: "todo", priority: "medium", tags: [], reminderDaysBefore: [1],
    });
    expect(out.tasks[0]).not.toHaveProperty("progressPct");
    expect(out.tasks[0]).not.toHaveProperty("texture");
    expect(out.settings).toEqual({ weekendDays: [0], holidays: ["2026-03-04"], fiscalYearStartMonth: 4 });
  });
  it("NRM-12 removes a team that no longer exists from members", () => {
    const out = value({ members: [{ id: "a", lastName: "A", teamId: "gone" }] });
    expect(out.members[0]).not.toHaveProperty("teamId");
  });
  it("NRM-13 keeps baselines and history, and drops what has no owner", () => {
    const baselineTask = { taskId: "t", title: "x", estimatedHours: 8, deadline: "2026-03-06",
      plannedByDate: { "2026-03-02": 8, x: 1, "2026-03-03": -1 } };
    const entry = { taskId: "t", date: "2026-03-01", estimatedHours: 8, deadline: "2026-03-06", done: true };
    const out = value({
      baselines: ["p", "gone"].map((projectId) => ({
        id: projectId, projectId, savedOn: "2026-03-02", tasks: [baselineTask],
      })),
      taskHistory: [entry, { ...entry, taskId: "gone" }, { ...entry, date: "x" }, null],
    });
    expect(out.baselines.map((b) => [b.id, b.name, b.tasks[0].plannedByDate])).toEqual([
      ["p", "当初計画", { "2026-03-02": 8 }],
    ]);
    expect(out.taskHistory).toEqual([entry]);
  });
});
