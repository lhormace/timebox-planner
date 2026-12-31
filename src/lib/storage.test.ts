import { beforeEach, describe, expect, it, vi } from "vitest";

const memory = new Map<string, string>();
let full = false;
vi.stubGlobal("localStorage", {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error("QuotaExceededError");
    memory.set(k, v);
  },
  removeItem: (k: string) => void memory.delete(k),
});

// The module keeps state, so each case loads a fresh copy.
const load = async () => {
  vi.resetModules();
  return import("@/lib/storage");
};
beforeEach(() => {
  memory.clear();
  full = false;
});

describe("storage", () => {
  it("STG-01 copies the original aside", async () => {
    const s = await load();
    memory.set(s.STORAGE_KEY, "old");
    s.keepBackup();
    expect(memory.get(s.BACKUP_KEY)).toBe("old");
    expect(s.isReadOnly()).toBe(false);
  });
  it("STG-02 stops writing when the copy can't be made", async () => {
    const s = await load();
    memory.set(s.STORAGE_KEY, "old");
    full = true;
    s.keepBackup();
    full = false;
    await s.plannerStorage!.setItem(s.STORAGE_KEY, { state: {}, version: 1 });
    expect(s.isReadOnly()).toBe(true);
    expect(memory.get(s.STORAGE_KEY)).toBe("old");
  });
  it("STG-03 reports a failed save, and its recovery", async () => {
    const s = await load();
    const listener = vi.fn();
    const unsubscribe = s.subscribeSaveFailed(listener);
    const save = () => s.plannerStorage!.setItem("k", { state: {}, version: 1 });
    full = true;
    await save();
    await save();
    expect(s.isSaveFailed()).toBe(true);
    full = false;
    await save();
    expect(s.isSaveFailed()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    full = true;
    await save();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
