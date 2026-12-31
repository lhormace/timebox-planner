// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProgressControl } from "@/components/task/ProgressControl";
import { examplePlacements, WED } from "@/lib/testFixtures";
import { seed, storedTask } from "@/test/seed";
import { usePlannerStore } from "@/store/usePlannerStore";

function Screen() {
  const task = usePlannerStore((s) => s.tasks[0]);
  return <ProgressControl task={task} today={WED} />;
}
const open = (patch = {}) => {
  seed(patch);
  render(<Screen />);
  return userEvent.setup();
};
const input = () => screen.getByRole("spinbutton", { name: "進捗率" });
const button = (name: string) => screen.getByRole("button", { name });

describe("ProgressControl", () => {
  it("UI-01 saves a progress value on leaving the field", async () => {
    const user = open();
    await user.type(input(), "40");
    await user.tab();
    expect(storedTask().progressPct).toBe(40);
  });
  it("UI-02 refuses 101 and puts the old value back", async () => {
    const user = open({ progressPct: 40 });
    await user.clear(input());
    await user.type(input(), "101");
    await user.tab();
    expect(screen.getByText("進捗率は0〜100の整数で入力してください")).toBeInTheDocument();
    expect(input()).toHaveValue(40);
    expect(storedTask().progressPct).toBe(40);
  });
  it("UI-03 asks before dropping the rest of the plan", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = open({ placements: examplePlacements() });
    await user.click(button("完了にする"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("2件（16h）"));
    expect(storedTask().workStatus).toBe("done");
    expect(storedTask().placements).toHaveLength(3);
  });
  it("UI-04 keeps the plan when the answer is no", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = open({ placements: examplePlacements() });
    await user.click(button("完了にする"));
    expect(storedTask().workStatus).toBe("done");
    expect(storedTask().placements).toHaveLength(5);
  });
  it("UI-05 reopens a finished task", async () => {
    const user = open({ workStatus: "done", placements: examplePlacements() });
    expect(input()).toBeDisabled();
    await user.click(button("未完了に戻す"));
    expect(storedTask().workStatus).toBe("doing");
  });
});
