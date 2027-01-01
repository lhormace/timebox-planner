// @vitest-environment node
// Two people on the same account, each with their own copy of the data.
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { PlannerData } from "@/lib/dataPortability";
import { emptyContracts } from "@/lib/contracts";
import { describeConflict } from "@/lib/repository/describe";
import { createEngine, EngineStatus } from "@/lib/repository/engine";
import { Side } from "@/lib/repository/merge";
import { loadAccount } from "@/lib/repository/sync";
import { backendFor, Database } from "./backend";
import { createDatabase } from "./setup";

let t: Database;
const owner = { id: uuid(), email: "owner@example.test" };
const editor = { id: uuid(), email: "editor@example.test" };
const account = uuid();
const ids = { project: uuid(), member: uuid(), task: uuid() };
const day = "2026-03-02";

async function screen(who: typeof owner) {
  const backend = backendFor(t, who);
  const loaded = await loadAccount(backend, account, who.id);
  let data: PlannerData = loaded.data;
  let status: EngineStatus = { state: "saved", conflicts: [], dropped: 0 };
  let open = false;
  const engine = createEngine({
    backend, accountId: account, userId: who.id, loaded,
    read: () => data,
    write: (next) => (data = next),
    busy: () => open,
    report: (s) => (status = s),
  });
  return {
    get data() { return data; },
    get status() { return status; },
    get task() { return data.tasks.find((x) => x.id === ids.task)!; },
    set formOpen(v: boolean) { open = v; },
    change(patch: Partial<PlannerData>) {
      data = { ...data, ...patch };
      return engine.localChanged();
    },
    edit(patch: object) {
      data = { ...data, tasks: data.tasks.map((x) => (x.id === ids.task ? { ...x, ...patch } : x)) };
      return engine.localChanged();
    },
    hear: () => engine.remoteChanged(),
    retry: () => engine.retry(),
    choose(side: Side) {
      return engine.resolve(new Map(status.conflicts.map((c) => [c.id, side])));
    },
  };
}

beforeAll(async () => {
  t = await createDatabase();
  for (const p of [owner, editor]) await t.db.query("insert into auth.users values ($1, $2)", [p.id, p.email]);
  await t.as(owner, "select create_account($1, '本社')", [account]);
  await t.db.query("insert into account_users values ($1, $2, 'editor', true)", [account, editor.id]);
  const first = await screen(owner);
  await first.change({
    ...emptyContracts(),
    projects: [{ id: ids.project, name: "P", color: "#000000" }],
    members: [{ id: ids.member, lastName: "架空", firstName: "一郎", color: "#111111" }],
    tasks: [{ id: ids.task, projectId: ids.project, title: "設計", estimatedHours: 8, deadline: "2026-03-31", memberIds: [ids.member], placements: [{ memberId: ids.member, date: day, hours: 8 }], workStatus: "todo", priority: "medium", tags: [] }],
  });
  expect(first.status.state).toBe("saved");
}, 60_000);

