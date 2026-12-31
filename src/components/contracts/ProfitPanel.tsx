import { usePlannerStore } from "@/store/usePlannerStore";
import { findContractWarnings } from "@/lib/contracts";
import { getForecastCost } from "@/lib/projectFinance";
import { getProfit, Profit } from "@/lib/profitability";
import { Project } from "@/types";
import { Card, yen } from "@/components/contracts/fields";

export function ProfitPanel({ project, today }: { project: Project; today: string }) {
  const data = usePlannerStore();
  const input = {
    data,
    projectId: project.id,
    internalForecastCost: getForecastCost(data.tasks, data.members, project.id, today),
    budget: project.budgetJpy,
  };
  const current = getProfit({ ...input, includeNegotiating: false });
  const pending = getProfit({ ...input, includeNegotiating: true });
  const warnings = findContractWarnings(data, project.id);
  const target = project.targetMarginRate;
  const below = (p: Profit) =>
    target !== undefined && p.marginRate !== undefined && p.marginRate < target;
  const rate = (p: Profit) => (p.marginRate === undefined ? "−" : `${p.marginRate.toFixed(1)}%`);
  const rows: [string, (p: Profit) => string][] = [
    ["売上", (p) => yen(p.revenue)],
    ["社内の原価", (p) => yen(p.internalCost)],
    ["発注の見込み", (p) => yen(p.orderCost)],
    ["その他の費用", (p) => yen(p.expense)],
    ["見込み利益", (p) => yen(p.profit)],
    ["見込み利益率", rate],
  ];

  return (
    <Card title="採算の見通し">
      {current.basis === "budget" && (
        <p className="text-xs text-amber-700">受注が未登録のため、プロジェクトの予算で計算しています</p>
      )}
      {current.includesDraft && <p className="text-xs text-amber-700">下書きの発注を含みます</p>}
      {pending.missingAmounts > 0 && (
        <p className="text-xs text-amber-700">
          金額が未入力のものが{pending.missingAmounts}件あり、合計に含まれていません
        </p>
      )}
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b text-gray-500">
            <th className="py-1 text-left font-medium">項目</th>
            <th className="py-1 text-right font-medium">見込み</th>
            <th className="py-1 text-right font-medium">協議中を含む</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-b last:border-0">
              <th className="py-1 text-left font-normal">{label}</th>
              {[current, pending].map((p, i) => (
                <td
                  key={i}
                  className={`py-1 text-right ${label.startsWith("見込み利益") && (p.profit < 0 || below(p)) ? "font-semibold text-red-600" : ""}`}
                >
                  {value(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {below(current) && <p className="text-xs text-red-600">目標利益率 {target}% を下回っています</p>}
      {warnings.map((w) => (
        <p key={w.message} className="text-xs text-red-600">⚠ {w.message}</p>
      ))}
    </Card>
  );
}
