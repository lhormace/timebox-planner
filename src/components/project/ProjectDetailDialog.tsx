"use client";

import { useState } from "react";

import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Project } from "@/types";
import { getCompletionDate, getPlacedHours, getTaskStatus, TASK_STATUS_LABEL } from "@/lib/planner";
import {
  getProjectTasks,
  isTaskWithinProjectWindow,
  getProjectFinance,
  getPlacementRate,
  getProjectVariance,
  getProjectMemberBreakdown,
  hasUnratedAssignee,
} from "@/lib/projectFinance";
import { toIsoDate } from "@/lib/dates";
import { getTaskVariance } from "@/lib/variance";
import { BaselinePanel } from "@/components/project/BaselinePanel";
import { TrendChart } from "@/components/project/TrendChart";
import { ConsumptionBar } from "@/components/task/ConsumptionBar";
import { VarianceSummary, diffColor, signed } from "@/components/task/VarianceSummary";
import { getMemberFullName } from "@/lib/member";
import { exportProjectReport } from "@/lib/excelExport";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const yen = (n: number) => `¥${Math.round(n).toLocaleString("ja-JP")}`;

const percent = (n: number | undefined) => (n === undefined ? "−" : `${Math.round(n * 10) / 10}%`);

type Props = {
  project: Project;
  onClose: () => void;
};

