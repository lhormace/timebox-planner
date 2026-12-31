import * as XLSX from "xlsx";
import { format, parseISO } from "date-fns";
import { Member, Project, Task } from "@/types";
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
  today: string
) {
  const projectTasks = getProjectTasks(tasks, project.id);
  const finance = getProjectFinance(tasks, members, project, today);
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

export function exportProjectReport(project: Project, tasks: Task[], members: Member[]) {
  const wb = XLSX.utils.book_new();
  const sheets = buildReportRows(project, tasks, members, toIsoDate(new Date()));
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet<unknown>(rows), name);
  }
  const stamp = format(new Date(), "yyyyMMdd-HHmm");
  XLSX.writeFile(wb, `${project.name}_report_${stamp}.xlsx`);
}
