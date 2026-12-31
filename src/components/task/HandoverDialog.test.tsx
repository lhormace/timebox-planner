// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HandoverDialog } from "@/components/task/HandoverDialog";
import { examplePlacements, WED } from "@/lib/testFixtures";
import { seed, storedTask } from "@/test/seed";

const onClose = vi.fn();
const open = () => {
  onClose.mockClear();
  seed({ placements: examplePlacements() });
  render(<HandoverDialog task={storedTask()} today={WED} onClose={onClose} />);
  return userEvent.setup();
};
const run = () => screen.getByRole("button", { name: "引き継ぐ" });

describe("HandoverDialog", () => {
  it("UI-16 previews the days before moving them", async () => {
    const user = open();
    expect(run()).toBeDisabled();
    await user.selectOptions(screen.getByRole("combobox", { name: "新しい担当者" }), "b");
    expect(screen.getByText("移る予定（3日）")).toBeInTheDocument();
    expect(storedTask().placements.every((p) => p.memberId === "a")).toBe(true);
    await user.click(run());
    expect(storedTask().placements.filter((p) => p.memberId === "b")).toHaveLength(3);
    expect(onClose).toHaveBeenCalled();
  });
});