export function ProjectDetailDialog({ project, onClose }: Props) {
  const store = usePlannerStore();
  const { tasks, members } = store;
  const [includeAmounts, setIncludeAmounts] = useState(true);

  const today = toIsoDate(new Date());
  const [byDiff, setByDiff] = useState(false);
  const projectTasks = getProjectTasks(tasks, project.id);
  const finance = getProjectFinance(tasks, members, project, today, store);
  const placementRate = getPlacementRate(tasks, project.id);
  const unrated = hasUnratedAssignee(tasks, members, project.id);
  const memberBreakdown = getProjectMemberBreakdown(tasks, members, project.id);
  const sortedTasks = [...projectTasks].sort((a, b) => a.deadline.localeCompare(b.deadline));

  const projectVariance = getProjectVariance(tasks, project.id, today);
  const rows = sortedTasks.map((task) => ({ task, variance: getTaskVariance(task, today) }));
  if (byDiff) rows.sort((a, b) => b.variance.forecastDiff - a.variance.forecastDiff);

  const totalCost = finance.forecastCost + finance.orderCost + finance.expense;
  const budgetUsedPct =
    finance.revenue !== undefined && finance.revenue > 0
      ? Math.min(100, (totalCost / finance.revenue) * 100)
      : undefined;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: project.color }} />
            {project.name}
            <label className="ml-auto flex items-center gap-1 text-xs font-normal text-gray-500">
              <input type="checkbox" checked={includeAmounts} onChange={(e) => setIncludeAmounts(e.target.checked)} />
              金額を含める
            </label>
            <Button
              variant="outline"
              size="xs"
              className="mr-6"
              onClick={() => exportProjectReport(project, tasks, members, store, includeAmounts)}
            >
              Excel出力
            </Button>
          </DialogTitle>
        </DialogHeader>

        {project.charter && (
          <div className="text-xs text-gray-600 bg-gray-50 rounded px-3 py-2 whitespace-pre-wrap">
            {project.charter}
          </div>
        )}

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>
            期間:{" "}
            {project.startDate ? format(parseISO(project.startDate), "yyyy/M/d") : "未設定"} 〜{" "}
            {project.endDate ? format(parseISO(project.endDate), "yyyy/M/d") : "未設定"}
          </span>
        </div>

        {/* Status: progress / cost / margin / break-even */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-gray-50 rounded px-3 py-2">
            <p className="text-[11px] text-gray-500">配置率（実績入力があれば実績時間、なければ予定時間 ÷ 見積時間）</p>
            <p className={"text-lg font-bold " + (placementRate > 100 ? "text-amber-600" : "text-gray-800")}>
              {placementRate.toFixed(0)}%
            </p>
            <div className="mt-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
              <div
                className={cn("h-full rounded-full", placementRate > 100 ? "bg-amber-500" : "bg-indigo-500")}
                style={{ width: `${Math.min(100, placementRate)}%` }}
              />
            </div>
          </div>
          <div className="bg-gray-50 rounded px-3 py-2">
            <p className="text-[11px] text-gray-500">
              {finance.basis === "contract" ? "売上（受注額と合意した変更）" : "予算"} / 損益分岐点（見込み原価で判定）
            </p>
            <p className="text-lg font-bold text-gray-800">
              {finance.revenue !== undefined ? yen(finance.revenue) : "未設定"}
            </p>
            {budgetUsedPct !== undefined && (
              <div className="mt-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full",
                    (finance.meetsTarget ?? finance.breakEven) ? "bg-emerald-500" : "bg-red-500"
                  )}
                  style={{ width: `${budgetUsedPct}%` }}
                />
              </div>
            )}
          </div>
          <div className="bg-gray-50 rounded px-3 py-2">
            <p className="text-[11px] text-gray-500">
              利益率{finance.targetMarginRate !== undefined ? `（目標 ${finance.targetMarginRate}%）` : ""}
            </p>
            {finance.marginRate !== undefined ? (
              <p className={"text-lg font-bold " + (finance.marginRate >= 0 ? "text-emerald-600" : "text-red-600")}>
                {finance.marginRate >= 0 ? "+" : ""}
                {finance.marginRate.toFixed(1)}%
                <span className="text-xs font-normal text-gray-500 ml-1">
                  ({finance.margin! >= 0 ? "黒字" : "赤字"} {yen(Math.abs(finance.margin!))})
                </span>
              </p>
            ) : (
              <p className="text-lg font-bold text-gray-400">
                {finance.basis === "contract" ? "受注額未入力" : "予算未設定"}
              </p>
            )}
            {finance.orderCost + finance.expense !== 0 && (
              <p className="text-[11px] text-gray-500">
                社内の原価 {yen(finance.forecastCost)}・発注 {yen(finance.orderCost)}・その他 {yen(finance.expense)}
              </p>
            )}
            {finance.missingAmounts > 0 && (
              <p className="text-[11px] text-amber-600">金額が未入力の項目が{finance.missingAmounts}件あります</p>
            )}
            {finance.meetsTarget !== undefined && (
              <p className={"text-[11px] " + (finance.meetsTarget ? "text-emerald-600" : "text-red-600")}>
                {finance.meetsTarget ? "✓ 目標利益率を達成" : "✗ 目標利益率未達"}
              </p>
            )}
          </div>
        </div>

        <VarianceSummary variance={projectVariance} />
        <p className="text-[11px] text-gray-500">
          進捗率{" "}
          {projectVariance.progressPct === undefined
            ? "−"
            : `${Math.round(projectVariance.progressPct * 10) / 10}%`}
          （見積で重みづけ）
          {projectVariance.progressMissing > 0 && `・未入力 ${projectVariance.progressMissing}件`}
        </p>
        <dl className="grid grid-cols-3 gap-2">
          {[
            { label: "配置原価（足し直し分を含む）", value: finance.cost },
            { label: "実績原価", value: finance.actualCost },
            { label: "見込み原価（完了まで）", value: finance.forecastCost },
          ].map((c) => (
            <div key={c.label} className="rounded bg-gray-50 px-2 py-1.5">
              <dt className="text-[10px] text-gray-500">{c.label}</dt>
              <dd className="text-sm font-semibold text-gray-800">{yen(c.value)}</dd>
            </div>
          ))}
        </dl>

        {unrated && (
          <p className="text-[10px] text-amber-600">単価未設定の担当者を含みます（原価に未計上）</p>
        )}

        {/* Member workload breakdown */}
        <div className="grid gap-1.5">
          <p className="text-xs font-medium text-gray-500">メンバー別工数・コスト</p>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {memberBreakdown.length === 0 && (
              <p className="text-xs text-gray-400">配置がありません</p>
            )}
            {memberBreakdown.map(({ member, plannedHours, actualHours, plannedRecorded, cost }) => {
              const variancePct =
                actualHours !== undefined && plannedRecorded > 0
                  ? ((actualHours - plannedRecorded) / plannedRecorded) * 100
                  : undefined;
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between bg-gray-50 rounded px-3 py-1.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: member.color }} />
                    <span className="text-sm text-gray-800 truncate">{getMemberFullName(member)}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-gray-500 flex-shrink-0">
                    <span>予定 {plannedHours}h{actualHours !== undefined ? ` / 実績 ${actualHours}h` : ""}</span>
                    {variancePct !== undefined && (
                      <span className={variancePct <= 0 ? "text-emerald-600" : "text-red-600"}>
                        {variancePct >= 0 ? "+" : ""}
                        {variancePct.toFixed(0)}%
                      </span>
                    )}
                    <span>実績原価 {yen(cost)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tasks: variance, and whether they fit the project window */}
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-500">タスクごとの予実</p>
            <label className="flex items-center gap-1 text-[11px] text-gray-500">
              <input type="checkbox" checked={byDiff} onChange={(e) => setByDiff(e.target.checked)} />
              差の大きい順
            </label>
          </div>
          <div className="space-y-1 max-h-72 overflow-y-auto">
            {rows.length === 0 && <p className="text-xs text-gray-400">タスクがありません</p>}
            {rows.map(({ task: t, variance: v }) => {
              const withinWindow = isTaskWithinProjectWindow(t, project);
              const completion = getCompletionDate(t);
              return (
                <div key={t.id} className="rounded bg-gray-50 px-3 py-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="min-w-0 truncate text-sm text-gray-800">{t.title}</p>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {t.workStatus === "done" ? "完了" : TASK_STATUS_LABEL[getTaskStatus(t, today)]}
                      </Badge>
                      {withinWindow ? (
                        <Badge variant="outline" className="text-[10px] text-emerald-600">期間内</Badge>
                      ) : (
                        <Badge variant="destructive" className="text-[10px]">期間外</Badge>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-500">
                    期限 {format(parseISO(t.deadline), "M/d(E)", { locale: ja })} ・ 配置{" "}
                    {getPlacedHours(t)}/{t.estimatedHours}h ・ 完了予定{" "}
                    {completion ? format(parseISO(completion), "M/d(E)", { locale: ja }) : "未定"}
                  </p>
                  <p className="text-[11px] text-gray-600">
                    実績 {v.actual}h ・ 消化率 {percent(v.consumedPct)} ・ 進捗率 {percent(v.progressPct)} ・
                    完了見込み {v.forecast}h ・ 差{" "}
                    <span className={diffColor(v.forecastDiff)}>{signed(v.forecastDiff)}h</span>
                  </p>
                  <ConsumptionBar variance={v} />
                </div>
              );
            })}
          </div>
        </div>

        <BaselinePanel projectId={project.id} today={today} />
        <TrendChart projectId={project.id} today={today} />
      </DialogContent>
    </Dialog>
  );
}
