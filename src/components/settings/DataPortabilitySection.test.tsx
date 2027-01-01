// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { encryptFile } from "@/lib/fileCrypto";
import { DataPortabilitySection } from "@/components/settings/DataPortabilitySection";
import { seed, storedTask } from "@/test/seed";

const data = {
  members: [],
  projects: [{ id: "p1", name: "P" }],
  tasks: [{ id: "new", title: "読込", projectId: "p1", deadline: "2026-03-06", estimatedHours: 1 }],
  settings: {},
};
const load = (content: string, size?: number) => {
  seed();
  const { container } = render(<DataPortabilitySection />);
  const file = new File([content], "data.json", { type: "application/json" });
  if (size) Object.defineProperty(file, "size", { value: size });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
};

describe("DataPortabilitySection", () => {
  it("UI-20 replaces the data after confirming", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    load(JSON.stringify(data));
    await waitFor(() => expect(storedTask().id).toBe("new"));
  });
  it("UI-21 keeps the data when the answer is no", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    load(JSON.stringify(data));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(storedTask().id).toBe("t1");
  });
  it("UI-22 shows why a file can't be read", async () => {
    load("{oops");
    expect(await screen.findByText("JSONとして読み込めませんでした")).toBeInTheDocument();
    expect(storedTask().id).toBe("t1");
  });
  it("UI-23 refuses a file over 14MB without reading it", async () => {
    load("{}", 14 * 1024 * 1024 + 1);
    expect(await screen.findByText("ファイルが大きすぎます（14MBまで）")).toBeInTheDocument();
  });
  it("UI-24 asks for the password of an encrypted file, then reads it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    load(await encryptFile(JSON.stringify(data), "test-pass-1"));
    fireEvent.change(await screen.findByLabelText("開くファイルのパスワード"), { target: { value: "test-pass-1" } });
    fireEvent.click(screen.getByText("開く"));
    await waitFor(() => expect(storedTask().id).toBe("new"), { timeout: 5000 });
  }, 20_000);
  it("UI-25 can't save until the password is typed twice", () => {
    render(<DataPortabilitySection />);
    const save = screen.getByText("保存").closest("button")!;
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("保存するファイルのパスワード"), { target: { value: "test-pass-1" } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("パスワードの確認"), { target: { value: "test-pass-1" } });
    expect(save).toBeEnabled();
  });
});
