import { v4 as uuidv4 } from "uuid";
import { toIsoDate } from "@/lib/dates";
import {
  checkChange,
  checkExpense,
  checkOrder,
  checkOrderStatus,
  checkReport,
  checkSalesContract,
} from "@/lib/contracts";
import {
  canPass,
  checkAcceptance,
  checkReceipt,
  checkSubmission,
  roundsOf,
} from "@/lib/acceptance";
import { recordHistory, snapshot } from "@/lib/history";
import { Result } from "@/lib/result";
import { Dependency, Task, TaskHistory } from "@/types";
import {
  ChangeOrder,
  ContractData,
  Defect,
  Expense,
  MonthlyReport,
  OrderStatus,
  PurchaseOrder,
  SalesContract,
  Submission,
  TestResult,
} from "@/types/contracts";

type Slice = ContractData & {
  tasks: Task[];
  taskHistory: TaskHistory[];
  dependencies: Dependency[];
};

export type ContractActions = {
  addPartner: (name: string) => Result<string>;
  saveSalesContract: (contract: SalesContract) => Result<void>;
  removeSalesContract: (projectId: string) => void;
  saveOrder: (order: PurchaseOrder) => Result<void>;
  setOrderStatus: (
    id: string,
    status: OrderStatus,
    patch?: Pick<PurchaseOrder, "orderedOn" | "settledAmount">
  ) => Result<void>;
  removeOrder: (id: string) => Result<void>;
  saveReport: (report: MonthlyReport) => Result<void>;
  removeReport: (id: string) => void;
  addDeliverable: (orderId: string, title: string, weight: number) => Result<string>;
  removeDeliverable: (id: string) => Result<void>;
  addSubmission: (deliverableId: string, receivedOn: string) => Result<void>;
  updateSubmission: (id: string, patch: Partial<Submission>) => Result<void>;
  acceptDeliverable: (id: string, acceptedOn: string) => Result<void>;
  createTestTask: (deliverableId: string) => Result<string>;
  addTestCase: (deliverableId: string, title: string) => void;
  removeTestCase: (id: string) => void;
  setTestResult: (result: TestResult) => void;
  saveDefect: (defect: Defect) => Result<void>;
  removeDefect: (id: string) => void;
  saveChange: (change: ChangeOrder) => Result<void>;
  removeChange: (id: string) => Result<void>;
  saveExpense: (expense: Expense) => Result<void>;
  removeExpense: (id: string) => void;
};

const done: Result<void> = { ok: true, value: undefined };
const fail = (message: string) => ({ ok: false as const, message });

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

// Removes deliverables with their records and their partner tasks.
function dropDeliverables(s: Slice, ids: Set<string>) {
  const taskIds = new Set(s.deliverables.filter((d) => ids.has(d.id)).map((d) => d.taskId));
  const submissionIds = new Set(
    s.submissions.filter((x) => ids.has(x.deliverableId)).map((x) => x.id)
  );
  return {
    deliverables: s.deliverables.filter((d) => !ids.has(d.id)),
    submissions: s.submissions.filter((x) => !ids.has(x.deliverableId)),
    testCases: s.testCases.filter((x) => !ids.has(x.deliverableId)),
    testResults: s.testResults.filter((x) => !submissionIds.has(x.submissionId)),
    defects: s.defects.filter((x) => !ids.has(x.deliverableId)),
    tasks: s.tasks.filter((t) => !taskIds.has(t.id)),
    taskHistory: s.taskHistory.filter((h) => !taskIds.has(h.taskId)),
    dependencies: s.dependencies.filter(
      (d) => !taskIds.has(d.predecessorId) && !taskIds.has(d.successorId)
    ),
  };
}

