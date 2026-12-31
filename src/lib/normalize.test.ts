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
  it("adds the new fields to data of the current shape", () => {
    const [t] = ok(saved()).tasks;
    expect([t.workStatus, t.priority, t.tags]).toEqual(["todo", "medium", []]);
    expect("progressPct" in t).toBe(false);
  });
  it("treats a task with actuals as in progress", () => {
    const data = saved({ placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 0 }] });
    expect(ok(data).tasks[0].workStatus).toBe("doing");
  });
  it("changes nothing the second time", () => {
    const once = ok(saved({ projectId: "gone", memberIds: ["ghost"] }));
    expect(ok(once)).toEqual(once);
  });
  it("keeps work of missing projects and members", () => {
    const data = ok(
      saved({ projectId: "gone", placements: [{ memberId: "ghost", date: MON, hours: 2 }] })
    );
    expect(data.tasks[0].projectId).toBe("unclassified");
    expect(data.tasks[0].memberIds).toContain("ghost");
    expect(data.members.find((m) => m.id === "ghost")?.lastName).toBe("不明なメンバー");
  });
  it("reads the single-member shape of early versions", () => {
    const data = ok(
      saved({ memberIds: undefined, memberId: "a", placements: [{ date: MON, hours: 8 }] })
    );
    expect(data.tasks[0].placements[0].memberId).toBe("a");
    expect(data.tasks[0].memberIds).toEqual(["a"]);
  });
  it("adds up duplicate days", () => {
    const day = { memberId: "a", date: MON, hours: 4, actualHours: 1 };
    expect(ok(saved({ placements: [day, day] })).tasks[0].placements).toEqual([
      { memberId: "a", date: MON, hours: 8, actualHours: 2 },
    ]);
  });
  it("says where bad values are", () => {
    expect(message(saved({ deadline: "2026-02-30" }))).toBe("タスク1件目：期限が正しくありません");
    expect(message(saved({ title: "" }))).toContain("タスク名");
    expect(message(saved({ placements: [{ memberId: "a", date: MON, hours: -1 }] }))).toContain(
      "時間"
    );
    expect(message({ members: [] })).toBeDefined();
  });
  it("drops unknown fields, including __proto__", () => {
    const input = JSON.parse(
      JSON.stringify(saved({ extra: 1 })).replace('"extra":1', '"__proto__":{"x":1},"extra":1')
    );
    const [t] = ok(input).tasks;
    expect("extra" in t).toBe(false);
    expect((t as unknown as { x?: number }).x).toBeUndefined();
  });
  it("replaces bad colours", () => {
    const input = saved();
    input.members[0].color = "red;}";
    expect(ok(input).members[0].color).toBe("#6366f1");
  });
});

describe("files", () => {
  it("reads back what it writes", () => {
    const data = ok(saved());
    expect(parseImport(JSON.stringify(buildExport(data)))).toEqual(data);
  });
  it("refuses a file from a newer version", () => {
    expect(() => parseImport(JSON.stringify({ ...saved(), schemaVersion: 3 }))).toThrow("新しい版");
  });
});
