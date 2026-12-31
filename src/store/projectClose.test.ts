import { beforeEach, describe, expect, it } from "vitest";
import { normalizePlannerData } from "@/lib/normalize";
import { usePlannerStore } from "@/store/usePlannerStore";

const store = () => usePlannerStore.getState();

beforeEach(() => store().resetAll());

describe("closing and re-planning", () => {
  const add = () =>
    store().addTask({
      id: "t",
      title: "t",
      projectId: "p1",
      memberIds: ["m1"],
      estimatedHours: 8,
      deadline: "2026-04-30",
      placements: [
        { memberId: "m1", date: "2026-04-01", hours: 4, actualHours: 4 },
        { memberId: "m1", date: "2026-04-10", hours: 4 },
      ],
      workStatus: "doing",
      priority: "medium",
      tags: [],
    });

  it("PRC-01 keeps records, drops later plans, and can be reopened", () => {
    add();
    store().closeProject("p1", "2026-04-02");
    expect(store().projects[0].closedOn).toBe("2026-04-02");
    expect(store().tasks[0].placements.map((p) => p.date)).toEqual(["2026-04-01"]);
    const loaded = normalizePlannerData(store());
    expect(loaded.ok && loaded.value.projects[0].closedOn).toBe("2026-04-02");
    store().reopenProject("p1");
    expect(store().projects[0]).not.toHaveProperty("closedOn");
  });
  it("PRC-02 applies a new plan to the saved tasks", () => {
    add();
    const input = { projectId: "p1", from: "2026-04-02", maxPerDay: 8, today: "2026-04-02" };
    expect(store().reschedule(input).ok).toBe(true);
    expect(store().tasks[0].placements.map((p) => p.date)).toEqual(["2026-04-01", "2026-04-02"]);
  });
});
