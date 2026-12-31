import { describe, expect, it } from "vitest";
import { emptyContracts } from "@/lib/contracts";
import { getProfit } from "@/lib/profitability";
import { ChangeOrder, ContractData, PurchaseOrder } from "@/types/contracts";

const order = (patch: Partial<PurchaseOrder>): PurchaseOrder => ({
  id: "o1", projectId: "p1", partnerId: "c1", title: "開発", kind: "fixed", status: "ordered",
  amount: 4_000_000, startDate: "2026-04-01", dueDate: "2026-06-30", ...patch,
});
const change = (id: string, patch: Partial<ChangeOrder>): ChangeOrder => ({
  id, projectId: "p1", side: "client", title: id, status: "agreed", ...patch,
});
const data: ContractData = {
  ...emptyContracts(),
  salesContracts: [{ projectId: "p1", clientName: "A社", amount: 10_000_000, deliveryDue: "2026-06-30" }],
  purchaseOrders: [order({}), order({ id: "o2", kind: "quasi_mandate", amount: 1_500_000 })],
  monthlyReports: [600_000, 700_000].map((amount, i) => ({
    id: `r${i}`, purchaseOrderId: "o2", month: `2026-0${i + 4}-01`, hours: 130, amount,
  })),
  changeOrders: [
    change("a", { amountDelta: 500_000 }),
    change("b", { amountDelta: 300_000, status: "negotiating" }),
    change("c", { side: "partner", purchaseOrderId: "o1", amountDelta: 300_000 }),
    change("d", { side: "partner", purchaseOrderId: "o1", amountDelta: 400_000, status: "proposed" }),
    change("e", { amountDelta: 9_999_999, status: "rejected" }),
  ],
  expenses: [{ id: "e1", projectId: "p1", category: "travel", title: "旅費", amount: 200_000, date: "2026-04-10", confirmed: true }],
};
const base = { data, projectId: "p1", internalForecastCost: 2_000_000, includeNegotiating: false };

describe("profitability", () => {
  it("PRF-01 matches the worked example", () => {
    expect(getProfit(base)).toMatchObject({
      revenue: 10_500_000, orderCost: 5_800_000, expense: 200_000, profit: 2_500_000,
      basis: "contract", missingAmounts: 0, includesDraft: false,
    });
    expect(getProfit(base).marginRate).toBeCloseTo(23.8, 1);
  });

  it("PRF-02 adds changes under negotiation in the second column", () => {
    const pending = getProfit({ ...base, includeNegotiating: true });
    expect(pending).toMatchObject({ revenue: 10_800_000, orderCost: 6_200_000, profit: 2_400_000 });
    expect(pending.marginRate).toBeCloseTo(22.2, 1);
  });

  it("PRF-03 uses the settled amount of cancelled orders and reports of closed ones", () => {
    const changed = {
      ...data,
      purchaseOrders: [
        order({ status: "cancelled", settledAmount: 100_000 }),
        order({ id: "o2", kind: "quasi_mandate", status: "closed", amount: 1_500_000 }),
      ],
      monthlyReports: [
        ...data.monthlyReports,
        { id: "r9", purchaseOrderId: "o2", month: "2026-06-01", hours: 1 },
      ],
    };
    expect(getProfit({ ...base, data: changed })).toMatchObject({ orderCost: 1_400_000, missingAmounts: 1 });
  });

  it("PRF-04 falls back to the budget, and flags drafts and missing amounts", () => {
    const changed = { ...emptyContracts(), purchaseOrders: [order({ status: "draft", amount: undefined })] };
    expect(getProfit({ ...base, data: changed, budget: 3_000_000 })).toMatchObject({
      basis: "budget", revenue: 3_000_000, includesDraft: true, missingAmounts: 1,
    });
    expect(getProfit({ ...base, data: emptyContracts() }).marginRate).toBeUndefined();
  });
});