export function contractActions(
  set: (change: (s: Slice) => Partial<Slice>) => void,
  get: () => Slice
): ContractActions {
  const today = () => toIsoDate(new Date());
  // Applies the change only if the check passed.
  const when = (result: Result<void>, change: (s: Slice) => Partial<Slice>) => {
    if (result.ok) set(change);
    return result;
  };
  const deliverableOf = (id: string) => get().deliverables.find((d) => d.id === id);

  return {
    addPartner: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return fail("会社名を入力してください");
      const existing = get().partners.find((p) => p.name === trimmed);
      if (existing) return { ok: true, value: existing.id };
      const id = uuidv4();
      set((s) => ({ partners: [...s.partners, { id, name: trimmed }] }));
      return { ok: true, value: id };
    },

    saveSalesContract: (contract) =>
      when(checkSalesContract(contract), (s) => ({
        salesContracts: [
          ...s.salesContracts.filter((c) => c.projectId !== contract.projectId),
          contract,
        ],
      })),
    removeSalesContract: (projectId) =>
      set((s) => ({ salesContracts: s.salesContracts.filter((c) => c.projectId !== projectId) })),

    saveOrder: (order) => {
      const previous = get().purchaseOrders.find((o) => o.id === order.id);
      // The status only moves through setOrderStatus.
      const next = { ...order, status: previous?.status ?? "draft" };
      return when(checkOrder(next, previous), (s) => ({
        purchaseOrders: upsert(s.purchaseOrders, next),
      }));
    },
    setOrderStatus: (id, status, patch) => {
      const order = get().purchaseOrders.find((o) => o.id === id);
      if (!order) return fail("発注が見つかりません");
      const next = { ...order, ...patch, status };
      const allowed = checkOrderStatus(order, status, get().deliverables);
      const result = allowed.ok ? checkOrder(next) : allowed;
      return when(result, (s) => ({ purchaseOrders: upsert(s.purchaseOrders, next) }));
    },
    removeOrder: (id) => {
      const order = get().purchaseOrders.find((o) => o.id === id);
      if (order?.status !== "draft") return fail("発注済みの発注は削除できません");
      if (get().changeOrders.some((c) => c.purchaseOrderId === id)) {
        return fail("この発注の変更があるため、削除できません");
      }
      set((s) => ({
        ...dropDeliverables(
          s,
          new Set(s.deliverables.filter((d) => d.purchaseOrderId === id).map((d) => d.id))
        ),
        purchaseOrders: s.purchaseOrders.filter((o) => o.id !== id),
        monthlyReports: s.monthlyReports.filter((r) => r.purchaseOrderId !== id),
      }));
      return done;
    },

    saveReport: (report) =>
      when(checkReport(report, get().monthlyReports), (s) => ({
        monthlyReports: upsert(s.monthlyReports, report),
      })),
    removeReport: (id) =>
      set((s) => ({ monthlyReports: s.monthlyReports.filter((r) => r.id !== id) })),

    // The deliverable and its task are added in one update.
    addDeliverable: (orderId, title, weight) => {
      const order = get().purchaseOrders.find((o) => o.id === orderId);
      if (!order) return fail("発注が見つかりません");
      if (order.status === "closed" || order.status === "cancelled") {
        return fail("完了または中止した発注には追加できません");
      }
      if (!title.trim()) return fail("成果物の名前を入力してください");
      if (!(weight > 0)) return fail("重みは0より大きい値にしてください");
      const task: Task = {
        id: uuidv4(),
        title: title.trim(),
        projectId: order.projectId,
        kind: "partner",
        startDate: order.startDate,
        deadline: order.dueDate,
        estimatedHours: 0,
        placements: [],
        workStatus: "todo",
        priority: "medium",
        tags: [],
      };
      const id = uuidv4();
      set((s) => ({
        tasks: [...s.tasks, task],
        taskHistory: [...s.taskHistory, snapshot(task, today())],
        deliverables: [...s.deliverables, { id, purchaseOrderId: orderId, taskId: task.id, weight }],
      }));
      return { ok: true, value: id };
    },
    removeDeliverable: (id) => {
      const d = deliverableOf(id);
      const order = get().purchaseOrders.find((o) => o.id === d?.purchaseOrderId);
      if (order?.status !== "draft") return fail("発注済みの成果物は削除できません");
      set((s) => dropDeliverables(s, new Set([id])));
      return done;
    },

    addSubmission: (deliverableId, receivedOn) => {
      const d = deliverableOf(deliverableId);
      if (!d) return fail("成果物が見つかりません");
      return when(checkReceipt(d, get().submissions, receivedOn), (s) => ({
        submissions: [
          ...s.submissions,
          {
            id: uuidv4(),
            deliverableId,
            round: (roundsOf(s.submissions, deliverableId).at(-1)?.round ?? 0) + 1,
            receivedOn,
          },
        ],
      }));
    },
    updateSubmission: (id, patch) => {
      const { submissions, testCases, testResults, defects } = get();
      const current = submissions.find((x) => x.id === id);
      if (!current) return fail("納品が見つかりません");
      const next = { ...current, ...patch };
      if (deliverableOf(current.deliverableId)?.acceptedOn) {
        return fail("検収した成果物は変更できません");
      }
      if (roundsOf(submissions, current.deliverableId).at(-1)?.id !== id) {
        return fail("変更できるのは最新の回だけです");
      }
      let result = checkSubmission(next);
      if (result.ok && next.result === "passed") {
        const pass = canPass({
          submission: next,
          cases: testCases,
          results: testResults,
          defects,
        });
        if (!pass.ok) result = fail(pass.blockers.join("、"));
      }
      return when(result, (s) => ({ submissions: upsert(s.submissions, next) }));
    },
    acceptDeliverable: (id, acceptedOn) => {
      const d = deliverableOf(id);
      if (!d) return fail("成果物が見つかりません");
      return when(checkAcceptance(d, get().submissions, acceptedOn), (s) => {
        const before = s.tasks.find((t) => t.id === d.taskId);
        const after: Task | undefined = before && {
          ...before,
          workStatus: "done",
          completedOn: acceptedOn,
        };
        return {
          deliverables: upsert(s.deliverables, { ...d, acceptedOn }),
          ...(after && {
            tasks: upsert(s.tasks, after),
            taskHistory: recordHistory(s.taskHistory, before, after, today()),
          }),
        };
      });
    },
    createTestTask: (deliverableId) => {
      const d = deliverableOf(deliverableId);
      const source = get().tasks.find((t) => t.id === d?.taskId);
      if (!d || !source) return fail("成果物が見つかりません");
      if (d.testTaskId) return fail("試験のタスクはすでにあります");
      const task: Task = {
        id: uuidv4(),
        title: `受け入れ試験：${source.title}`,
        projectId: source.projectId,
        deadline: source.deadline,
        estimatedHours: 0,
        placements: [],
        workStatus: "todo",
        priority: "medium",
        tags: [],
      };
      set((s) => ({
        tasks: [...s.tasks, task],
        taskHistory: [...s.taskHistory, snapshot(task, today())],
        deliverables: upsert(s.deliverables, { ...d, testTaskId: task.id }),
        dependencies: [
          ...s.dependencies,
          { predecessorId: d.taskId, successorId: task.id, lagDays: 0 },
        ],
      }));
      return { ok: true, value: task.id };
    },

    addTestCase: (deliverableId, title) => {
      if (!title.trim()) return;
      set((s) => ({
        testCases: [
          ...s.testCases,
          { id: uuidv4(), deliverableId, title: title.trim(), sortOrder: s.testCases.length },
        ],
      }));
    },
    removeTestCase: (id) =>
      set((s) => ({
        testCases: s.testCases.filter((c) => c.id !== id),
        testResults: s.testResults.filter((r) => r.testCaseId !== id),
        defects: s.defects.map((d) =>
          d.testCaseId === id ? { ...d, testCaseId: undefined } : d
        ),
      })),
    setTestResult: (result) =>
      set((s) => ({
        testResults: [
          ...s.testResults.filter(
            (r) =>
              r.submissionId !== result.submissionId || r.testCaseId !== result.testCaseId
          ),
          result,
        ],
      })),

    saveDefect: (defect) => {
      if (!defect.title.trim()) return fail("件名を入力してください");
      if (defect.status === "wont_fix" && !defect.description?.trim()) {
        return fail("「対応しない」には理由（説明）が必要です");
      }
      const closed = defect.status === "verified" || defect.status === "wont_fix";
      const next: Defect = { ...defect, closedOn: closed ? (defect.closedOn ?? today()) : undefined };
      return when(done, (s) => ({ defects: upsert(s.defects, next) }));
    },
    removeDefect: (id) => set((s) => ({ defects: s.defects.filter((d) => d.id !== id) })),

    saveChange: (change) =>
      when(checkChange(change, get().changeOrders), (s) => ({
        changeOrders: upsert(s.changeOrders, change),
      })),
    removeChange: (id) => {
      const { changeOrders } = get();
      if (changeOrders.find((c) => c.id === id)?.status === "agreed") {
        return fail("合意した変更は削除できません");
      }
      if (changeOrders.some((c) => c.clientChangeId === id)) {
        return fail("協力会社との変更が結び付いているため、削除できません");
      }
      set((s) => ({ changeOrders: s.changeOrders.filter((c) => c.id !== id) }));
      return done;
    },

    saveExpense: (expense) =>
      when(checkExpense(expense), (s) => ({ expenses: upsert(s.expenses, expense) })),
    removeExpense: (id) => set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) })),
  };
}