describe("two people on one account", () => {
  it("SHR-01 shows the other's change, and merges changes to different values", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    await a.edit({ title: "基本設計" });
    await b.hear();
    expect(b.task.title).toBe("基本設計");
    await a.edit({ estimatedHours: 16 });
    // b hasn't heard of it yet: its save is refused, reread and merged.
    await b.edit({ deadline: "2026-04-10" });
    expect(b.status.state).toBe("saved");
    expect(b.task).toMatchObject({ estimatedHours: 16, deadline: "2026-04-10" });
    await a.hear();
    expect(a.task).toMatchObject({ estimatedHours: 16, deadline: "2026-04-10" });
  });
  it("SHR-02 asks when both changed the same value, and saves the choice", async () => {
    for (const side of ["theirs", "mine"] as const) {
      const [a, b] = [await screen(owner), await screen(editor)];
      await a.edit({ title: `A-${side}` });
      await b.edit({ title: `B-${side}` });
      expect(b.status.state).toBe("conflict");
      expect(describeConflict(b.status.conflicts[0], b.status.theirs!)).toMatchObject({ item: "名前", mine: `B-${side}`, theirs: `A-${side}` });
      // Nothing of the later change is on the server until a choice is made.
      expect((await screen(owner)).task.title).toBe(`A-${side}`);
      await b.choose(side);
      const expected = side === "mine" ? "B-mine" : "A-theirs";
      expect(b.status.state).toBe("saved");
      expect([b.task.title, (await screen(owner)).task.title]).toEqual([expected, expected]);
    }
  });
  it("SHR-03 asks when one deletes what the other changed", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    await a.edit({ placements: [{ memberId: ids.member, date: day, hours: 4 }] });
    await b.edit({ placements: [] });
    expect(b.status.conflicts).toMatchObject([{ table: "placements", theirs: { hours: 4 }, mine: undefined }]);
    await b.choose("theirs");
    expect((await screen(owner)).task.placements).toMatchObject([{ hours: 4 }]);
  });
  it("SHR-04 asks when both add the same cell, and for money", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    const add = (s: Awaited<ReturnType<typeof screen>>, hours: number, rate: number) =>
      s.change({
        members: s.data.members.map((m) => ({ ...m, dailyRateJpy: rate })),
        tasks: s.data.tasks.map((x) => ({ ...x, placements: [...x.placements, { memberId: ids.member, date: "2026-03-03", hours }] })),
      });
    await add(a, 2, 50000);
    await add(b, 6, 60000);
    expect(b.status.conflicts.map((c) => c.table).sort()).toEqual(["money", "placements"]);
    await b.choose("mine");
    const now = await screen(owner);
    expect(now.data.members[0].dailyRateJpy).toBe(60000);
    expect(now.task.placements.find((p) => p.date === "2026-03-03")?.hours).toBe(6);
  });
  it("SHR-05 waits to refresh while a form is open, then still merges what it saves", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    b.formOpen = true;
    await a.edit({ description: "相手が追記" });
    await b.hear();
    expect(b.task.description).toBeUndefined();
    await b.edit({ priority: "high" }); // the form is saved
    expect(b.task).toMatchObject({ description: "相手が追記", priority: "high" });
    await a.edit({ tags: ["x"] });
    await b.hear();
    b.formOpen = false;
    await b.retry();
    expect(b.task.tags).toEqual(["x"]);
  });
  it("SHR-06 says so when an addition belongs to something deleted", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    await a.change({ tasks: [] });
    await b.edit({ placements: [...b.task.placements, { memberId: ids.member, date: "2026-03-04", hours: 1 }] });
    expect(b.status.state).toBe("saved");
    expect(b.data.tasks).toEqual([]);
    expect(b.status.dropped).toBeGreaterThan(0);
  });
  it("SHR-07 keeps a member who got recorded work meanwhile", async () => {
    const [a, b] = [await screen(owner), await screen(editor)];
    const task = { id: uuid(), projectId: ids.project, title: "別", estimatedHours: 1, deadline: "2026-03-31", placements: [], memberIds: [], workStatus: "todo" as const, priority: "medium" as const, tags: [] };
    const member = { id: uuid(), lastName: "仮名", firstName: "二郎", color: "#222222" };
    await a.change({ tasks: [...a.data.tasks, task], members: [...a.data.members, member] });
    await b.hear();
    await b.change({ tasks: b.data.tasks.map((x) => (x.id === task.id ? { ...x, placements: [{ memberId: member.id, date: day, hours: 0, actualHours: 3 }] } : x)) });
    // a hasn't heard of the work and removes the member.
    await a.change({ members: a.data.members.filter((m) => m.id !== member.id) });
    expect(a.status.state).toBe("saved");
    expect((await screen(owner)).data.members.map((m) => m.id)).toContain(member.id);
  });
});
