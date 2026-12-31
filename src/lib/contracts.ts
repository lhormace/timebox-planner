import { isIsoDate, roundHours } from "@/lib/dates";
import { Result } from "@/lib/result";
import {
  ChangeOrder,
  ContractData,
  Deliverable,
  Expense,
  MonthlyReport,
  OrderStatus,
  PurchaseOrder,
  SalesContract,
} from "@/types/contracts";
import { Task } from "@/types";

export const emptyContracts = (): ContractData => ({
  partners: [],
  salesContracts: [],
  purchaseOrders: [],
  monthlyReports: [],
  deliverables: [],
  submissions: [],
  testCases: [],
  testResults: [],
  defects: [],
  changeOrders: [],
  expenses: [],
});

// The contract part of a larger object, e.g. the store.
export const pickContracts = (data: ContractData): ContractData =>
  Object.fromEntries(
    Object.keys(emptyContracts()).map((key) => [key, data[key as keyof ContractData]])
  ) as ContractData;

const ok: Result<void> = { ok: true, value: undefined };
const fail = (message: string): Result<void> => ({ ok: false, message });

const isAmount = (v: number | undefined) => v === undefined || (Number.isSafeInteger(v) && v >= 0);
const isDelta = (v: number | undefined) => v === undefined || Number.isSafeInteger(v);
const AMOUNT_MESSAGE = "金額は0以上の整数（円）で入力してください";
const optionalDatesValid = (...dates: (string | undefined)[]) =>
  dates.every((d) => d === undefined || isIsoDate(d));

export function checkSalesContract(c: SalesContract): Result<void> {
  if (!c.clientName.trim()) return fail("顧客名を入力してください");
  if (!isIsoDate(c.deliveryDue)) return fail("納期を入力してください");
  if (!isAmount(c.amount)) return fail(AMOUNT_MESSAGE);
  if (!optionalDatesValid(c.orderedOn, c.acceptanceDue, c.acceptedOn, c.paymentDue)) {
    return fail("日付が正しくありません");
  }
  return ok;
}

// Checks a new or edited order. After it is placed, the original amount and
// due date only change through a change order.
export function checkOrder(next: PurchaseOrder, previous?: PurchaseOrder): Result<void> {
  if (!next.partnerId) return fail("協力会社を選んでください");
  if (!next.title.trim()) return fail("件名を入力してください");
  if (!isIsoDate(next.startDate) || !isIsoDate(next.dueDate)) return fail("期間を入力してください");
  if (next.startDate > next.dueDate) return fail("納期は開始日以降にしてください");
  if (!isAmount(next.amount) || !isAmount(next.settledAmount)) return fail(AMOUNT_MESSAGE);
  if (!optionalDatesValid(next.orderedOn, next.termsNotifiedOn)) return fail("日付が正しくありません");
  if (next.plannedHours !== undefined && !(next.plannedHours > 0)) {
    return fail("予定の合計時間は0より大きい値にしてください");
  }
  if (previous && previous.status !== "draft") {
    if (next.amount !== previous.amount || next.dueDate !== previous.dueDate) {
      return fail("発注後の金額と納期は、「変更」で登録してください");
    }
    if (next.kind !== previous.kind || next.projectId !== previous.projectId) {
      return fail("発注後は、契約の種類とプロジェクトを変えられません");
    }
  }
  if (next.status !== "draft") {
    if (next.kind === "quasi_mandate" && next.plannedHours === undefined) {
      return fail("準委任では、予定の合計時間を入力してください");
    }
    if (!next.orderedOn) return fail("発注日を入力してください");
    if (next.amount === undefined) return fail("発注額を入力してください");
  }
  if (next.status === "cancelled" && next.settledAmount === undefined) {
    return fail("中止には精算額が必要です（0円も入力できます）");
  }
  return ok;
}

const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["ordered"],
  ordered: ["closed", "cancelled"],
  closed: [],
  cancelled: [],
};

export function checkOrderStatus(
  order: PurchaseOrder,
  status: OrderStatus,
  deliverables: Deliverable[]
): Result<void> {
  if (!NEXT_STATUS[order.status].includes(status)) return fail("この状態には変更できません");
  if (status === "closed") {
    const own = deliverables.filter((d) => d.purchaseOrderId === order.id);
    if (own.length === 0 && order.kind === "fixed") return fail("成果物がないため、完了にできません");
    if (own.some((d) => !d.acceptedOn)) return fail("すべての成果物を検収してから完了にしてください");
  }
  return ok;
}

export function checkReport(report: MonthlyReport, others: MonthlyReport[]): Result<void> {
  if (!/^\d{4}-\d{2}-01$/.test(report.month) || !isIsoDate(report.month)) {
    return fail("対象の月を入力してください");
  }
  if (!Number.isFinite(report.hours) || report.hours < 0) return fail("時間を入力してください");
  if (!isAmount(report.amount)) return fail(AMOUNT_MESSAGE);
  const duplicate = others.some(
    (r) =>
      r.id !== report.id &&
      r.purchaseOrderId === report.purchaseOrderId &&
      r.month === report.month
  );
  return duplicate ? fail("その月の報告はすでにあります") : ok;
}

