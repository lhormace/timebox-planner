import { describe, expect, it } from "vitest";
import { validateActual, validateProgress } from "@/lib/validation";
import { MON, task, TUE, WED } from "@/lib/testFixtures";

const tasks = [
  task({ placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 8 }] }),
  task({ id: "t2", placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 8 }] }),
];
const check = (hours: number, date = MON, taskId = "t1") =>
  validateActual(tasks, { taskId, memberId: "a", date, hours }, TUE).ok;

describe("validateActual", () => {
  it("VAL-01 allows up to 24h a day, not counting the replaced value", () => {
    expect(check(16)).toBe(true);
    expect(check(16.25)).toBe(false);
  });
  it("VAL-02 rejects values outside the rules", () => {
    expect(check(0)).toBe(true);
    expect(check(-1)).toBe(false);
    expect(check(1.1)).toBe(false);
    expect(check(NaN)).toBe(false);
    expect(check(1, WED)).toBe(false);
  });
});

describe("validateProgress", () => {
  it("VAL-03 separates empty from 0", () => {
    expect(validateProgress("")).toEqual({ ok: true, value: undefined });
    expect(validateProgress("0")).toEqual({ ok: true, value: 0 });
    expect(validateProgress("101").ok).toBe(false);
    expect(validateProgress("1.5").ok).toBe(false);
  });
});
