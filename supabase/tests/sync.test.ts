// @vitest-environment happy-dom
// The app's real actions, saved to the real SQL and read back.
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { PlannerData } from "@/lib/dataPortability";
import { pickContracts } from "@/lib/contracts";
import { Backend, loadAccount, saveChanges } from "@/lib/repository/sync";
import { toMoney, toRows } from "@/lib/repository/mapping";
import { startSync, useServerStatus } from "@/store/serverSync";
import { usePlannerStore } from "@/store/usePlannerStore";
import { backendFor, Database } from "./backend";
import { createDatabase } from "./setup";

const owner = { id: uuid(), email: "owner@example.test" };
const account = uuid();
const store = () => usePlannerStore.getState();
const current = (): PlannerData => {
  const s = store();
  const { members, projects, teams, tasks, settings, baselines, taskHistory, dependencies, phases, milestones } = s;
  return { members, projects, teams, tasks, settings, baselines, taskHistory, dependencies, phases, milestones, ...pickContracts(s) };
};

let t: Database;
let backend: Backend;
let synced: PlannerData;
let versions = new Map<string, number>();

// Saves what changed, then checks that reading gives the same rows and money.
async function save() {
  const after = current();
  await saveChanges({ backend, accountId: account, before: synced, after, versions, canViewCost: true });
  synced = after;
  const loaded = await loadAccount(backend, account, owner.id);
  versions = loaded.versions;
  // The database reorders the keys inside a saved plan.
  const stable = (v: unknown): string =>
    JSON.stringify(v, (_, x) =>
      x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x
    );
  const sorted = (data: PlannerData) =>
    Object.fromEntries(Object.entries(toRows(data)).map(([k, rows]) => [k, rows.map(stable).sort()]));
  expect(sorted(loaded.data)).toEqual(sorted(after));
  expect(toMoney(loaded.data)).toEqual(toMoney(after));
  return loaded;
}

beforeAll(async () => {
  t = await createDatabase();
  await t.db.query("insert into auth.users values ($1, $2)", [owner.id, owner.email]);
  await t.as(owner, "select create_account($1, '本社')", [account]);
  backend = backendFor(t, owner);
  const loaded = await loadAccount(backend, account, owner.id);
  usePlannerStore.setState(loaded.data);
  synced = current();
}, 60_000);

const ids = { team: uuid(), member: uuid(), second: uuid(), project: uuid(), task: uuid(), next: uuid(), phase: uuid(), child: uuid(), order: uuid() };
const day = "2026-03-02";

