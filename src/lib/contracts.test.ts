import { describe, expect, it } from "vitest";
import {
  checkChange,
  checkExpense,
  checkOrder,
  checkOrderStatus,
  checkReport,
  checkSalesContract,
  emptyContracts,
  findContractWarnings,
  getCurrentDue,
  getHoursConsumedPct,
  getOrderProgress,
  hasContractRecords,
  hoursLabel,
} from "@/lib/contracts";
import { ChangeOrder, PurchaseOrder } from "@/types/contracts";
import { Task } from "@/types";

const order: PurchaseOrder = {
  id: "o1", projectId: "p1", partnerId: "c1", title: "開発", kind: "fixed",
  status: "ordered", amount: 4_000_000, orderedOn: "2026-04-01",
  startDate: "2026-04-01", dueDate: "2026-06-05",
};
const change = (patch: Partial<ChangeOrder>): ChangeOrder => ({
  id: "x", projectId: "p1", side: "client", title: "追加", status: "proposed", ...patch,
});

describe("contract checks", () => {
  it("CTR-01 rejects a sales contract without a client, date or whole-yen amount", () => {
    const base = { projectId: "p1", clientName: "A社", deliveryDue: "2026-06-30" };
    expect(checkSalesContract(base).ok).toBe(true);
    expect(checkSalesContract({ ...base, clientName: " " }).ok).toBe(false);
    expect(checkSalesContract({ ...base, deliveryDue: "" }).ok).toBe(false);
    expect(checkSalesContract({ ...base, amount: 1.5 }).ok).toBe(false);
    expect(checkSalesContract({ ...base, amount: -1 }).ok).toBe(false);
  });

  it("CTR-02 requires a date and amount to place an order, and hours for quasi-mandate", () => {
    const draft: PurchaseOrder = { ...order, status: "draft", amount: undefined, orderedOn: undefined };
    expect(checkOrder(draft).ok).toBe(true);
    expect(checkOrder({ ...draft, status: "ordered" }).ok).toBe(false);
    expect(checkOrder(order).ok).toBe(true);
    expect(checkOrder({ ...order, kind: "quasi_mandate" }).ok).toBe(false);
    expect(checkOrder({ ...order, startDate: "2026-07-01" }).ok).toBe(false);
  });

  it("CTR-03 keeps the amount and due date of a placed order", () => {
    expect(checkOrder({ ...order, title: "改名" }, order).ok).toBe(true);
    expect(checkOrder({ ...order, amount: 1 }, order).ok).toBe(false);
    expect(checkOrder({ ...order, dueDate: "2026-07-01" }, order).ok).toBe(false);
  });

  it("CTR-04 moves the status one way, closing only when everything is accepted", () => {
    const d = { id: "d1", purchaseOrderId: "o1", taskId: "t1", weight: 1 };
    expect(checkOrderStatus(order, "draft", []).ok).toBe(false);
    expect(checkOrderStatus(order, "closed", []).ok).toBe(false);
    expect(checkOrderStatus(order, "closed", [d]).ok).toBe(false);
    expect(checkOrderStatus(order, "closed", [{ ...d, acceptedOn: "2026-06-20" }]).ok).toBe(true);
    expect(checkOrderStatus({ ...order, kind: "quasi_mandate" }, "closed", []).ok).toBe(true);
    expect(checkOrder({ ...order, status: "cancelled" }).ok).toBe(false);
    expect(checkOrder({ ...order, status: "cancelled", settledAmount: 0 }).ok).toBe(true);
  });

  it("CTR-05 allows one report a month", () => {
    const report = { id: "r1", purchaseOrderId: "o1", month: "2026-04-01", hours: 10 };
    expect(checkReport(report, []).ok).toBe(true);
    expect(checkReport({ ...report, id: "r2" }, [report]).ok).toBe(false);
    expect(checkReport({ ...report, month: "2026-04-02" }, []).ok).toBe(false);
    expect(checkReport({ ...report, hours: NaN }, []).ok).toBe(false);
  });

  it("CTR-06 needs a date and amount to agree a change, and never rewrites it", () => {
    expect(checkChange(change({ status: "agreed" }), []).ok).toBe(false);
    const agreed = change({ status: "agreed", agreedOn: "2026-05-01", amountDelta: -100 });
    expect(checkChange(agreed, []).ok).toBe(true);
    expect(checkChange({ ...agreed, title: "直し" }, [agreed]).ok).toBe(false);
    expect(checkChange(change({ side: "partner" }), []).ok).toBe(false);
    const linked = change({ id: "y", side: "partner", purchaseOrderId: "o1", clientChangeId: "none" });
    expect(checkChange(linked, []).ok).toBe(false);
    expect(checkExpense({ id: "e", projectId: "p1", category: "other", title: "", date: "2026-04-01", confirmed: false }).ok).toBe(false);
  });

  it("CTR-07 takes the due date of the latest agreed change", () => {
    const list = [
      change({ status: "agreed", agreedOn: "2026-05-10", newDueDate: "2026-07-01" }),
      change({ status: "agreed", agreedOn: "2026-05-01", newDueDate: "2026-08-01" }),
      change({ status: "proposed", newDueDate: "2026-09-01" }),
    ];
    expect(getCurrentDue("2026-06-30", list)).toBe("2026-07-01");
    expect(getCurrentDue("2026-06-30", [])).toBe("2026-06-30");
  });

  it("CTR-08 weights the reported progress of deliverables", () => {
    const deliverables = [
      { id: "d1", purchaseOrderId: "o1", taskId: "t1", weight: 3 },
      { id: "d2", purchaseOrderId: "o1", taskId: "t2", weight: 1 },
    ];
    const task = (id: string, progressPct?: number) => ({ id, progressPct, workStatus: "doing" }) as Task;
    expect(getOrderProgress("o1", deliverables, [task("t1"), task("t2")])).toBeUndefined();
    expect(getOrderProgress("o1", deliverables, [task("t1", 40), task("t2", 80)])).toBe(50);
  });

  it("CTR-09 labels the consumed hours of a quasi-mandate order", () => {
    const quasi = { ...order, kind: "quasi_mandate" as const, plannedHours: 320 };
    const reports = [130, 135].map((hours, i) => ({ id: `r${i}`, purchaseOrderId: "o1", month: `2026-0${i + 4}-01`, hours }));
    const pct = getHoursConsumedPct(quasi, reports)!;
    expect(pct).toBeCloseTo(82.8, 1);
    expect([hoursLabel(pct), hoursLabel(100.1), hoursLabel(79)]).toEqual(["残りわずか", "超過", ""]);
    expect(getHoursConsumedPct(order, reports)).toBeUndefined();
  });

  it("CTR-10 warns about unagreed changes, own costs and reversed due dates", () => {
    const data = {
      ...emptyContracts(),
      salesContracts: [{ projectId: "p1", clientName: "A社", deliveryDue: "2026-06-01" }],
      purchaseOrders: [order],
      changeOrders: [
        change({ id: "c" }),
        change({ id: "a", title: "A", side: "partner", purchaseOrderId: "o1", clientChangeId: "c", status: "agreed" }),
        change({ id: "b", title: "B", side: "partner", purchaseOrderId: "o1", amountDelta: 10, status: "agreed" }),
      ],
    };
    expect(findContractWarnings(data, "p1").map((w) => w.kind)).toEqual(["unagreed", "own_cost", "due"]);
    expect(hasContractRecords(data, "p1")).toBe(true);
    expect(hasContractRecords(data, "p2")).toBe(false);
  });
});
