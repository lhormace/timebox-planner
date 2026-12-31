import { afterEach, beforeEach, vi } from "vitest";

// Node 25 has its own half-working localStorage that hides the DOM's one, and
// Node 20 has none, so screen tests get the same in-memory one everywhere.
class MemoryStorage {
  private items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, String(value));
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  clear() {
    this.items.clear();
  }
}

if (typeof document !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup } = await import("@testing-library/react");
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  beforeEach(() => {
    storage.clear();
    // Not provided by the DOM library; a test that expects a question overrides it.
    window.confirm = () => false;
  });
  afterEach(cleanup);
}

afterEach(() => {
  vi.restoreAllMocks();
});
