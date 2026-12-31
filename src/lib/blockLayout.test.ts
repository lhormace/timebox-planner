import { describe, expect, it, vi } from "vitest";
import { layoutBlock, layoutRow } from "@/lib/blockLayout";
import {
  randomTaskColor,
  randomTaskTexture,
  TASK_COLOR_PALETTE,
  TASK_TEXTURES,
  taskBlockStyle,
} from "@/lib/taskStyle";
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
  ])("LAY-01 %o", (placement, state, label, heightPx) => {
    expect(layoutBlock(placement)).toMatchObject({ state, label, heightPx });
  });
  it("LAY-02 grows a row beyond 8h", () => {
    expect(layoutRow([[day(8, 10)], [day(8), day(4)]]).heightPx).toBe(168);
    expect(layoutRow([[]])).toEqual({ heightPx: 112, capacityLinesPx: [112] });
    expect(layoutRow([[], []], [3, 10])).toEqual({ heightPx: 140, capacityLinesPx: [42, 140] });
  });
});

describe("block style", () => {
  it.each([
    ["none", undefined, undefined],
    ["stripes", "repeating-linear-gradient", undefined],
    ["dots", "radial-gradient", "6px 6px"],
    ["grid", "linear-gradient", "6px 6px"],
  ] as const)("LAY-03 draws the texture %s", (texture, image, size) => {
    const style = taskBlockStyle("#000000", texture);
    expect(style.backgroundColor).toBe("#000000");
    expect(String(style.backgroundImage).split("(")[0]).toBe(String(image));
    expect(style.backgroundSize).toBe(size);
  });
  it("LAY-04 picks colours and textures from the list", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    expect(TASK_COLOR_PALETTE).toContain(randomTaskColor());
    expect(TASK_TEXTURES.map((t) => t.value)).toContain(randomTaskTexture());
  });
});
