// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DependencyEditor } from "@/components/task/DependencyEditor";
import { task } from "@/lib/testFixtures";
import { usePlannerStore } from "@/store/usePlannerStore";
import { seed } from "@/test/seed";

const open = () => {
  seed();
  usePlannerStore.setState({ tasks: [task(), task({ id: "t2", title: "試験" })] });
  render(<DependencyEditor task={usePlannerStore.getState().tasks[0]} />);
  return userEvent.setup();
};
const links = () => usePlannerStore.getState().dependencies;

describe("DependencyEditor", () => {
  it("UI-31 adds a successor, changes the gap and removes it", async () => {
    const user = open();
    await user.selectOptions(screen.getByRole("combobox", { name: "追加する後続タスク" }), "t2");
    await user.click(screen.getAllByRole("button", { name: "追加" })[1]);
    expect(links()).toEqual([{ predecessorId: "t1", successorId: "t2", lagDays: 0 }]);
    const gap = screen.getByRole("spinbutton", { name: /間隔/ });
    fireEvent.blur(gap, { target: { value: "3" } });
    expect(links()[0].lagDays).toBe(3);
    await user.click(screen.getByRole("button", { name: /関係を削除/ }));
    expect(links()).toEqual([]);
  });
  it("UI-32 narrows the choices by searching", async () => {
    const user = open();
    await user.type(screen.getByRole("textbox", { name: "先行タスクを検索" }), "zzz");
    expect(screen.getByRole("combobox", { name: "追加する先行タスク" })).toHaveTextContent("0件");
  });
});
