// @vitest-environment happy-dom
// Data made in the browser, moved into an account by the real SQL.
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { PlannerData } from "@/lib/dataPortability";
import { pickContracts } from "@/lib/contracts";
import { buildImport, readBrowserData, summarize } from "@/lib/repository/importData";
import { toMoney, toRows } from "@/lib/repository/mapping";
import { loadAccount } from "@/lib/repository/sync";
import { STORAGE_KEY } from "@/lib/storage";
import { usePlannerStore } from "@/store/usePlannerStore";
import { backendFor, Database } from "./backend";
import { createDatabase } from "./setup";

const owner = { id: uuid(), email: "owner@example.test" };
const editor = { id: uuid(), email: "editor@example.test" };
const [account, other] = [uuid(), uuid()];
const store = () => usePlannerStore.getState();
const day = "2026-03-02";

let t: Database;
let source: PlannerData;

// Data with the things that only entering one by one could not reproduce.
function makeData() {
  const ids = { team: uuid(), member: uuid(), project: uuid(), task: uuid(), next: uuid(), phase: uuid(), child: uuid(), order: uuid(), draft: uuid() };
  store().addTeam({ id: ids.team, name: "開発", color: "#000000" });
  store().addMember({ id: ids.member, teamId: ids.team, lastName: "架空", firstName: "一郎", color: "#111111", dailyRateJpy: 50000, timeOff: [{ date: "2026-03-10", hours: 8 }] });
  store().addProject({ id: ids.project, name: "P", color: "#333333", budgetJpy: 1000000, targetMarginRate: 20 });
  store().addPhase({ id: ids.phase, projectId: ids.project, name: "設計", sortOrder: 0 });
  store().addPhase({ id: ids.child, projectId: ids.project, parentId: ids.phase, name: "詳細", sortOrder: 0 });
  const task = { projectId: ids.project, estimatedHours: 16, deadline: "2026-03-31", placements: [], workStatus: "todo" as const, priority: "medium" as const, tags: [] };
  store().addTask({ ...task, id: ids.task, title: "設計", memberIds: [ids.member], phaseId: ids.child });
  store().addTask({ ...task, id: ids.next, title: "実装", memberIds: [ids.member] });
  store().addPlacement(ids.task, { memberId: ids.member, date: day, hours: 8 });
  store().addDependency(ids.task, ids.next, 0);
  store().recordActual(ids.task, ids.member, day, 6, day);
  store().setProgress(ids.task, 40);
  store().saveBaseline({ projectId: ids.project, today: day });
  const partner = store().addPartner("協力会社");
  if (!partner.ok) throw new Error(partner.message);
  store().saveSalesContract({ projectId: ids.project, clientName: "顧客", amount: 2000000, deliveryDue: "2026-03-31" });
  store().saveOrder({ id: ids.order, projectId: ids.project, partnerId: partner.value, title: "発注", kind: "fixed", status: "draft", amount: 300000, startDate: day, dueDate: "2026-03-20" });
  const added = store().addDeliverable(ids.order, "帳票", 1);
  if (!added.ok) throw new Error(added.message);
  store().setOrderStatus(ids.order, "ordered", { orderedOn: day });
  store().addTestCase(added.value, "項目");
  store().addSubmission(added.value, "2026-03-05");
  const submission = store().submissions[0];
  store().updateSubmission(submission.id, { testStartedOn: "2026-03-06" });
  store().setTestResult({ submissionId: submission.id, testCaseId: store().testCases[0].id, result: "pass", testedOn: "2026-03-06" });
  store().updateSubmission(submission.id, { judgedOn: "2026-03-07", result: "passed" });
  expect(store().acceptDeliverable(added.value, "2026-03-09").ok).toBe(true);
  store().saveChange({ id: uuid(), projectId: ids.project, side: "client", title: "追加", amountDelta: -10000, status: "agreed", agreedOn: "2026-03-09" });
  store().saveExpense({ id: uuid(), projectId: ids.project, category: "travel", title: "旅費", amount: 5000, date: day, confirmed: false });
}

const count = async (table: string, id = account) =>
  (await t.db.query<{ n: number }>(`select count(*)::int as n from public.${table} where account_id = $1`, [id])).rows[0].n;
