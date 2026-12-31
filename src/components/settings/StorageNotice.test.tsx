// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StorageNotice } from "@/components/settings/StorageNotice";
import { BACKUP_KEY, plannerStorage } from "@/lib/storage";

beforeEach(() => localStorage.clear());

describe("StorageNotice", () => {
  it("UI-17 shows nothing when all is well", () => {
    render(<StorageNotice />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("UI-18 says the old data is kept, and can be closed", async () => {
    localStorage.setItem(BACKUP_KEY, "{}");
    render(<StorageNotice />);
    expect(screen.getByRole("alert")).toHaveTextContent("元のデータは消していません");
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("UI-19 warns when saving fails", async () => {
    render(<StorageNotice />);
    const set = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await act(async () => plannerStorage!.setItem("k", { state: {}, version: 1 }));
    expect(screen.getByRole("alert")).toHaveTextContent("保存できませんでした");
    set.mockRestore();
  });
});