export function checkChange(next: ChangeOrder, all: ChangeOrder[]): Result<void> {
  const previous = all.find((c) => c.id === next.id);
  if (previous?.status === "agreed") {
    return fail("合意した変更は書き換えられません。打ち消す変更を登録してください");
  }
  if (!next.title.trim()) return fail("件名を入力してください");
  if (!isDelta(next.amountDelta)) return fail("金額の増減は整数（円）で入力してください");
  if (!optionalDatesValid(next.newDueDate, next.agreedOn)) return fail("日付が正しくありません");
  if (next.side === "partner" && !next.purchaseOrderId) return fail("発注を選んでください");
  if (next.clientChangeId) {
    const client = all.find((c) => c.id === next.clientChangeId);
    if (client?.side !== "client" || client.projectId !== next.projectId) {
      return fail("結び付ける顧客との変更を選び直してください");
    }
  }
  if (next.status === "agreed" && (!next.agreedOn || next.amountDelta === undefined)) {
    return fail("合意には、合意日と金額の増減（0円も可）が必要です");
  }
  return ok;
}

export function checkExpense(e: Expense): Result<void> {
  if (!e.title.trim()) return fail("件名を入力してください");
  if (!isIsoDate(e.date)) return fail("日付を入力してください");
  return isAmount(e.amount) ? ok : fail(AMOUNT_MESSAGE);
}

// The agreed change with the latest agreement date wins; on the same day the
// one registered later.
export function getCurrentDue(baseDue: string, changes: ChangeOrder[]): string {
  let latest: ChangeOrder | undefined;
  for (const c of changes) {
    if (c.status !== "agreed" || !c.newDueDate) continue;
    if (!latest || (c.agreedOn ?? "") >= (latest.agreedOn ?? "")) latest = c;
  }
  return latest?.newDueDate ?? baseDue;
}

export const getOrderDue = (order: PurchaseOrder, changes: ChangeOrder[]) =>
  getCurrentDue(
    order.dueDate,
    changes.filter((c) => c.side === "partner" && c.purchaseOrderId === order.id)
  );

export const getSalesDue = (contract: SalesContract, changes: ChangeOrder[]) =>
  getCurrentDue(
    contract.deliveryDue,
    changes.filter((c) => c.side === "client" && c.projectId === contract.projectId)
  );

// Deliverables' reported progress, weighted. Undefined until any is entered.
export function getOrderProgress(
  orderId: string,
  deliverables: Deliverable[],
  tasks: Task[]
): number | undefined {
  const items = deliverables
    .filter((d) => d.purchaseOrderId === orderId)
    .map((d) => {
      const task = tasks.find((t) => t.id === d.taskId);
      return { weight: d.weight, pct: task?.workStatus === "done" ? 100 : task?.progressPct };
    });
  if (items.every((i) => i.pct === undefined)) return undefined;
  const weight = items.reduce((s, i) => s + i.weight, 0);
  return weight > 0 ? items.reduce((s, i) => s + i.weight * (i.pct ?? 0), 0) / weight : undefined;
}

export function getHoursConsumedPct(
  order: PurchaseOrder,
  reports: MonthlyReport[]
): number | undefined {
  if (order.kind !== "quasi_mandate" || !order.plannedHours) return undefined;
  const hours = reports
    .filter((r) => r.purchaseOrderId === order.id)
    .reduce((s, r) => s + r.hours, 0);
  return (roundHours(hours) / order.plannedHours) * 100;
}

export const hoursLabel = (pct: number) => (pct > 100 ? "超過" : pct >= 80 ? "残りわずか" : "");

export type ContractWarning = { kind: "unagreed" | "own_cost" | "due"; message: string };

export function findContractWarnings(data: ContractData, projectId: string): ContractWarning[] {
  const changes = data.changeOrders.filter((c) => c.projectId === projectId);
  const out: ContractWarning[] = [];
  for (const c of changes) {
    if (c.side !== "partner" || c.status !== "agreed") continue;
    const client = changes.find((x) => x.id === c.clientChangeId);
    if (client && client.status !== "agreed") {
      out.push({ kind: "unagreed", message: `顧客と未合意：${c.title}` });
    }
    if (!client && (c.amountDelta ?? 0) > 0) {
      out.push({ kind: "own_cost", message: `当社の負担：${c.title}` });
    }
  }
  const contract = data.salesContracts.find((s) => s.projectId === projectId);
  if (contract) {
    const due = getSalesDue(contract, changes);
    for (const order of data.purchaseOrders) {
      if (order.projectId !== projectId || order.status === "cancelled") continue;
      if (getOrderDue(order, changes) > due) {
        out.push({ kind: "due", message: `納期の逆転：${order.title}の納期が受注の納期より後です` });
      }
    }
  }
  return out;
}

// Contract records that must not be lost when a project is deleted.
export function hasContractRecords(data: ContractData, projectId: string): boolean {
  return (
    data.salesContracts.some((s) => s.projectId === projectId) ||
    data.purchaseOrders.some((o) => o.projectId === projectId && o.status !== "draft") ||
    data.changeOrders.some((c) => c.projectId === projectId)
  );
}