const load = async (id = account) => (await loadAccount(backendFor(t, owner), id, owner.id)).data;
const run = (who: typeof owner, id: string, payload: unknown) =>
  backendFor(t, who).rpc("import_account_data", { p_account: id, p_data: payload });
const clear = (who: typeof owner, name: string) =>
  backendFor(t, who).rpc("clear_account_data", { p_account: account, p_name: name });

// What should be equal whatever ids the records have.
function shape(data: PlannerData) {
  const rows = toRows(data);
  const plain = (v: unknown): string =>
    JSON.stringify(v, (key, x) => {
      // The sample data the app starts with uses short ids such as "m1".
      if (typeof x === "string" && (key === "id" || key.endsWith("_id") || /^[0-9a-f-]{36}$/.test(x))) return "id";
      return x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x;
    });
  const money = toMoney(data);
  return {
    rows: Object.fromEntries(Object.entries(rows).map(([k, list]) => [k, list.map(plain).sort()])),
    money: [money.rates, money.budgets, money.amounts].map((m) => [...m.values()].map(plain).sort()),
    history: data.taskHistory.map(plain).sort(),
  };
}

beforeAll(async () => {
  t = await createDatabase();
  for (const p of [owner, editor]) await t.db.query("insert into auth.users values ($1, $2)", [p.id, p.email]);
  await t.as(owner, "select create_account($1, '本社')", [account]);
  await t.as(owner, "select create_account($1, '支社')", [other]);
  await t.db.query("insert into account_users values ($1, $2, 'editor', true)", [account, editor.id]);
  makeData();
  const s = store();
  source = { ...s, ...pickContracts(s) };
  // Saved by the browser, as the app leaves it.
  const saved = readBrowserData(localStorage.getItem(STORAGE_KEY));
  if (!saved.ok) throw new Error(saved.message);
  source = saved.value;
}, 60_000);

describe("bringing data into an account", () => {
  it("IMP-01 stores everything as it was, under new ids", async () => {
    const { data, payload } = buildImport(source);
    expect(data.tasks[0].id).not.toBe(source.tasks[0].id);
    await run(owner, account, payload);
    const saved = await load();
    expect(summarize(saved)).toEqual(summarize(source));
    expect(shape(saved).rows).toEqual(shape(source).rows);
    expect(shape(saved).money).toEqual(shape(source).money);
    // The history comes as it was; the database adds none of its own.
    expect(shape(saved).history).toEqual(shape(source).history);
  });
  it("IMP-02 refuses an account that already has data", async () => {
    await expect(run(owner, account, buildImport(source).payload)).rejects.toThrow("not_empty");
  });
  it("IMP-03 the same data can go into a second account", async () => {
    await run(owner, other, buildImport(source).payload);
    expect(summarize(await load(other))).toEqual(summarize(source));
  });
  it("IMP-04 only the owner can import or delete, and the name must match", async () => {
    await expect(run(editor, account, buildImport(source).payload)).rejects.toThrow("forbidden");
    await expect(clear(editor, "本社")).rejects.toThrow("forbidden");
    await expect(clear(owner, "ちがう名前")).rejects.toThrow("name_mismatch");
    await expect(run({ id: uuid(), email: "x@example.test" }, account, buildImport(source).payload)).rejects.toThrow();
    expect(await count("tasks")).toBe(3);
  });
  it("IMP-05 deletes everything in one account only", async () => {
    await clear(owner, "本社");
    for (const table of ["members", "projects", "tasks", "partners", "placements", "baselines", "task_history", "secure_amounts", "member_rates", "project_budgets", "deliverables", "submissions"]) {
      expect([table, await count(table)]).toEqual([table, 0]);
    }
    expect(await count("tasks", other)).toBe(3);
  });
  it("IMP-06 writes nothing when any part is bad", async () => {
    const { payload } = buildImport(source);
    const bad = { ...payload, amounts: [...payload.amounts, { kind: "expense", id: uuid(), value: 1 }] };
    await expect(run(owner, account, bad)).rejects.toThrow("invalid_value");
    expect(await count("members")).toBe(0);
    // The checks apply again afterwards.
    await run(owner, account, payload);
    await expect(t.as(owner, "update purchase_orders set title = 'x', due_date = '2026-04-01' where account_id = $1", [account])).rejects.toThrow();
  });
});
