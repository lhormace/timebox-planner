// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CapacityEditor, fromCapacityForm, toCapacityForm } from "@/components/member/CapacityEditor";

describe("CapacityEditor", () => {
  it("UI-33 shows the usable hours and refuses values out of range", () => {
    const { rerender } = render(
      <CapacityEditor form={{ dailyHours: "6", allocationPct: "50", timeOff: [] }} onChange={vi.fn()} />
    );
    expect(screen.getByText("この仕事に使える時間：1日 3h")).toBeInTheDocument();
    rerender(<CapacityEditor form={{ dailyHours: "", allocationPct: "50", timeOff: [] }} onChange={vi.fn()} />);
    expect(screen.getByText(/入力してください/)).toBeInTheDocument();
  });
  it("UI-34 adds time off, and stores nothing for default values", () => {
    const onChange = vi.fn();
    render(<CapacityEditor form={toCapacityForm()} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("休みの日"), { target: { value: "2026-03-02" } });
    fireEvent.click(screen.getByRole("button", { name: "休みを追加" }));
    expect(onChange).toHaveBeenCalledWith({ timeOff: [{ date: "2026-03-02", hours: 8 }] });
    expect(fromCapacityForm(toCapacityForm())).toEqual({
      dailyHours: undefined, allocationPct: undefined, timeOff: undefined,
    });
  });
});
