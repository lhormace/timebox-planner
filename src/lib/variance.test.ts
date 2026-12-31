import { describe, expect, it } from "vitest";
import {
  getForecastDate,
  getForecastHours,
  getTaskVariance,
  sumVariance,
} from "@/lib/variance";
import { getProjectFinance } from "@/lib/projectFinance";
import { examplePlacements, FRI, member, MON, task, TUE, WED } from "@/lib/testFixtures";

const project = { id: "p1", name: "P", color: "#000000", budgetJpy: 500000 };
const members = [member("a", 40000)];

describe("worked example of the design 2.3", () => {
  it("without a progress value", () => {
    const t = task({ placements: examplePlacements() });
    const v = getTaskVariance(t, WED);
    expect(v.consumedPct).toBeCloseTo(47.5);
    expect(v.gapPt).toBeUndefined();
    expect([v.forecast, v.forecastDiff, v.remaining]).toEqual([40, 0, 21]);
    expect(getForecastDate(t, WED)).toEqual({ kind: "date", date: FRI });
    const f = getProjectFinance([t], members, project, WED);
    expect([f.cost, f.actualCost, f.forecastCost]).toEqual([200000, 95000, 200000]);
  });

  it("with 40% progress", () => {
    const t = task({ placements: examplePlacements(), progressPct: 40 });
    const v = getTaskVariance(t, WED);
    expect(v.gapPt).toBeCloseTo(7.5);
    expect([v.forecast, v.forecastDiff, v.remaining]).toEqual([47.5, 7.5, 28.5]);
    expect(getForecastDate(t, WED)).toEqual({ kind: "short", hours: 4.5 });
    expect(getProjectFinance([t], members, project, WED).forecastCost).toBe(237500);
  });
});

describe("forecast hours", () => {
  const placements = [{ memberId: "a", date: MON, hours: 8, actualHours: 8 }];
  it("does not divide below 10% progress", () => {
    expect(getForecastHours(task({ placements, progressPct: 0 }))).toBe(40);
    expect(getForecastHours(task({ placements, progressPct: 9 }))).toBe(40);
    expect(getForecastHours(task({ placements, progressPct: 10 }))).toBe(80);
  });
  it("equals the actual once done", () => {
    const t = task({ placements, workStatus: "done", completedOn: TUE });
    expect(getForecastHours(t)).toBe(8);
    expect(getTaskVariance(t, WED).progressPct).toBe(100);
    expect(getForecastDate(t, WED)).toEqual({ kind: "done", date: TUE });
  });
});

describe("margin", () => {
  it("is not lowered by days that were placed again", () => {
    // 8h planned, 5h worked, the missing 3h placed again.
    const t = task({
      estimatedHours: 8,
      placements: [
        { memberId: "a", date: MON, hours: 8, actualHours: 5 },
        { memberId: "a", date: TUE, hours: 3, actualHours: 3 },
      ],
      workStatus: "done",
    });
    const f = getProjectFinance([t], members, { ...project, budgetJpy: 50000 }, WED);
    expect([f.cost, f.forecastCost, f.margin, f.breakEven]).toEqual([55000, 40000, 10000, true]);
  });
});

describe("edge cases", () => {
  it("shows no value instead of 0 when nothing is recorded", () => {
    const v = getTaskVariance(task({ estimatedHours: 0 }), WED);
    expect(v.consumedPct).toBeUndefined();
    expect(v.consumedDiff).toBeUndefined();
  });
  it("tells 0h recorded from unrecorded", () => {
    const t = task({
      placements: [
        { memberId: "a", date: MON, hours: 8, actualHours: 0 },
        { memberId: "a", date: TUE, hours: 8 },
      ],
    });
    const v = getTaskVariance(t, WED);
    expect(v.consumedDiff).toBe(-8);
    expect(v.unrecordedCount).toBe(1);
  });
  it("counts unplanned work only", () => {
    const t = task({ placements: [{ memberId: "a", date: MON, hours: 0, actualHours: 3 }] });
    const v = getTaskVariance(t, WED);
    expect([v.planned, v.actual, v.consumedDiff]).toEqual([0, 3, 3]);
  });
  it("weights project progress by estimate, counting unset as 0", () => {
    const sum = sumVariance([
      getTaskVariance(task({ estimatedHours: 30, progressPct: 50 }), WED),
      getTaskVariance(task({ id: "t2", estimatedHours: 10 }), WED),
    ]);
    expect(sum.progressPct).toBeCloseTo(37.5);
    expect(sum.progressMissing).toBe(1);
  });
  it("sums nothing to zero", () => {
    const sum = sumVariance([]);
    expect([sum.estimated, sum.actual, sum.forecast]).toEqual([0, 0, 0]);
    expect(sum.progressPct).toBeUndefined();
  });
  it("does not price members without a rate", () => {
    const t = task({ placements: examplePlacements() });
    const f = getProjectFinance([t], [member("a")], project, WED);
    expect([f.cost, f.actualCost, f.forecastCost]).toEqual([0, 0, 0]);
  });
});
