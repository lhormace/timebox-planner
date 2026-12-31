import { beforeEach, describe, expect, it } from "vitest";
import { normalizePlannerData } from "@/lib/normalize";
import { buildContractRows, buildReportRows, withoutAmounts } from "@/lib/excelExport";
import { usePlannerStore } from "@/store/usePlannerStore";

const store = () => usePlannerStore.getState();

function placedOrder() {
  const partner = store().addPartner("協力会社A");
  if (!partner.ok) throw new Error(partner.message);
  store().saveOrder({
    id: "o1", projectId: "p1", partnerId: partner.value, title: "開発", kind: "fixed",
    status: "draft", amount: 1000, orderedOn: "2026-04-01", startDate: "2026-04-01", dueDate: "2026-06-05",
  });
  const added = store().addDeliverable("o1", "画面", 1);
  if (!added.ok) throw new Error(added.message);
  return added.value;
}
const deliverable = () => store().deliverables[0];
const taskOf = (id: string) => store().tasks.find((t) => t.id === id)!;

beforeEach(() => store().resetAll());

describe("contract actions", () => {
  it("CAC-01 adds a partner task with a deliverable and keeps it out of people's work", () => {
    placedOrder();
    const task = taskOf(deliverable().taskId);
    expect(task).toMatchObject({ kind: "partner", startDate: "2026-04-01", deadline: "2026-06-05", estimatedHours: 0 });
    store().addPlacement(task.id, { memberId: "m1", date: "2026-04-02", hours: 8 });
    expect(store().recordActual(task.id, "m1", "2026-04-02", 1, "2026-04-02").ok).toBe(false);
    store().removeTask(task.id);
    expect(taskOf(task.id).placements).toEqual([]);
  });

  it("CAC-02 runs a delivery from rejection to acceptance", () => {
    const id = placedOrder();
    expect(store().setOrderStatus("o1", "ordered").ok).toBe(true);
    store().addSubmission(id, "2026-06-09");
    const first = store().submissions[0].id;
    store().saveDefect({
      id: "x", deliverableId: id, submissionId: first, title: "落ちる", severity: "critical",
      cause: "undecided", status: "open", createdOn: "2026-06-10",
    });
    const dates = { testStartedOn: "2026-06-09", judgedOn: "2026-06-12" };
    expect(store().updateSubmission(first, { ...dates, result: "passed" }).ok).toBe(false);
    expect(store().updateSubmission(first, { ...dates, result: "rejected", resubmitDue: "2026-06-17" }).ok).toBe(true);
    store().addSubmission(id, "2026-06-17");
    expect(store().updateSubmission(first, { note: "古い回" }).ok).toBe(false);
    store().saveDefect({ ...store().defects[0], status: "verified" });
    expect(store().defects[0].closedOn).toBeDefined();
    const second = store().submissions[1].id;
    store().updateSubmission(second, { testStartedOn: "2026-06-17", judgedOn: "2026-06-19", result: "passed" });
    expect(store().setOrderStatus("o1", "closed").ok).toBe(false);
    expect(store().acceptDeliverable(id, "2026-06-19").ok).toBe(true);
    expect(taskOf(deliverable().taskId).workStatus).toBe("done");
    expect(store().setOrderStatus("o1", "closed").ok).toBe(true);
  });

  it("CAC-03 creates one test task that follows the deliverable", () => {
    const id = placedOrder();
    const made = store().createTestTask(id);
    if (!made.ok) throw new Error(made.message);
    expect(taskOf(made.value).title).toBe("受け入れ試験：画面");
    expect(store().dependencies).toEqual([{ predecessorId: deliverable().taskId, successorId: made.value, lagDays: 0 }]);
    expect(store().createTestTask(id).ok).toBe(false);
    store().removeTask(made.value);
    expect(deliverable().testTaskId).toBeUndefined();
  });

  it("CAC-04 removes drafts with their tasks, but keeps placed orders and their project", () => {
    placedOrder();
    expect(store().removeOrder("o1").ok).toBe(true);
    expect([store().deliverables, store().tasks]).toEqual([[], []]);
    placedOrder();
    store().setOrderStatus("o1", "ordered");
    expect(store().removeOrder("o1").ok).toBe(false);
    expect(store().removeDeliverable(deliverable().id).ok).toBe(false);
    expect(store().removeProject("p1").ok).toBe(false);
    expect(store().projects).toHaveLength(1);
  });

  it("CAC-05 keeps agreed changes and reuses a partner of the same name", () => {
    store().saveChange({ id: "c", projectId: "p1", side: "client", title: "追加", status: "agreed", agreedOn: "2026-05-01", amountDelta: 1 });
    expect(store().removeChange("c").ok).toBe(false);
    store().addPartner("協力会社A");
    store().addPartner(" 協力会社A ");
    expect(store().partners).toHaveLength(1);
  });

  it("CAC-06 loads saved contract records, and fails when one points at nothing", () => {
    placedOrder();
    const saved = JSON.parse(JSON.stringify(store()));
    const loaded = normalizePlannerData(saved);
    expect(loaded.ok && loaded.value.deliverables).toEqual(store().deliverables);
    expect(loaded.ok && loaded.value.tasks[0].kind).toBe("partner");
    expect(normalizePlannerData({ ...saved, purchaseOrders: [] }).ok).toBe(false);
    expect(normalizePlannerData({ ...saved, partners: [] }).ok).toBe(false);
  });

  it("CAC-07 leaves every amount out of the export when asked to", () => {
    placedOrder();
    const { projects, tasks, members } = store();
    const rows = buildContractRows(projects[0], store(), "2026-06-01", false);
    expect(Object.keys(rows)).toEqual(["発注", "不具合", "変更"]);
    const report = withoutAmounts(buildReportRows(projects[0], tasks, members, "2026-06-01"));
    expect(JSON.stringify([rows, report])).not.toMatch(/円|利益|予算|原価/);
    expect(Object.keys(buildContractRows(projects[0], store(), "2026-06-01", true))).toContain("採算");
  });

  it("CAC-08 saves and removes the other contract records", () => {
    const id = placedOrder();
    expect(store().saveSalesContract({ projectId: "p1", clientName: "A社", deliveryDue: "2026-06-30" }).ok).toBe(true);
    store().removeSalesContract("p1");
    store().saveReport({ id: "r", purchaseOrderId: "o1", month: "2026-04-01", hours: 1 });
    store().removeReport("r");
    store().saveExpense({ id: "e", projectId: "p1", category: "other", title: "費用", date: "2026-04-01", confirmed: false });
    store().removeExpense("e");
    store().addTestCase(id, "表示");
    const caseId = store().testCases[0].id;
    store().addSubmission(id, "2026-06-09");
    const submissionId = store().submissions[0].id;
    store().setTestResult({ submissionId, testCaseId: caseId, result: "fail", testedOn: "2026-06-09" });
    store().setTestResult({ submissionId, testCaseId: caseId, result: "pass", testedOn: "2026-06-10" });
    expect(store().testResults).toHaveLength(1);
    store().saveDefect({
      id: "x", deliverableId: id, submissionId, testCaseId: caseId, title: "不具合", severity: "minor",
      cause: "own", status: "open", ownerId: "m2", createdOn: "2026-06-10",
    });
    expect(store().saveDefect({ ...store().defects[0], status: "wont_fix" }).ok).toBe(false);
    store().removeMember("m2");
    expect(store().defects[0].ownerId).toBeUndefined();
    store().removeTestCase(caseId);
    expect([store().testResults, store().defects[0].testCaseId]).toEqual([[], undefined]);
    store().removeDefect("x");
    store().saveChange({ id: "c", projectId: "p1", side: "client", title: "追加", status: "proposed" });
    expect(store().removeChange("c").ok).toBe(true);
    expect([store().salesContracts, store().monthlyReports, store().expenses, store().defects]).toEqual([[], [], [], []]);
  });

  it("CAC-09 deletes a project that only has drafts, with everything under it", () => {
    placedOrder();
    expect(store().removeProject("p1").ok).toBe(true);
    expect([store().purchaseOrders, store().deliverables, store().tasks]).toEqual([[], [], []]);
  });
});
