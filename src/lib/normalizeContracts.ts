import { isIsoDate } from "@/lib/dates";
import { emptyContracts } from "@/lib/contracts";
import { ContractData } from "@/types/contracts";
import { Task } from "@/types";

type Raw = Record<string, unknown>;

export class InvalidContract extends Error {}

const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
const date = (v: unknown) => (isIsoDate(v) ? v : undefined);
const yen = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : undefined;
const delta = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) ? v : undefined);
const positive = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
const notNegative = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
const oneOf = <T extends string>(v: unknown, values: readonly T[]) => values.find((x) => x === v);

function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

// Contract records are never dropped quietly: anything unreadable, or pointing
// at something missing, fails the whole load.
export function normalizeContracts(
  input: Raw,
  projectIds: Set<string>,
  tasks: Task[]
): ContractData {
  const out = emptyContracts();
  const projectOfTask = new Map(tasks.map((t) => [t.id, t.projectId]));

  function read<T extends object>(
    key: keyof ContractData,
    label: string,
    build: (raw: Raw, need: <V>(value: V | undefined) => V) => T
  ): T[] {
    const list = input[key];
    if (list === undefined) return [];
    if (!Array.isArray(list)) throw new InvalidContract(`${label}の形式が正しくありません`);
    const ids = new Set<unknown>();
    return list.map((item, i) => {
      const fail = () => new InvalidContract(`${label}${i + 1}件目が正しくありません`);
      if (!item || typeof item !== "object") throw fail();
      const need = <V>(value: V | undefined) => {
        if (value === undefined) throw fail();
        return value;
      };
      const record = compact(build(item as Raw, need));
      const id = (record as { id?: string }).id;
      if (id !== undefined) {
        if (ids.has(id)) throw fail();
        ids.add(id);
      }
      return record;
    });
  }
  const ref = (items: { id: string }[], id: unknown) => items.find((x) => x.id === id)?.id;
  const project = (id: unknown) => (projectIds.has(id as string) ? (id as string) : undefined);

  out.partners = read("partners", "協力会社", (r, need) => ({
    id: need(text(r.id)),
    name: need(text(r.name)),
    archivedAt: date(r.archivedAt),
  }));
  out.salesContracts = read("salesContracts", "受注", (r, need) => ({
    projectId: need(project(r.projectId)),
    clientName: need(text(r.clientName)),
    amount: yen(r.amount),
    orderedOn: date(r.orderedOn),
    deliveryDue: need(date(r.deliveryDue)),
    acceptanceDue: date(r.acceptanceDue),
    acceptedOn: date(r.acceptedOn),
    paymentDue: date(r.paymentDue),
  }));
  out.purchaseOrders = read("purchaseOrders", "発注", (r, need) => ({
    id: need(text(r.id)),
    projectId: need(project(r.projectId)),
    partnerId: need(ref(out.partners, r.partnerId)),
    title: need(text(r.title)),
    scope: text(r.scope),
    kind: need(oneOf(r.kind, ["fixed", "quasi_mandate"] as const)),
    status: need(oneOf(r.status, ["draft", "ordered", "closed", "cancelled"] as const)),
    amount: yen(r.amount),
    settledAmount: yen(r.settledAmount),
    orderedOn: date(r.orderedOn),
    termsNotifiedOn: date(r.termsNotifiedOn),
    startDate: need(date(r.startDate)),
    dueDate: need(date(r.dueDate)),
    plannedHours: positive(r.plannedHours),
  }));
  out.monthlyReports = read("monthlyReports", "月ごとの報告", (r, need) => ({
    id: need(text(r.id)),
    purchaseOrderId: need(ref(out.purchaseOrders, r.purchaseOrderId)),
    month: need(date(r.month)),
    hours: need(notNegative(r.hours)),
    amount: yen(r.amount),
  }));
  out.deliverables = read("deliverables", "成果物", (r, need) => {
    const purchaseOrderId = need(ref(out.purchaseOrders, r.purchaseOrderId));
    const order = out.purchaseOrders.find((o) => o.id === purchaseOrderId)!;
    const taskId = need(text(r.taskId));
    need(projectOfTask.get(taskId) === order.projectId ? true : undefined);
    const testTaskId = text(r.testTaskId);
    return {
      id: need(text(r.id)),
      purchaseOrderId,
      taskId,
      testTaskId: testTaskId && projectOfTask.has(testTaskId) ? testTaskId : undefined,
      weight: positive(r.weight) ?? 1,
      acceptedOn: date(r.acceptedOn),
    };
  });
  out.submissions = read("submissions", "納品", (r, need) => ({
    id: need(text(r.id)),
    deliverableId: need(ref(out.deliverables, r.deliverableId)),
    round: need(positive(r.round)),
    receivedOn: need(date(r.receivedOn)),
    testStartedOn: date(r.testStartedOn),
    judgedOn: date(r.judgedOn),
    result: oneOf(r.result, ["passed", "rejected"] as const),
    resubmitDue: date(r.resubmitDue),
    note: text(r.note),
  }));
  out.testCases = read("testCases", "試験の項目", (r, need) => ({
    id: need(text(r.id)),
    deliverableId: need(ref(out.deliverables, r.deliverableId)),
    title: need(text(r.title)),
    sortOrder: notNegative(r.sortOrder) ?? 0,
  }));
  out.testResults = read("testResults", "試験の結果", (r, need) => ({
    submissionId: need(ref(out.submissions, r.submissionId)),
    testCaseId: need(ref(out.testCases, r.testCaseId)),
    result: need(oneOf(r.result, ["pass", "fail", "blocked"] as const)),
    testedOn: need(date(r.testedOn)),
    memberId: text(r.memberId),
  }));
  out.defects = read("defects", "不具合", (r, need) => ({
    id: need(text(r.id)),
    deliverableId: need(ref(out.deliverables, r.deliverableId)),
    submissionId: need(ref(out.submissions, r.submissionId)),
    testCaseId: ref(out.testCases, r.testCaseId),
    title: need(text(r.title)),
    description: text(r.description),
    severity: need(oneOf(r.severity, ["critical", "major", "minor"] as const)),
    cause: oneOf(r.cause, ["partner", "own", "spec_change", "undecided"] as const) ?? "undecided",
    status: need(oneOf(r.status, ["open", "fixed", "verified", "wont_fix"] as const)),
    ownerId: text(r.ownerId),
    dueOn: date(r.dueOn),
    createdOn: need(date(r.createdOn)),
    closedOn: date(r.closedOn),
  }));
  out.changeOrders = read("changeOrders", "契約の変更", (r, need) => {
    const side = need(oneOf(r.side, ["client", "partner"] as const));
    return {
      id: need(text(r.id)),
      projectId: need(project(r.projectId)),
      side,
      purchaseOrderId:
        side === "partner" ? need(ref(out.purchaseOrders, r.purchaseOrderId)) : undefined,
      clientChangeId: side === "partner" ? text(r.clientChangeId) : undefined,
      title: need(text(r.title)),
      reason: text(r.reason),
      amountDelta: delta(r.amountDelta),
      newDueDate: date(r.newDueDate),
      status: need(oneOf(r.status, ["proposed", "negotiating", "agreed", "rejected"] as const)),
      agreedOn: date(r.agreedOn),
    };
  });
  for (const change of out.changeOrders) {
    const client = out.changeOrders.find((c) => c.id === change.clientChangeId);
    if (change.clientChangeId && client?.side !== "client") {
      throw new InvalidContract("契約の変更の結び付き先がありません");
    }
  }
  out.expenses = read("expenses", "その他の費用", (r, need) => ({
    id: need(text(r.id)),
    projectId: need(project(r.projectId)),
    category: oneOf(r.category, ["license", "equipment", "travel", "other"] as const) ?? "other",
    title: need(text(r.title)),
    amount: yen(r.amount),
    date: need(date(r.date)),
    confirmed: r.confirmed === true,
  }));
  return out;
}
