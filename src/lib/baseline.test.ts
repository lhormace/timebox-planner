import { describe, expect, it } from "vitest";
import { compareBaseline, createBaseline } from "@/lib/baseline";
import { buildTrend, recordHistory } from "@/lib/history";
import { countWorkingDays } from "@/lib/workingDays";
import { examplePlacements, FRI, member, MON, task, TUE, WED } from "@/lib/testFixtures";

const members = [member("a", 40000)];
const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const NEXT_MON = "2026-03-09";
const planned = task({ placements: examplePlacements().map(({ memberId, date, hours }) => ({ memberId, date, hours })) });
const input = { tasks: [planned], members, projectId: "p1", existing: [], today: MON };

describe("baseline", () => {
  const made = createBaseline(input);
  if (!made.ok) throw new Error(made.message);

  it("BSL-01 matches the worked example of the design 2.7", () => {
    const later = {
      ...planned,
      estimatedHours: 48,
      placements: [...planned.placements, { memberId: "a", date: NEXT_MON, hours: 8 }],
    };
    expect(compareBaseline(made.value, [later], members, settings, MON)).toMatchObject({
      estimatedDiff: 8,
      finishShiftDays: 1,
      forecastDiff: 8,
      costDiff: 40000,
    });
  });
  it("BSL-02 lists added and removed tasks", () => {
    const diff = compareBaseline(made.value, [task({ id: "t2" })], members, settings, MON);
    expect(diff.added).toEqual(["t2"]);
    expect(diff.removed).toEqual([{ taskId: "t1", title: "設計" }]);
    expect(diff.finishShiftDays).toBeUndefined();
  });
  it("BSL-03 needs a task, and a reason from the second one", () => {
    expect(createBaseline({ ...input, tasks: [] }).ok).toBe(false);
    expect(createBaseline({ ...input, existing: [made.value] }).ok).toBe(false);
    const second = createBaseline({ ...input, existing: [made.value], reason: "仕様変更" });
    expect(second.ok && second.value.name).toBe("変更計画 1");
  });
  it("CAL-01 counts working days in both directions", () => {
    expect(countWorkingDays(FRI, NEXT_MON, settings)).toBe(1);
    expect(countWorkingDays(NEXT_MON, FRI, settings)).toBe(-1);
  });
});

describe("history", () => {
  it("HIS-01 keeps one entry a day and ignores untracked changes", () => {
    const first = recordHistory([], undefined, planned, MON);
    expect(recordHistory(first, planned, { ...planned, title: "x" }, TUE)).toBe(first);
    const changed = recordHistory(first, planned, { ...planned, progressPct: 10 }, MON);
    expect(changed).toEqual([expect.objectContaining({ date: MON, progressPct: 10 })]);
  });
  it("HIS-02 matches the worked example of the design 2.8", () => {
    const t = task({ placements: examplePlacements() });
    const history = [
      { taskId: "t1", date: MON, progressPct: 20, estimatedHours: 40, deadline: FRI },
      { taskId: "t1", date: TUE, progressPct: 40, estimatedHours: 40, deadline: FRI },
    ];
    const at = (date: string) => buildTrend([t], history, "p1", settings, date).at(-1);
    expect(at(MON)).toMatchObject({ consumedPct: 25, forecast: 50 });
    expect(at(TUE)).toMatchObject({ consumedPct: 47.5, forecast: 47.5 });
  });
  it("HIS-03 has a point at the end of each past week", () => {
    const history = [{ taskId: "t1", date: MON, estimatedHours: 40, deadline: FRI }];
    const points = buildTrend([planned], history, "p1", settings, "2026-03-11");
    expect(points.map((p) => p.date)).toEqual([FRI, "2026-03-11"]);
    expect(buildTrend([planned], [], "p1", settings, WED)).toEqual([]);
  });
});
