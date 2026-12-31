import { describe, expect, it } from "vitest";
import { getTaskStatus, isAtRisk } from "@/lib/planner";
import { FRI, MON, task } from "@/lib/testFixtures";

// Fully placed before the deadline.
const placed = task({
  estimatedHours: 8,
  deadline: FRI,
  placements: [{ memberId: "a", date: MON, hours: 8 }],
});

describe("deadline", () => {
  it("is fine up to the day itself", () => {
    expect(isAtRisk(placed, FRI)).toBe(false);
  });
  it("warns once passed, until the task is done", () => {
    expect(isAtRisk(placed, "2026-03-07")).toBe(true);
    expect(getTaskStatus(placed, "2026-03-07")).toBe("overdue");
    expect(isAtRisk({ ...placed, workStatus: "done" }, "2026-03-07")).toBe(false);
  });
});
