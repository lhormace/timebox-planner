// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConsumptionPanel } from "@/components/timeline/ConsumptionPanel";
import { task } from "@/lib/testFixtures";
import { usePlannerStore } from "@/store/usePlannerStore";

afterEach(() => {
  cleanup();
  usePlannerStore.getState().resetAll();
});

const placed = (id: string) =>
  task({ id, title: id, estimatedHours: 4, placements: [{ memberId: "a", date: "2000-01-03", hours: 4, actualHours: 6 }] });

describe("消化状況の一覧", () => {
  it("CNS-04 超過を言葉で示し、行を押すと配置管理を開く。6件目からは「すべて表示」で出す", () => {
    usePlannerStore.setState({ tasks: ["t1", "t2", "t3", "t4", "t5", "t6"].map(placed) });
    const open = vi.fn();
    render(<ConsumptionPanel onTaskClick={open} />);
    expect(screen.getAllByText("▲ 超過 2h")).toHaveLength(5);
    fireEvent.click(screen.getByText("すべて表示（6件）"));
    expect(screen.getAllByText("▲ 超過 2h")).toHaveLength(6);
    fireEvent.click(screen.getByText("t6"));
    expect(open).toHaveBeenCalledWith("t6");
  });
});
