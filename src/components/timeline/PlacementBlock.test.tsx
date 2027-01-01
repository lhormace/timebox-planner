// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { PlacementBlock } from "@/components/timeline/PlacementBlock";
import { layoutBlock } from "@/lib/blockLayout";
import { MON } from "@/lib/testFixtures";

const draw = (hours: number, actualHours?: number) =>
  render(
    <PlacementBlock
      layout={layoutBlock({ memberId: "a", date: MON, hours, actualHours })}
      color="#000000"
      texture="none"
      projectName="P"
      taskTitle="設計"
      title="t"
      onMouseDown={vi.fn()}
      onClick={vi.fn()}
    />
  ).container;

describe("PlacementBlock", () => {
  it.each([
    [8, undefined, "8h"],
    [8, 5, "5/8h"],
    [8, 10, "10/8h +2"],
    [0, 3, "予定外 3h"],
  ])("UI-26 labels plan %sh and actual %s", (hours, actual, label) => {
    expect(draw(hours, actual)).toHaveTextContent(label);
  });
  it("UI-27 draws nothing for an empty day, and no text when too small", () => {
    expect(draw(0, 0)).toBeEmptyDOMElement();
    expect(draw(1).textContent).toBe("");
  });
  it("UI-55 marks a past plan without an actual, and not a future one", () => {
    const block = (pending: "future" | "unrecorded") =>
      render(
        <PlacementBlock
          layout={layoutBlock({ memberId: "a", date: MON, hours: 8 })}
          color="#000000" texture="none" projectName="P" taskTitle="設計" title="t"
          pending={pending} onMouseDown={vi.fn()} onClick={vi.fn()}
        />
      ).container;
    expect(block("unrecorded")).toHaveTextContent("✎");
    expect(block("future")).not.toHaveTextContent("✎");
  });
});
