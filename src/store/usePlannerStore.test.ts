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
  it("STR-01 survive when the day is dragged over again", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    store.getState().addPlacement("t1", { memberId: "a", date: MON, hours: 4 });
    expect(first().placements.find((p) => p.date === MON)).toEqual({
      memberId: "a",
      date: MON,
      hours: 4,
      actualHours: 10,
    });
  });
  it("STR-02 add an unplanned day, which goes away when cleared", () => {
    expect(store.getState().recordActual("t1", "b", TUE, 3, WED).ok).toBe(true);
    expect(first().placements).toEqual([{ memberId: "b", date: TUE, hours: 0, actualHours: 3 }]);
    expect(first().memberIds).toEqual(["a", "b"]);
    expect(first().workStatus).toBe("doing");
    store.getState().clearActual("t1", "b", TUE);
    expect(first().placements).toEqual([]);
  });
  it("STR-03 are not changed by a rejected value", () => {
    expect(store.getState().recordActual("t1", "a", FRI, 3, WED).ok).toBe(false);
    expect(first().placements).toEqual([]);
  });
});

describe("status and deletion", () => {
  it("STR-04 sets and clears the completion date", () => {
    store.getState().setWorkStatus("t1", "done", WED);
    expect(first().completedOn).toBe(WED);
    store.getState().setWorkStatus("t1", "todo", WED);
    expect(first().completedOn).toBeUndefined();
  });
  it("STR-05 can drop the rest of the plan when done early", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    store.getState().setWorkStatus("t1", "done", WED, { removeLeftover: true });
    expect(first().placements.map((p) => p.date)).toEqual([MON, TUE, WED]);
  });
  it("STR-06 deletes a project's tasks with it", () => {
    store.getState().removeProject("p1");
    expect(store.getState().tasks).toEqual([]);
  });
  it("STR-07 archives a member who has placements", () => {
    store.getState().addPlacement("t1", { memberId: "a", date: MON, hours: 8 });
    store.getState().removeMember("a");
    expect(store.getState().members.find((m) => m.id === "a")?.archivedAt).toBeDefined();
  });
  it("STR-08 removes a member without placements, also from tasks", () => {
    store.getState().removeMember("a");
    expect(store.getState().members.map((m) => m.id)).toEqual(["b"]);
    expect(first().memberIds).toEqual([]);
  });
});

describe("editing", () => {
  const s = () => store.getState();

  it("STR-11 keeps the holiday list sorted and unique", () => {
    s().updateSettings({ holidays: [] });
    s().addHoliday(WED);
    s().addHoliday(MON);
    s().addHoliday(WED);
    expect(s().settings.holidays).toEqual([MON, WED]);
    s().removeHoliday(MON);
    expect(s().settings.holidays).toEqual([WED]);
  });
  it("STR-12 reorders members, skipping archived ones", () => {
    store.setState({ members: [member("a"), { ...member("x"), archivedAt: MON }, member("b")] });
    s().moveMember("b", "up");
    expect(s().members.map((m) => m.id)).toEqual(["b", "x", "a"]);
    s().moveMember("b", "up");
    s().moveMember("nobody", "down");
    expect(s().members.map((m) => m.id)).toEqual(["b", "x", "a"]);
  });
  it("STR-13 adds, changes and removes members, teams and projects", () => {
    s().addMember(member("c"));
    s().updateMember("c", { lastName: "C" });
    s().addTeam({ id: "team", name: "T", color: "#000000" });
    s().updateTeam("team", { name: "U" });
    s().addProject({ id: "p9", name: "P", color: "#000000" });
    s().updateProject("p9", { name: "Q" });
    expect([s().members.at(-1)?.lastName, s().teams[0].name, s().projects.at(-1)?.name]).toEqual([
      "C", "U", "Q",
    ]);
    s().removeTeam("team");
    expect(s().teams).toEqual([]);
  });
  it("STR-14 records history when a task is added or estimated anew, and drops it with the task", () => {
    s().addTask(task({ id: "t2" }));
    s().updateTask("t2", { estimatedHours: 48 });
    s().updateTask("nothing", { estimatedHours: 1 });
    expect(s().taskHistory).toEqual([expect.objectContaining({ taskId: "t2", estimatedHours: 48 })]);
    s().setProgress("t2", 30);
    expect(s().taskHistory[0].progressPct).toBe(30);
    s().removeTask("t2");
    expect(s().taskHistory).toEqual([]);
  });
  it("STR-15 changes planned hours and removes one day", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    s().setPlacementHours("t1", "a", WED, 4);
    s().removePlacement("t1", "a", FRI);
    expect(first().placements.map((p) => p.hours)).toEqual([8, 8, 4, 8]);
    s().clearActual("t1", "a", MON);
    expect(first().placements[0]).toEqual({ memberId: "a", date: MON, hours: 8 });
  });
  it("STR-16 applies a handover only when it is valid", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    const input = { taskId: "t1", fromId: "a", toId: "a", startDate: WED, splitPartial: true };
    expect(s().handOver(input).ok).toBe(false);
    expect(first().memberIds).toEqual(["a"]);
    expect(s().handOver({ ...input, toId: "b" }).ok).toBe(true);
    expect(first().memberIds).toEqual(["a", "b"]);
  });
  it("STR-17 corrects who did a day only when it is valid", () => {
    store.setState({ tasks: [task({ placements: examplePlacements() })] });
    const input = { taskId: "t1", date: MON, fromId: "a", toId: "a" };
    expect(s().movePlacement(input).ok).toBe(false);
    expect(s().movePlacement({ ...input, toId: "b" }).ok).toBe(true);
    expect(first().placements.find((p) => p.date === MON)?.memberId).toBe("b");
  });
  it("STR-18 saves and removes a baseline", () => {
    const saved = s().saveBaseline({ projectId: "p1", today: MON });
    expect(saved.ok).toBe(true);
    expect(s().saveBaseline({ projectId: "p1", today: MON }).ok).toBe(false);
    expect(s().baselines).toHaveLength(1);
    s().removeBaseline(s().baselines[0].id);
    expect(s().baselines).toEqual([]);
  });
  it("STR-19 replaces everything when data is loaded", () => {
    s().saveBaseline({ projectId: "p1", today: MON });
    const { members, projects, settings } = s();
    s().loadData({ members, projects, settings, tasks: [] });
    expect([s().tasks, s().baselines, s().teams]).toEqual([[], [], []]);
  });
});

