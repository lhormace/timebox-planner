import { describe, expect, it } from "vitest";
import {
  getCompletionDate,
  getEffectiveHours,
  getLeftoverPlacements,
  getMemberFinishDate,
  getPlacedHours,
  getTaskStatus,
  isAtRisk,
} from "@/lib/planner";
import { FRI, MON, task, THU, WED } from "@/lib/testFixtures";

// Fully placed before the deadline.
const placed = task({
  estimatedHours: 8,
  deadline: FRI,
  placements: [{ memberId: "a", date: MON, hours: 8 }],
});

describe("deadline", () => {
  it("PLN-01 is fine up to the day itself", () => {
    expect(isAtRisk(placed, FRI)).toBe(false);
  });
  it("PLN-02 warns once passed, until the task is done", () => {
    expect(isAtRisk(placed, "2026-03-07")).toBe(true);
    expect(getTaskStatus(placed, "2026-03-07")).toBe("overdue");
    expect(isAtRisk({ ...placed, workStatus: "done" }, "2026-03-07")).toBe(false);
  });
});

describe("placement and status", () => {
  const plan = (hours: number, date = WED, actualHours?: number) =>
    task({ estimatedHours: 8, placements: [{ memberId: "a", date, hours, actualHours }] });
  const LATER = "2026-03-09";

  it("PLN-03 ignores unplanned days in the completion date", () => {
    const t = task({
      placements: [
        { memberId: "a", date: MON, hours: 8 },
        { memberId: "a", date: FRI, hours: 0, actualHours: 3 },
      ],
    });
    expect(getCompletionDate(t)).toBe(MON);
    expect([getPlacedHours(t), getEffectiveHours(t)]).toEqual([8, 11]);
  });
  it("PLN-04 takes a member's finish date over their own days", () => {
    const t = task({
      memberIds: ["a", "b"],
      placements: [
        { memberId: "a", date: MON, hours: 8 },
        { memberId: "b", date: FRI, hours: 8 },
      ],
    });
    expect(getMemberFinishDate([t], "a")).toBe(MON);
    expect(getMemberFinishDate([t], "c")).toBeUndefined();
  });
  it.each([
    ["not_started", task()],
    ["in_progress", plan(4)],
    ["on_track", plan(8)],
    ["overdue", plan(8, LATER)],
  ])("PLN-05 shows the status %s", (status, t) => {
    expect(getTaskStatus(t, MON)).toBe(status);
  });
  it("PLN-06 warns when not fully placed or finishing late", () => {
    expect([plan(4), plan(8, LATER), plan(8)].map((t) => isAtRisk(t, MON))).toEqual([
      true, true, false,
    ]);
  });
  it("PLN-07 counts only unrecorded days after today as leftover", () => {
    const t = task({
      placements: [
        { memberId: "a", date: MON, hours: 8 },
        { memberId: "a", date: WED, hours: 8 },
        { memberId: "a", date: THU, hours: 8 },
        { memberId: "a", date: FRI, hours: 8, actualHours: 2 },
      ],
    });
    expect(getLeftoverPlacements(t, WED).map((p) => p.date)).toEqual([THU]);
  });
});
