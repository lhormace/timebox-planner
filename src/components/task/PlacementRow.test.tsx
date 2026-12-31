// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlacementRow } from "@/components/task/PlacementRow";
import { MON, WED } from "@/lib/testFixtures";
import { seed, storedTask } from "@/test/seed";
import { usePlannerStore } from "@/store/usePlannerStore";

const onError = vi.fn();
function Screen() {
  const task = usePlannerStore((s) => s.tasks[0]);
  return (
    <>
      {task.placements.map((p) => (
        <PlacementRow key={p.memberId + p.date} task={task} placement={p} today={WED} onError={onError} />
      ))}
    </>
  );
}
const open = (placement: { date?: string; hours?: number; actualHours?: number } = {}) => {
  onError.mockClear();
  seed({ placements: [{ memberId: "a", date: MON, hours: 8, ...placement }] });
  render(<Screen />);
  return userEvent.setup();
};
const planned = () => screen.getByRole("spinbutton", { name: /予定時間/ });
const actual = () => screen.getByRole("spinbutton", { name: /実績時間/ });

describe("PlacementRow", () => {
  it("UI-09 marks a past day without an actual", () => {
    open();
    expect(screen.getByText("未入力")).toBeInTheDocument();
  });
  it("UI-10 records and clears the actual", async () => {
    const user = open();
    await user.type(actual(), "10");
    await user.tab();
    expect(storedTask().placements[0].actualHours).toBe(10);
    expect(screen.getByText("+2h")).toBeInTheDocument();
    await user.clear(actual());
    await user.tab();
    expect(storedTask().placements[0]).not.toHaveProperty("actualHours");
  });
  it("UI-11 puts back values that can't be saved", async () => {
    const user = open();
    await user.clear(planned());
    await user.type(planned(), "25");
    await user.tab();
    expect(planned()).toHaveValue(8);
    expect(onError).toHaveBeenLastCalledWith("予定は0より大きく24h以下で入力してください");
    await user.type(actual(), "25");
    await user.tab();
    expect(actual()).toHaveValue(null);
    expect(storedTask().placements[0]).toEqual({ memberId: "a", date: MON, hours: 8 });
  });
  it("UI-12 changes the planned hours", async () => {
    const user = open();
    await user.clear(planned());
    await user.type(planned(), "4");
    await user.tab();
    expect(storedTask().placements[0].hours).toBe(4);
  });
  it("UI-13 can't record an actual on a future day", () => {
    open({ date: "2026-03-05" });
    expect(actual()).toBeDisabled();
  });
  it("UI-14 asks before deleting recorded work", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = open({ actualHours: 8 });
    const remove = () => user.click(screen.getByRole("button", { name: /配置を削除/ }));
    await remove();
    expect(storedTask().placements).toHaveLength(1);
    await remove();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(storedTask().placements).toEqual([]);
  });
  it("UI-15 moves a day to who really did it", async () => {
    const user = open({ actualHours: 8 });
    await user.selectOptions(screen.getByRole("combobox", { name: /担当者/ }), "b");
    expect(storedTask().placements).toEqual([{ memberId: "b", date: MON, hours: 8, actualHours: 8 }]);
  });
});