describe("schedule", () => {
  const s = () => store.getState();
  const two = () => store.setState({ tasks: [task(), task({ id: "t2" })] });

  it("STR-20 adds a link after checking it, and changes its lag", () => {
    two();
    expect(s().addDependency("t1", "t2", 400).ok).toBe(false);
    expect(s().addDependency("t1", "t2", 0).ok).toBe(true);
    expect(s().addDependency("t2", "t1", 0).ok).toBe(false);
    s().updateDependencyLag("t1", "t2", 2);
    s().updateDependencyLag("t1", "t2", -5);
    expect(s().dependencies).toEqual([{ predecessorId: "t1", successorId: "t2", lagDays: 2 }]);
    s().removeDependency("t1", "t2");
    expect(s().dependencies).toEqual([]);
  });
  it("STR-21 drops links with their task, and schedule items with their project", () => {
    two();
    s().addDependency("t1", "t2", 0);
    s().removeTask("t2");
    expect(s().dependencies).toEqual([]);
    s().addPhase({ id: "f", projectId: "p1", name: "f", sortOrder: 1 });
    s().addMilestone({ id: "m", projectId: "p1", name: "m", date: MON, kind: "internal" });
    s().removeProject("p1");
    expect([s().phases, s().milestones]).toEqual([[], []]);
  });
  it("STR-22 edits phases and milestones, and takes a task out when it changes project", () => {
    expect(s().addPhase({ id: "f", projectId: "p1", name: "f", sortOrder: 1 }).ok).toBe(true);
    expect(s().addPhase({ id: "g", projectId: "p1", name: "g", sortOrder: 2, parentId: "x" }).ok).toBe(false);
    s().updatePhase("f", { name: "F" });
    s().updateTask("t1", { phaseId: "f" });
    s().updateTask("t1", { title: "x" });
    expect(first().phaseId).toBe("f");
    s().updateTask("t1", { projectId: "p2" });
    expect(first()).not.toHaveProperty("phaseId");
    s().addMilestone({ id: "m", projectId: "p1", name: "m", date: MON, kind: "internal" });
    s().updateMilestone("m", { completedOn: WED });
    expect(s().milestones[0].completedOn).toBe(WED);
    s().removeMilestone("m");
    s().removePhase("f");
    expect([s().phases, s().milestones]).toEqual([[], []]);
  });
  it("STR-23 converts version 1 data without losing actuals", async () => {
    const state = {
      members: [], projects: [], settings: {},
      tasks: [{ id: "t9", title: "x", deadline: MON, estimatedHours: 1,
        placements: [{ memberId: "a", date: MON, hours: 8, actualHours: 7 }] }],
    };
    memory.set("timebox-planner", JSON.stringify({ state, version: 1 }));
    await store.persist.rehydrate();
    expect(first().placements[0].actualHours).toBe(7);
    expect(s().dependencies).toEqual([]);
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
  it("STR-09 is converted", async () => {
    await load([{ id: "t9", title: "x", deadline: MON, estimatedHours: 1, placements: [] }]);
    expect(first().workStatus).toBe("todo");
    expect(memory.has("timebox-planner-backup-v0")).toBe(false);
  });
  it("STR-10 is kept aside when it can't be converted", async () => {
    const original = await load([{ id: "t9", title: "x", deadline: "bad" }]);
    expect(memory.get("timebox-planner-backup-v0")).toBe(original);
  });
});
