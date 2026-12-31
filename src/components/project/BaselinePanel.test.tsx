// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BaselinePanel } from "@/components/project/BaselinePanel";
import { examplePlacements, WED } from "@/lib/testFixtures";
import { usePlannerStore } from "@/store/usePlannerStore";
import { seed } from "@/test/seed";

const open = () => {
  seed({ placements: examplePlacements() });
  render(<BaselinePanel projectId="p1" today={WED} />);
  return userEvent.setup();
};
const save = () => screen.getByRole("button", { name: "計画を確定" });
const count = () => usePlannerStore.getState().baselines.length;

describe("BaselinePanel", () => {
  it("UI-24 freezes a plan, then needs a reason for the next", async () => {
    const user = open();
    await user.click(save());
    expect(screen.getByRole("combobox", { name: "比べる計画" })).toHaveTextContent("当初計画");
    await user.click(save());
    expect(screen.getByText("変更の理由を入力してください")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "変更の理由" }), "仕様変更");
    await user.click(save());
    expect(count()).toBe(2);
  });
  it("UI-25 deletes a plan only after confirming", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = open();
    await user.click(save());
    const remove = () => user.click(screen.getByRole("button", { name: "削除" }));
    await remove();
    expect(count()).toBe(1);
    await remove();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(count()).toBe(0);
  });
});
