import * as XLSX from "xlsx";
import { format, parseISO } from "date-fns";
import { Member, PlannerSettings, Project, Task } from "@/types";
import { ContractData } from "@/types/contracts";
import { getAcceptanceDays, getAcceptanceState, ACCEPTANCE_LABEL, roundsOf } from "@/lib/acceptance";
import { getOrderDue, getOrderProgress } from "@/lib/contracts";
import { getProfit } from "@/lib/profitability";
import {
  getCompletionDate,
  getPlacedHours,
  getTaskStatus,
  TASK_STATUS_LABEL,
} from "@/lib/planner";
import {
  getProjectTasks,
  isTaskWithinProjectWindow,
  getProjectFinance,
  getForecastCost,
  getPlacementRate,
  getProjectVariance,
  getProjectMemberBreakdown,
} from "@/lib/projectFinance";
import { toIsoDate } from "@/lib/dates";
import { getTaskVariance } from "@/lib/variance";
import { getMemberFullName } from "@/lib/member";

function dateLabel(iso: string | undefined): string {
  return iso ? format(parseISO(iso), "yyyy-MM-dd") : "";
}

const round1 = (n: number | undefined) => (n === undefined ? "" : Math.round(n * 10) / 10);

// The contents of each sheet, kept apart from writing the file.
export function buildReportRows(
  project: Project,
  tasks: Task[],
  members: Member[],
  today: string,
  contracts?: ContractData
) {
  const projectTasks = getProjectTasks(tasks, project.id);
  const finance = getProjectFinance(tasks, members, project, today, contracts);
  const variance = getProjectVariance(tasks, project.id, today);
  const placementRate = getPlacementRate(tasks, project.id);
  const memberBreakdown = getProjectMemberBreakdown(tasks, members, project.id);

  const overviewRows = [
    ["プロジェクト名", project.name],
    ["プロジェクト憲章", project.charter ?? ""],
    ["開始日", dateLabel(project.startDate)],
    ["終了日", dateLabel(project.endDate)],
    [],
    ["配置率(%)", Math.round(placementRate * 10) / 10],
    ["配置原価(円・足し直し分を含む)", Math.round(finance.cost)],
    ["予算(円)", finance.budget ?? ""],
    ...(finance.basis === "contract" || finance.orderCost + finance.expense !== 0
      ? [
          ["売上(円)", finance.revenue ?? ""],
          ["発注の見込み(円)", finance.orderCost],
          ["その他の費用(円)", finance.expense],
        ]
      : []),
    ["損益(円)", finance.margin !== undefined ? Math.round(finance.margin) : ""],
    ["利益率(%)", finance.marginRate !== undefined ? Math.round(finance.marginRate * 10) / 10 : ""],
    ["損益分岐", finance.breakEven === undefined ? "" : finance.breakEven ? "黒字" : "赤字"],
    ["目標利益率(%)", finance.targetMarginRate ?? ""],
    ["目標達成", finance.meetsTarget === undefined ? "" : finance.meetsTarget ? "達成" : "未達"],
    [],
    ["見積(h)", variance.estimated],
    ["消化工数(h)", variance.actual],
    ["消化率(%)", round1(variance.consumedPct)],
    ["進捗率(%)", round1(variance.progressPct)],
    ["進捗率が未入力のタスク数", variance.progressMissing],
    ["完了見込み工数(h)", variance.forecast],
    ["見積との差(h)", variance.forecastDiff],
    ["実績原価(円)", Math.round(finance.actualCost)],
    ["見込み原価(円)", Math.round(finance.forecastCost)],
  ];
  const taskRows = [
    ["タスク名", "担当者", "見積時間(h)", "配置時間(h)", "期限", "完了予定日", "ステータス", "状況", "期間内か", "実績(h)", "消化率(%)", "進捗率(%)", "完了見込み(h)", "見積との差(h)"],
    ...projectTasks.map((t) => {
      const assignees = members
        .filter((m) => t.memberIds?.includes(m.id))
        .map((m) => getMemberFullName(m))
        .join("・");
      const status = getTaskStatus(t, today);
      const v = getTaskVariance(t, today);
      const completion = getCompletionDate(t);
      return [
        t.title,
        assignees,
        t.estimatedHours,
        getPlacedHours(t),
        dateLabel(t.deadline),
        dateLabel(completion),
        t.workStatus === "done" ? "完了" : t.workStatus === "todo" ? "未着手" : "処理中",
        t.workStatus === "done" ? "完了" : TASK_STATUS_LABEL[status],
        isTaskWithinProjectWindow(t, project) ? "期間内" : "期間外",
        v.actual,
        round1(v.consumedPct),
        round1(v.progressPct),
        v.forecast,
        v.forecastDiff,
      ];
    }),
  ];
  const memberRows = [
    ["担当者", "予定時間(h)", "実績時間(h)", "差分(%)", "実績原価(円)"],
    ...memberBreakdown.map((row) => {
      const variance =
        row.actualHours !== undefined && row.plannedRecorded > 0
          ? Math.round(((row.actualHours - row.plannedRecorded) / row.plannedRecorded) * 1000) / 10
          : "";
      return [
        getMemberFullName(row.member),
        row.plannedHours,
        row.actualHours ?? "",
        variance,
        Math.round(row.cost),
      ];
    }),
  ];
  return { 概要: overviewRows, タスク一覧: taskRows, メンバー別工数: memberRows };
}

