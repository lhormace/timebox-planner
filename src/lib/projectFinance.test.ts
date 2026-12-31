import { describe, expect, it } from "vitest";
import {
  getActualCost,
  getForecastCost,
  getMemberVariance,
  getPlacementRate,
  getProjectCost,
  getProjectFinance,
  getProjectMemberBreakdown,
  hasUnratedAssignee,
  isTaskWithinProjectWindow,
} from "@/lib/projectFinance";
import { emptyContracts } from "@/lib/contracts";
import { examplePlacements, FRI, member, MON, task, THU, WED } from "@/lib/testFixtures";

// 40,000 yen a day is 5,000 yen an hour.
const members = [member("a", 40000), member("b")];
const tasks = [task({ placements: examplePlacements() })];
const project = { id: "p1", name: "P", color: "#000000", budgetJpy: 250000, targetMarginRate: 10 };

describe("project money", () => {
  it("FIN-03 prices placed, worked and forecast hours", () => {
    expect(getProjectCost(tasks, members, "p1")).toBe(200000);
    expect(getActualCost(tasks, members, "p1")).toBe(95000);
    // 19h worked + 21h remaining
    expect(getForecastCost(tasks, members, "p1", WED)).toBe(200000);
  });
  it("FIN-04 judges the budget and the target by the forecast", () => {
    expect(getProjectFinance(tasks, members, project, WED)).toMatchObject({
      margin: 50000,
      marginRate: 20,
      breakEven: true,
      meetsTarget: true,
    });
    const short = getProjectFinance(tasks, members, { ...project, budgetJpy: 160000 }, WED);
    expect(short).toMatchObject({ margin: -40000, breakEven: false, meetsTarget: false });
  });
  it("FIN-05 shows no margin without a budget, and no rate for a zero budget", () => {
    const none = getProjectFinance(tasks, members, { ...project, budgetJpy: undefined }, WED);
    expect([none.margin, none.marginRate, none.breakEven]).toEqual([undefined, undefined, undefined]);
    expect(getProjectFinance(tasks, members, { ...project, budgetJpy: 0 }, WED).marginRate).toBeUndefined();
  });
  it("FIN-12 uses the order amount and takes off orders and expenses", () => {
    const contracts = {
      ...emptyContracts(),
      salesContracts: [{ projectId: "p1", clientName: "c", amount: 400000, deliveryDue: FRI }],
      expenses: [
        { id: "e", projectId: "p1", category: "other" as const, title: "x", amount: 100000, date: MON, confirmed: true },
      ],
    };
    expect(getProjectFinance(tasks, members, project, WED, contracts)).toMatchObject({
      basis: "contract",
      revenue: 400000,
      expense: 100000,
      margin: 100000,
      marginRate: 25,
      meetsTarget: true,
    });
  });
  it("FIN-06 prices the remaining hours at the assignees' rate when nothing is placed", () => {
    const idle = [task({ estimatedHours: 8, placements: [] })];
    expect(getForecastCost(idle, members, "p1", WED)).toBe(40000);
    expect(getForecastCost([task({ memberIds: [] })], members, "p1", WED)).toBe(0);
  });
  it("FIN-07 tells when someone has no rate", () => {
    expect(hasUnratedAssignee(tasks, members, "p1")).toBe(false);
    const unrated = [task({ placements: [{ memberId: "b", date: MON, hours: 8 }] })];
    expect(hasUnratedAssignee(unrated, members, "p1")).toBe(true);
  });
  it("FIN-08 gives the placement rate, 0 without an estimate", () => {
    // effective 10 + 9 + 8 + 8 + 8 = 43h of 40h
    expect(getPlacementRate(tasks, "p1")).toBeCloseTo(107.5);
    expect(getPlacementRate([], "p1")).toBe(0);
  });
  it("FIN-09 sums each member's hours and actual cost, largest plan first", () => {
    const two = [
      task({ placements: [{ memberId: "b", date: MON, hours: 2 }] }),
      task({ id: "t2", placements: examplePlacements() }),
    ];
    const rows = getProjectMemberBreakdown(two, members, "p1");
    expect(rows.map((r) => [r.member.id, r.plannedHours, r.actualHours, r.cost])).toEqual([
      ["a", 40, 19, 95000],
      ["b", 2, undefined, 0],
    ]);
  });
  it("FIN-10 compares only recorded days for a member", () => {
    expect(getMemberVariance(tasks, "a")).toEqual({
      plannedHours: 16,
      actualHours: 19,
      variancePct: 18.75,
    });
    expect(getMemberVariance(tasks, "b").variancePct).toBeUndefined();
  });
  it("FIN-11 checks the deadline and finish against the project period", () => {
    const t = task({ deadline: THU, placements: [{ memberId: "a", date: FRI, hours: 8 }] });
    expect(isTaskWithinProjectWindow(t, project)).toBe(true);
    expect(isTaskWithinProjectWindow(t, { ...project, endDate: THU })).toBe(false);
    expect(isTaskWithinProjectWindow(t, { ...project, startDate: FRI })).toBe(false);
    expect(isTaskWithinProjectWindow(t, { ...project, startDate: MON, endDate: FRI })).toBe(true);
  });
});
