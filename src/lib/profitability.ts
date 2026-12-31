import { ChangeOrder, ContractData, PurchaseOrder } from "@/types/contracts";

export type Profit = {
  revenue: number;
  internalCost: number;
  orderCost: number;
  expense: number;
  profit: number;
  marginRate?: number;
  basis: "contract" | "budget";
  missingAmounts: number; // entries without an amount, left out of the sums
  includesDraft: boolean;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function getProfit(input: {
  data: ContractData;
  projectId: string;
  internalForecastCost: number;
  budget?: number;
  includeNegotiating: boolean;
}): Profit {
  const { data, projectId, budget, includeNegotiating } = input;
  let missingAmounts = 0;
  const amount = (value: number | undefined) => {
    if (value === undefined) missingAmounts += 1;
    return value ?? 0;
  };
  const counted = (c: ChangeOrder) =>
    c.status === "agreed" ||
    (includeNegotiating && (c.status === "proposed" || c.status === "negotiating"));
  const changes = data.changeOrders.filter((c) => c.projectId === projectId && counted(c));

  const contract = data.salesContracts.find((s) => s.projectId === projectId);
  const revenue =
    (contract ? amount(contract.amount) : (budget ?? 0)) +
    sum(changes.filter((c) => c.side === "client").map((c) => amount(c.amountDelta)));

  const orders = data.purchaseOrders.filter((o) => o.projectId === projectId);
  const costOf = (order: PurchaseOrder) => {
    if (order.status === "cancelled") return amount(order.settledAmount);
    const agreed =
      amount(order.amount) +
      sum(
        changes
          .filter((c) => c.side === "partner" && c.purchaseOrderId === order.id)
          .map((c) => amount(c.amountDelta))
      );
    if (order.kind === "fixed") return agreed;
    const reports = data.monthlyReports.filter((r) => r.purchaseOrderId === order.id);
    const settled = sum(reports.map((r) => r.amount ?? 0));
    if (order.status !== "closed") return Math.max(agreed, settled);
    missingAmounts += reports.filter((r) => r.amount === undefined).length;
    return settled;
  };
  const orderCost = sum(orders.map(costOf));
  const expense = sum(
    data.expenses.filter((e) => e.projectId === projectId).map((e) => amount(e.amount))
  );
  const internalCost = Math.round(input.internalForecastCost);
  const profit = revenue - internalCost - orderCost - expense;
  return {
    revenue,
    internalCost,
    orderCost,
    expense,
    profit,
    marginRate: revenue !== 0 ? (profit / revenue) * 100 : undefined,
    basis: contract ? "contract" : "budget",
    missingAmounts,
    includesDraft: orders.some((o) => o.status === "draft"),
  };
}