const CAUSE = { undecided: "未判定", partner: "協力会社", own: "当社", spec_change: "仕様変更" };
const SEVERITY = { critical: "重大", major: "中", minor: "軽微" };
const DEFECT_STATUS = { open: "対応中", fixed: "修正済み", verified: "確認済み", wont_fix: "対応しない" };
const ORDER_STATUS = { draft: "下書き", ordered: "発注済み", closed: "完了", cancelled: "中止" };
const CHANGE_STATUS = { proposed: "起案", negotiating: "協議中", agreed: "合意", rejected: "却下" };

export function buildContractRows(
  project: Project,
  data: ContractData & { tasks: Task[]; members: Member[]; settings: PlannerSettings },
  today: string,
  includeAmounts: boolean
): Record<string, unknown[][]> {
  const money = (...cells: unknown[]) => (includeAmounts ? cells : []);
  const orders = data.purchaseOrders.filter((o) => o.projectId === project.id);
  const orderOf = (id?: string) => orders.find((o) => o.id === id);
  const deliverables = data.deliverables.filter((d) => orderOf(d.purchaseOrderId));
  const titleOf = (taskId?: string) => data.tasks.find((t) => t.id === taskId)?.title ?? "";

  const orderRows = [
    ["件名", "協力会社", "契約", "状態", "納期", "成果物", "受入の状態", "進捗率(%)", "納品の遅れ(日)", "差し戻し(回)", ...money("発注額(円)")],
    ...orders.flatMap((o) => {
      const own = deliverables.filter((d) => d.purchaseOrderId === o.id);
      const due = getOrderDue(o, data.changeOrders);
      return (own.length > 0 ? own : [undefined]).map((d) => {
        const days = d && getAcceptanceDays(due, roundsOf(data.submissions, d.id), data.settings, today);
        return [
          o.title,
          data.partners.find((p) => p.id === o.partnerId)?.name ?? "",
          o.kind === "fixed" ? "請負" : "準委任",
          ORDER_STATUS[o.status],
          due,
          titleOf(d?.taskId),
          d ? ACCEPTANCE_LABEL[getAcceptanceState(d, data.submissions)] : "",
          round1(getOrderProgress(o.id, data.deliverables, data.tasks)),
          days?.lateDays ?? "",
          days?.rejectedCount ?? "",
          ...money(o.amount ?? ""),
        ];
      });
    }),
  ];
  const defectRows = [
    ["成果物", "件名", "重さ", "原因", "状態", "期限", "登録日", "完了日"],
    ...data.defects.flatMap((x) => {
      const d = deliverables.find((y) => y.id === x.deliverableId);
      return d
        ? [[titleOf(d.taskId), x.title, SEVERITY[x.severity], CAUSE[x.cause], DEFECT_STATUS[x.status], x.dueOn ?? "", x.createdOn, x.closedOn ?? ""]]
        : [];
    }),
  ];
  const changeRows = [
    ["相手", "発注", "件名", "状態", "合意日", "新しい納期", ...money("金額の増減(円)")],
    ...data.changeOrders
      .filter((c) => c.projectId === project.id)
      .map((c) => [
        c.side === "client" ? "顧客" : "協力会社",
        orderOf(c.purchaseOrderId)?.title ?? "",
        c.title,
        CHANGE_STATUS[c.status],
        c.agreedOn ?? "",
        c.newDueDate ?? "",
        ...money(c.amountDelta ?? ""),
      ]),
  ];
  const sheets: Record<string, unknown[][]> = { 発注: orderRows, 不具合: defectRows, 変更: changeRows };
  if (includeAmounts) {
    const input = {
      data,
      projectId: project.id,
      internalForecastCost: getForecastCost(data.tasks, data.members, project.id, today),
      budget: project.budgetJpy,
    };
    const a = getProfit({ ...input, includeNegotiating: false });
    const b = getProfit({ ...input, includeNegotiating: true });
    sheets["採算"] = [
      ["項目", "見込み", "協議中を含む"],
      ["売上", a.revenue, b.revenue],
      ["社内の原価", a.internalCost, b.internalCost],
      ["発注の見込み", a.orderCost, b.orderCost],
      ["その他の費用", a.expense, b.expense],
      ["見込み利益", a.profit, b.profit],
      ["見込み利益率(%)", round1(a.marginRate), round1(b.marginRate)],
      ["金額が未入力の件数", a.missingAmounts, b.missingAmounts],
    ];
  }
  return sheets;
}

// Rows of the overview and member sheets that reveal money.
const MONEY_LABEL = /円|利益|損益|原価|予算/;

export function withoutAmounts(sheets: ReturnType<typeof buildReportRows>) {
  return {
    ...sheets,
    概要: sheets.概要.filter((row) => !MONEY_LABEL.test(String(row[0] ?? ""))),
    メンバー別工数: sheets.メンバー別工数.map((row) => row.slice(0, -1)),
  };
}

export function exportProjectReport(
  project: Project,
  tasks: Task[],
  members: Member[],
  contracts?: ContractData & { settings: PlannerSettings },
  includeAmounts = true
) {
  const wb = XLSX.utils.book_new();
  const today = toIsoDate(new Date());
  const report = buildReportRows(project, tasks, members, today, contracts);
  const sheets = {
    ...(includeAmounts ? report : withoutAmounts(report)),
    // Contract sheets appear only for projects that have contract records.
    ...(contracts &&
    [contracts.salesContracts, contracts.purchaseOrders, contracts.changeOrders, contracts.expenses]
      .some((list) => list.some((x) => x.projectId === project.id))
      ? buildContractRows(project, { ...contracts, tasks, members }, today, includeAmounts)
      : {}),
  };
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet<unknown>(rows), name);
  }
  const stamp = format(new Date(), "yyyyMMdd-HHmm");
  XLSX.writeFile(wb, `${project.name}_report_${stamp}.xlsx`);
}
