import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { examplePlacements, member, MON, task, TUE, WED, FRI } from "@/lib/testFixtures";

const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
});

let store: typeof import("@/store/usePlannerStore").usePlannerStore;
beforeAll(async () => {
  store = (await import("@/store/usePlannerStore")).usePlannerStore;
});
beforeEach(() => {
  memory.clear();
  store.getState().resetAll();
  store.setState({ members: [member("a"), member("b")], tasks: [task()] });
});
const first = () => store.getState().tasks[0];

describe("actual hours", () => {
  it("survive when the day is dragged over again", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    store.getState().addPlacement("t1", { memberId: "a", date: MON, hours: 4 });
    expect(first().placements.find((p) => p.date === MON)).toEqual({
      memberId: "a",
      date: MON,
      hours: 4,
      actualHours: 10,
    });
  });
  it("add an unplanned day, which goes away when cleared", () => {
    expect(store.getState().recordActual("t1", "b", TUE, 3, WED).ok).toBe(true);
    expect(first().placements).toEqual([{ memberId: "b", date: TUE, hours: 0, actualHours: 3 }]);
    expect(first().memberIds).toEqual(["a", "b"]);
    expect(first().workStatus).toBe("doing");
    store.getState().clearActual("t1", "b", TUE);
    expect(first().placements).toEqual([]);
  });
  it("are not changed by a rejected value", () => {
    expect(store.getState().recordActual("t1", "a", FRI, 3, WED).ok).toBe(false);
    expect(first().placements).toEqual([]);
  });
});

describe("status and deletion", () => {
  it("sets and clears the completion date", () => {
    store.getState().setWorkStatus("t1", "done", WED);
    expect(first().completedOn).toBe(WED);
    store.getState().setWorkStatus("t1", "todo", WED);
    expect(first().completedOn).toBeUndefined();
  });
  it("can drop the rest of the plan when done early", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    store.getState().setWorkStatus("t1", "done", WED, { removeLeftover: true });
    expect(first().placements.map((p) => p.date)).toEqual([MON, TUE, WED]);
  });
  it("deletes a project's tasks with it", () => {
    store.getState().removeProject("p1");
    expect(store.getState().tasks).toEqual([]);
  });
  it("archives a member who has placements", () => {
    store.getState().addPlacement("t1", { memberId: "a", date: MON, hours: 8 });
    store.getState().removeMember("a");
    expect(store.getState().members.find((m) => m.id === "a")?.archivedAt).toBeDefined();
  });
  it("removes a member without placements, also from tasks", () => {
    store.getState().removeMember("a");
    expect(store.getState().members.map((m) => m.id)).toEqual(["b"]);
    expect(first().memberIds).toEqual([]);
  });
});

describe("saved data from before versioning", () => {
  const load = async (tasks: object[]) => {
    const state = { members: [], projects: [], tasks, settings: {} };
    const original = JSON.stringify({ state, version: 0 });
    memory.set("timebox-planner", original);
    await store.persist.rehydrate();
    return original;
  };
  it("is converted", async () => {
    await load([{ id: "t9", title: "x", deadline: MON, estimatedHours: 1, placements: [] }]);
    expect(first().workStatus).toBe("todo");
    expect(memory.has("timebox-planner-backup-v0")).toBe(false);
  });
  it("is kept aside when it can't be converted", async () => {
    const original = await load([{ id: "t9", title: "x", deadline: "bad" }]);
    expect(memory.get("timebox-planner-backup-v0")).toBe(original);
  });
});
