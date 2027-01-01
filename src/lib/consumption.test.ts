import { describe, expect, it } from "vitest";
import { getConsumption, listConsumption } from "@/lib/consumption";
import { FRI, MON, task, TUE, WED } from "@/lib/testFixtures";

const on = (date: string, hours: number, actualHours?: number) => ({ memberId: "a", date, hours, actualHours });

describe("消化状況の判定", () => {
  it.each([
    ["over", 2, { estimatedHours: 8, placements: [on(MON, 8, 10)] }],
    ["unrecorded", 1, { placements: [on(MON, 8, 8), on(TUE, 8)] }],
    ["behind", 3, { placements: [on(MON, 8, 5)] }],
    ["slow", 0, { progressPct: 10, placements: [on(MON, 20, 20)] }],
    ["ok", 0, { placements: [on(MON, 8, 8)] }],
    ["upcoming", 0, { placements: [on(FRI, 8)] }],
  ] as const)("CNS-01 %s", (status, amount, patch) => {
    expect(getConsumption(task({ ...patch, placements: [...patch.placements] }), WED)).toMatchObject({ status, amount });
  });

  it("CNS-02 今日までの予定は、今日を含み、先の日は実績のあるものだけ数える", () => {
    const c = getConsumption(task({ placements: [on(MON, 8, 8), on(WED, 4, 2), on(FRI, 8)] }), WED);
    expect(c.plannedToDate).toBe(12);
    // Two people planned for today, only one of them has recorded.
    const today = getConsumption(task({ placements: [on(WED, 8, 3), { memberId: "b", date: WED, hours: 8 }] }), WED);
    expect(today).toMatchObject({ plannedToDate: 16, status: "behind", amount: 13 });
  });

  it("CNS-03 注意の要る順に並べ、協力会社・未配置・超過のない完了は出さない", () => {
    const rows = listConsumption(
      [
        task({ id: "ok", placements: [on(MON, 8, 8)] }),
        task({ id: "over", estimatedHours: 4, workStatus: "done", placements: [on(MON, 4, 6)] }),
        task({ id: "done", workStatus: "done", placements: [on(MON, 8, 8)] }),
        task({ id: "partner", kind: "partner", placements: [on(MON, 8)] }),
        task({ id: "none" }),
      ],
      WED
    );
    expect(rows.map((r) => r.task.id)).toEqual(["over", "ok"]);
  });
});
