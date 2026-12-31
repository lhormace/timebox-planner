import { describe, expect, it } from "vitest";
import { getCapacity, getNominalCapacity, isOverCapacity } from "@/lib/capacity";
import { planHandover } from "@/lib/handover";
import { member, MON, task, TUE } from "@/lib/testFixtures";

const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const SAT = "2026-03-07";
const half = { ...member("a"), dailyHours: 6, allocationPct: 50, timeOff: [{ date: TUE, hours: 2 }] };

describe("capacity", () => {
  it("CAP-01 is 8h on working days by default, as before", () => {
    expect(getCapacity(member("a"), MON, settings)).toBe(8);
    expect(getCapacity(member("a"), SAT, settings)).toBe(0);
  });
  it("CAP-02 matches the example of the design 3.7", () => {
    expect([getCapacity(half, MON, settings), getCapacity(half, TUE, settings)]).toEqual([3, 2]);
    expect(getNominalCapacity(half)).toBe(3);
  });
  it("CAP-03 never goes below 0, and doesn't flag days off", () => {
    const off = { ...member("a"), timeOff: [{ date: MON, hours: 24 }] };
    expect(getCapacity(off, MON, settings)).toBe(0);
    expect(isOverCapacity(off, MON, 1, settings)).toBe(true);
    expect(isOverCapacity(half, MON, 3, settings)).toBe(false);
    expect(isOverCapacity(half, SAT, 24, settings)).toBe(false);
  });
  it("CAP-04 warns on handover against the new member's capacity", () => {
    const t = task({ placements: [{ memberId: "a", date: MON, hours: 4 }] });
    const input = { taskId: "t1", fromId: "a", toId: "b", startDate: MON, splitPartial: true };
    const result = planHandover([t], [member("a"), { ...half, id: "b" }], input, settings);
    expect(result.ok && result.value.overloaded).toEqual([{ date: MON, hours: 4 }]);
  });
});
