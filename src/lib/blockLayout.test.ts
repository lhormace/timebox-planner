import { describe, expect, it } from "vitest";
import { layoutBlock, layoutRow } from "@/lib/blockLayout";
import { MON } from "@/lib/testFixtures";

const day = (hours: number, actualHours?: number) => ({
  memberId: "a",
  date: MON,
  hours,
  actualHours,
});

describe("layoutBlock", () => {
  it.each([
    [day(8), "planned", "8h", 112],
    [day(8, 5), "under", "5/8h", 112],
    [day(8, 0), "under", "0/8h", 112],
    [day(8, 8), "exact", "8/8h", 112],
    [day(8, 10), "over", "10/8h +2", 140],
    [day(0, 3), "unplanned", "予定外 3h", 42],
  ])("%o", (placement, state, label, heightPx) => {
    expect(layoutBlock(placement)).toMatchObject({ state, label, heightPx });
  });
  it("grows a row beyond 8h", () => {
    expect(layoutRow([[day(8, 10)], [day(8), day(4)]]).heightPx).toBe(168);
    expect(layoutRow([[]])).toEqual({ heightPx: 112, capacityLinePx: 112 });
  });
});