describe("saving to the server", () => {
  it("SYN-01 saves members, projects, tasks, plans and money", async () => {
    store().addTeam({ id: ids.team, name: "開発", color: "#000000" });
    store().addMember({ id: ids.member, teamId: ids.team, lastName: "架空", firstName: "一郎", color: "#111111", dailyRateJpy: 50000, timeOff: [{ date: "2026-03-10", hours: 8 }] });
    store().addMember({ id: ids.second, lastName: "仮名", firstName: "二郎", color: "#222222" });
    store().addProject({ id: ids.project, name: "P", color: "#333333", budgetJpy: 1000000, targetMarginRate: 20 });
    store().addPhase({ id: ids.phase, projectId: ids.project, name: "設計", sortOrder: 0 });
    store().addPhase({ id: ids.child, projectId: ids.project, parentId: ids.phase, name: "詳細", sortOrder: 0 });
    const task = { projectId: ids.project, estimatedHours: 16, deadline: "2026-03-31", placements: [], workStatus: "todo" as const, priority: "high" as const, tags: ["Web"] };
    store().addTask({ ...task, id: ids.task, title: "設計", memberIds: [ids.member], phaseId: ids.child });
    store().addTask({ ...task, id: ids.next, title: "実装", memberIds: [] });
    store().addPlacement(ids.task, { memberId: ids.member, date: day, hours: 8 });
    store().addDependency(ids.task, ids.next, 0);
    const loaded = await save();
    expect(loaded.data.members[0].dailyRateJpy).toBe(50000);
  });
  it("SYN-02 saves actuals, moves between people and a frozen plan", async () => {
    store().recordActual(ids.task, ids.member, day, 6, day);
    store().setProgress(ids.task, 40);
    await save();
    store().movePlacement({ taskId: ids.task, date: day, fromId: ids.member, toId: ids.second });
    expect(store().saveBaseline({ projectId: ids.project, today: day }).ok).toBe(true);
    const loaded = await save();
    expect(loaded.data.taskHistory.find((h) => h.taskId === ids.task)).toMatchObject({ progressPct: 40 });
    expect(loaded.data.baselines).toHaveLength(1);
  });
  it("SYN-03 saves an order from draft to acceptance", async () => {
    const partner = store().addPartner("協力会社");
    if (!partner.ok) throw new Error(partner.message);
    store().saveSalesContract({ projectId: ids.project, clientName: "顧客", amount: 2000000, deliveryDue: "2026-03-31" });
    store().saveOrder({ id: ids.order, projectId: ids.project, partnerId: partner.value, title: "発注", kind: "fixed", status: "draft", amount: 300000, startDate: day, dueDate: "2026-03-20" });
    const added = store().addDeliverable(ids.order, "帳票", 1);
    if (!added.ok) throw new Error(added.message);
    await save();
    store().setOrderStatus(ids.order, "ordered", { orderedOn: day });
    await save();
    store().addTestCase(added.value, "項目");
    store().addSubmission(added.value, "2026-03-05");
    await save();
    const submission = store().submissions[0];
    store().updateSubmission(submission.id, { testStartedOn: "2026-03-06" });
    store().setTestResult({ submissionId: submission.id, testCaseId: store().testCases[0].id, result: "pass", testedOn: "2026-03-06" });
    // The pass and its test result reach the server in one go.
    store().updateSubmission(submission.id, { judgedOn: "2026-03-07", result: "passed" });
    store().acceptDeliverable(added.value, "2026-03-09");
    await save();
    store().saveChange({ id: uuid(), projectId: ids.project, side: "client", title: "追加", amountDelta: -10000, status: "agreed", agreedOn: "2026-03-09" });
    store().saveExpense({ id: uuid(), projectId: ids.project, category: "travel", title: "旅費", amount: 5000, date: day, confirmed: false });
    await save();
  });
  it("SYN-04 saves edits to money and settings", async () => {
    store().updateMember(ids.member, { dailyRateJpy: 60000 });
    store().updateProject(ids.project, { budgetJpy: undefined, targetMarginRate: undefined });
    store().updateSettings({ holidays: ["2026-03-20"], reminderDaysBefore: [7] });
    await save();
    store().updateMember(ids.member, { dailyRateJpy: undefined });
    await save();
  });
  it("SYN-05 saves deletions, parents and children together", async () => {
    store().removePhase(ids.phase);
    store().removeTeam(ids.team);
    store().removeTask(ids.next);
    await save();
    const project = uuid();
    const task = uuid();
    store().addProject({ id: project, name: "消す", color: "#000000" });
    store().addTask({ id: task, title: "x", projectId: project, estimatedHours: 1, deadline: "2026-03-31", placements: [{ memberId: ids.member, date: day, hours: 1 }], memberIds: [ids.member], workStatus: "todo", priority: "medium", tags: [] });
    await save();
    expect(store().removeProject(project).ok).toBe(true);
    await save();
  });
  it("SYN-06 fails loudly when the server refuses", async () => {
    const viewer = { id: uuid(), email: "viewer@example.test" };
    await t.db.query("insert into auth.users values ($1, $2)", [viewer.id, viewer.email]);
    await t.db.query("insert into account_users values ($1, $2, 'viewer', false)", [account, viewer.id]);
    const before = current();
    store().updateTask(ids.task, { title: "閲覧者の変更" });
    await expect(saveChanges({ backend: backendFor(t, viewer), accountId: account, before, after: current(), versions: new Map(), canViewCost: false })).rejects.toThrow();
  });
  it("SYN-07 sends changes on its own and leaves the browser's data alone", async () => {
    store().updateSettings({ weekendDays: [0, 6] }); // written to the browser as local data
    const local = localStorage.getItem("timebox-planner");
    await startSync(backend, { id: account, name: "本社" }, owner.id);
    store().updateTask(ids.task, { title: "自動で保存" });
    await expect.poll(async () =>
      (await t.as<{ title: string }>(owner, "select title from tasks where id = $1", [ids.task])).rows[0].title
    ).toBe("自動で保存");
    await expect.poll(() => useServerStatus.getState().state).toBe("saved");
    expect(localStorage.getItem("timebox-planner")).toBe(local);
  });
});
