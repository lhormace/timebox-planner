import { describe, expect, it } from "vitest";
import { planHandover, planMovePlacement } from "@/lib/handover";
import { getProjectFinance } from "@/lib/projectFinance";
import { getTaskVariance } from "@/lib/variance";
import { examplePlacements, member, MON, task, THU, TUE, WED } from "@/lib/testFixtures";
import { Task } from "@/types";

const members = [member("a", 40000), member("b", 48000)];
const example = task({ placements: examplePlacements(), progressPct: 40 });
const input = { taskId: "t1", fromId: "a", toId: "b", startDate: WED, splitPartial: true };

const run = (t: Task, patch: Partial<typeof input> = {}, others: Task[] = []) => {
  const result = planHandover([t, ...others], members, { ...input, ...patch });
  if (!result.ok) throw new Error(result.message);
  return result.value;
};
const hoursOf = (t: Task, id: string) =>
  t.placements.filter((p) => p.memberId === id).reduce((s, p) => s + p.hours, 0);

describe("handover", () => {
  it("matches the worked example of the design 2.6", () => {
    const { task: after } = run(example);
    expect([hoursOf(after, "a"), hoursOf(after, "b")]).toEqual([16, 24]);
    const [before, now] = [example, after].map((t) => getTaskVariance(t, WED));
    expect([now.planned, now.actual, now.forecast]).toEqual([
      before.planned,
      before.actual,
      before.forecast,
    ]);
    const project = { id: "p1", name: "P", color: "#000000" };
    const f = getProjectFinance([after], members, project, WED);
    expect([f.cost, f.actualCost, f.forecastCost]).toEqual([224000, 95000, 266000]);
  });
  const partial = task({ placements: [{ memberId: "a", date: WED, hours: 8, actualHours: 3 }] });
  it("splits a partly worked day, or leaves it", () => {
    expect(run(partial).task.placements).toEqual([
      { memberId: "a", date: WED, hours: 3, actualHours: 3 },
      { memberId: "b", date: WED, hours: 5 },
    ]);
    const kept = run(partial, { splitPartial: false }).task;
    expect(kept.placements).toEqual(partial.placements);
    expect(kept.memberIds).toEqual(["a", "b"]);
  });
  it("drops a row with 0h worked", () => {
    const t = task({ placements: [{ memberId: "a", date: WED, hours: 8, actualHours: 0 }] });
    expect(run(t).task.placements).toEqual([{ memberId: "b", date: WED, hours: 8 }]);
    expect(run(t).task.memberIds).toEqual(["b"]);
  });
  it("adds to the new member's day and warns over 8h", () => {
    const t = task({
      placements: [
        { memberId: "a", date: THU, hours: 8 },
        { memberId: "b", date: THU, hours: 2, actualHours: 1 },
      ],
    });
    const plan = run(t);
    expect(plan.task.placements).toEqual([{ memberId: "b", date: THU, hours: 10, actualHours: 1 }]);
    expect(plan.overloaded).toEqual([{ date: THU, hours: 10 }]);
  });
  it("refuses what the design forbids", () => {
    const over = task({
      placements: [
        { memberId: "a", date: THU, hours: 20 },
        { memberId: "b", date: THU, hours: 8 },
      ],
    });
    const refused = (t: Task, list = members, patch = {}) =>
      !planHandover([t], list, { ...input, ...patch }).ok;
    expect(refused(over)).toBe(true);
    expect(refused(task({ workStatus: "done" }))).toBe(true);
    expect(refused(task(), [members[0], { ...members[1], archivedAt: MON }])).toBe(true);
    expect(refused(task(), members, { toId: "a" })).toBe(true);
  });
  it("changes only the assignee when there is nothing to move", () => {
    expect(run(task()).task.memberIds).toEqual(["b"]);
  });
});

describe("correcting who did a day", () => {
  it("moves plan and actual together", () => {
    const result = planMovePlacement([example], members, {
      taskId: "t1",
      date: TUE,
      fromId: "a",
      toId: "b",
    });
    expect(result.ok && result.value.placements.find((p) => p.memberId === "b")).toEqual({
      memberId: "b",
      date: TUE,
      hours: 8,
      actualHours: 9,
    });
  });
});
