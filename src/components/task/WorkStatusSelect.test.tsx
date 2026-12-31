// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkStatusSelect } from "@/components/task/WorkStatusSelect";
import { examplePlacements, WED } from "@/lib/testFixtures";
import { usePlannerStore } from "@/store/usePlannerStore";
import { seed, storedTask } from "@/test/seed";

function Screen() {
  const task = usePlannerStore((s) => s.tasks[0]);
  return <WorkStatusSelect task={task} today={WED} />;
}
const open = (patch = {}) => {
  seed(patch);
  render(<Screen />);
  return userEvent.setup();
};
const select = () => screen.getByRole("combobox", { name: "設計のステータス" });

describe("WorkStatusSelect", () => {
  it("UI-28 offers the three statuses and saves the choice", async () => {
    const user = open();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["未着手", "処理中", "完了"]);
    expect(select()).toHaveValue("todo");
    await user.selectOptions(select(), "doing");
    expect(storedTask().workStatus).toBe("doing");
  });
  it("UI-29 asks about leftover days when finishing, and reopens", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = open({ placements: examplePlacements() });
    await user.selectOptions(select(), "done");
    expect(confirm).toHaveBeenCalled();
    expect(storedTask()).toMatchObject({ workStatus: "done", completedOn: WED });
    expect(storedTask().placements).toHaveLength(3);
    await user.selectOptions(select(), "todo");
    expect(storedTask().completedOn).toBeUndefined();
  });
  it.each(["review", "on_hold"] as const)("UI-30 shows %s as in progress", (workStatus) => {
    open({ workStatus });
    expect(select()).toHaveValue("doing");
  });
});
