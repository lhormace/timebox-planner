// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActualEntryForm } from "@/components/task/ActualEntryForm";
import { WED } from "@/lib/testFixtures";
import { seed, storedTask } from "@/test/seed";
import { usePlannerStore } from "@/store/usePlannerStore";

function Screen() {
  const task = usePlannerStore((s) => s.tasks[0]);
  return <ActualEntryForm task={task} today={WED} />;
}
const open = (patch = {}) => {
  seed(patch);
  render(<Screen />);
  return userEvent.setup();
};
const hours = () => screen.getByRole("spinbutton", { name: "実績の時間" });
const record = () => screen.getByRole("button", { name: "記録" });

describe("ActualEntryForm", () => {
  it("UI-06 records today's work, even on a day with nothing planned", async () => {
    const user = open();
    expect(record()).toBeDisabled();
    await user.type(hours(), "3");
    await user.click(record());
    expect(storedTask().placements).toEqual([{ memberId: "a", date: WED, hours: 0, actualHours: 3 }]);
    expect(hours()).toHaveValue(null);
  });
  it("UI-07 shows why a future day is refused", async () => {
    const user = open();
    fireEvent.change(screen.getByLabelText("実績の日付"), { target: { value: "2026-03-05" } });
    await user.type(hours(), "3");
    await user.click(record());
    expect(screen.getByText("未来の日の実績は入力できません")).toBeInTheDocument();
    expect(storedTask().placements).toEqual([]);
  });
  it("UI-08 asks before replacing a recorded value", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = open({ placements: [{ memberId: "a", date: WED, hours: 8, actualHours: 5 }] });
    await user.type(hours(), "6");
    await user.click(record());
    expect(confirm).toHaveBeenCalled();
    expect(storedTask().placements[0].actualHours).toBe(5);
  });
});
