"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { addDays, subDays, format, parseISO, startOfToday } from "date-fns";
import { ja } from "date-fns/locale";
import { TimelineGrid } from "@/components/timeline/TimelineGrid";
import { ConsumptionPanel } from "@/components/timeline/ConsumptionPanel";
import { TaskDialog } from "@/components/task/TaskDialog";
import { TaskPlacementDialog } from "@/components/task/TaskPlacementDialog";
import { useServerStatus } from "@/store/serverSync";
import { getSupabase } from "@/lib/supabase";
import { ReminderBell } from "@/components/notification/ReminderBell";
import { CellAssignDialog } from "@/components/task/CellAssignDialog";
import { MemberDialog } from "@/components/member/MemberDialog";
import { ProjectDialog } from "@/components/project/ProjectDialog";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { StorageNotice } from "@/components/settings/StorageNotice";
import { withPartnerSchedule } from "@/lib/acceptance";
import { findViolations } from "@/lib/dependency";
import { toIsoDate } from "@/lib/dates";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getCompletionDate, getMemberFinishDate, isAtRisk, isPastDeadline } from "@/lib/planner";
import { APP_VERSION, COMMIT_DATE } from "@/lib/buildInfo";
import { VIEW_RANGES, ViewRangeKey } from "@/lib/viewRange";
import { cn } from "@/lib/utils";
import { getMemberFullName } from "@/lib/member";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const subscribeNothing = () => () => {};

export default function Home() {
  // The page is prerendered at build time, but today's date, the time zone and
  // the saved data are only known in the browser, so render the planner there.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return isClient ? <Planner /> : <div className="min-h-screen bg-gray-50" />;
}

function Planner() {
  const [startDate, setStartDate] = useState(startOfToday());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | undefined>();
  const [selectedDate, setSelectedDate] = useState<string | undefined>();
  const [placementTaskId, setPlacementTaskId] = useState<string | undefined>();
  const [editingTaskId, setEditingTaskId] = useState<string | undefined>();
  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [businessDaysOnly, setBusinessDaysOnly] = useState(false);
  const [projectFilterId, setProjectFilterId] = useState<string | undefined>();
  const [viewRangeKey, setViewRangeKey] = useState<ViewRangeKey>("week");
  const rangeDays = VIEW_RANGES.find((r) => r.key === viewRangeKey)?.days ?? 7;
  const viewRangeItems = Object.fromEntries(VIEW_RANGES.map((r) => [r.key, r.label]));

  const { tasks, projects, members, settings, dependencies, resetAll } = usePlannerStore();
  const contracts = usePlannerStore();
  const accountName = useServerStatus((s) => s.accountName);
  const scheduleTasks = withPartnerSchedule(tasks, contracts, settings, toIsoDate(new Date()));
  // Closed projects keep their records but raise no warnings.
  const closed = new Set(projects.filter((p) => p.closedOn).map((p) => p.id));
  const violations = findViolations(
    scheduleTasks.filter((t) => !closed.has(t.projectId)),
    dependencies,
    settings
  );

  const totalPlaced = tasks.reduce(
    (sum, t) => sum + t.placements.reduce((s, p) => s + p.hours, 0),
    0
  );
  const totalEstimated = tasks.reduce((sum, t) => sum + t.estimatedHours, 0);
  const today = toIsoDate(new Date());
  // Partner deliverables have no placements; their delays show on /contracts.
  const atRiskTasks = tasks.filter(
    (t) => t.kind !== "partner" && !closed.has(t.projectId) && isAtRisk(t, today)
  );

  const handleCellClick = (memberId: string, date: string) => {
    setSelectedMemberId(memberId);
    setSelectedDate(date);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold text-gray-900 whitespace-nowrap">Timebox Planner</h1>
          <span className="text-[10px] text-gray-400 whitespace-nowrap" title="デプロイ元コミットの日時">
            v{APP_VERSION} · {COMMIT_DATE ? format(parseISO(COMMIT_DATE), "yyyy-MM-dd HH:mm") : "unknown"}
          </span>
          <div className="flex flex-wrap gap-2">
            {projects.filter((p) => !p.closedOn).map((p) => {
              const selected = projectFilterId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProjectFilterId(selected ? undefined : p.id)}
                  title={selected ? "クリックで全プロジェクト表示に戻す" : `${p.name}のタスクのみ表示`}
                >
                  <Badge
                    style={{ backgroundColor: p.color }}
                    className={cn(
                      "text-white text-[10px] cursor-pointer transition-opacity",
                      projectFilterId && !selected && "opacity-40",
                      selected && "ring-2 ring-offset-1 ring-gray-800"
                    )}
                  >
                    {p.name}
                  </Badge>
                </button>
              );
            })}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          <span className="text-sm text-gray-500 whitespace-nowrap">
            配置済 <strong>{totalPlaced}h</strong> / 総見積 <strong>{totalEstimated}h</strong>
          </span>
          <Button variant="outline" size="sm" onClick={() => setProjectDialogOpen(true)}>
            プロジェクト管理
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMemberDialogOpen(true)}>
            メンバー管理
          </Button>
          <Link href="/tasks" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            タスク管理
          </Link>
          <Link href="/timesheet" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            週の実績入力
          </Link>
          <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
            設定
          </Button>
          <Link href="/gantt" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            ガント
          </Link>
          <Link href="/contracts" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            発注と受入
          </Link>
          <Link href="/help" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            ヘルプ
          </Link>
          <ReminderBell />
          {accountName && (
            <Button variant="outline" size="sm" onClick={() => void getSupabase().auth.signOut()}>
              ログアウト
            </Button>
          )}
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            + タスク追加
          </Button>
          {/* Resetting would delete the account's data on the server. */}
          {!accountName && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (confirm("すべてのデータを初期化します。よろしいですか？")) {
                  resetAll();
                }
              }}
            >
              データ初期化
            </Button>
          )}
        </div>
      </header>

      <StorageNotice />

      {/* Navigation */}
      <div className="bg-white border-b border-gray-200 px-6 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="outline" size="sm" onClick={() => setStartDate((d) => subDays(d, rangeDays))}>
          ← 過去へ
        </Button>
        <Button variant="outline" size="sm" onClick={() => setStartDate(startOfToday())}>
          今日
        </Button>
        <span className="text-sm text-gray-600 font-medium whitespace-nowrap">
          {format(startDate, "yyyy年M月d日")} 〜
        </span>
        <Button variant="outline" size="sm" onClick={() => setStartDate((d) => addDays(d, rangeDays))}>
          未来へ →
        </Button>

        <Select
          items={viewRangeItems}
          value={viewRangeKey}
          onValueChange={(v) => v && setViewRangeKey(v as ViewRangeKey)}
        >
          <SelectTrigger size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VIEW_RANGES.map((r) => (
              <SelectItem key={r.key} value={r.key}>{r.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <label className="ml-auto flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={businessDaysOnly}
            onChange={(e) => setBusinessDaysOnly(e.target.checked)}
            className="w-4 h-4 accent-indigo-500 cursor-pointer"
          />
          <span className="text-sm text-gray-600 whitespace-nowrap">営業日のみ表示</span>
        </label>
      </div>

      {/* Member legend */}
      <div className="px-6 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {members.filter((m) => !m.archivedAt).map((m) => {
          const finishDate = getMemberFinishDate(tasks, m.id);
          return (
            <div key={m.id} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 rounded-full" style={{ backgroundColor: m.color }} />
              <span className="text-xs text-gray-600">{getMemberFullName(m)}</span>
              <span className="text-[10px] text-gray-400">
                {finishDate
                  ? `〜${format(parseISO(finishDate), "M/d(E)", { locale: ja })}`
                  : "未配置"}
              </span>
            </div>
          );
        })}
        <span className="text-xs text-gray-400 ml-auto">空セル: タスクを配置　タスクブロック: 配置を管理</span>
      </div>

      {/* At-risk tasks banner */}
      {atRiskTasks.length > 0 && (
        <div className="mx-6 mb-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2">
          <p className="text-xs font-semibold text-red-700 mb-1">
            ⚠ 期限超過、期限に間に合わない、または未配置のタスク（{atRiskTasks.length}件）
          </p>
          <div className="flex flex-wrap gap-1.5">
            {atRiskTasks.map((t) => {
              const memberNames = members
                .filter((m) => t.memberIds?.includes(m.id))
                .map((m) => getMemberFullName(m))
                .join("・");
              const completion = getCompletionDate(t);
              return (
                <button
                  key={t.id}
                  onClick={() => setPlacementTaskId(t.id)}
                  className="text-[11px] bg-white border border-red-200 rounded px-2 py-0.5 text-red-700 hover:bg-red-100 transition-colors"
                >
                  {t.title}（{memberNames || "未定"}）— 期限{" "}
                  {format(parseISO(t.deadline), "M/d", { locale: ja })} /{" "}
                  {isPastDeadline(t, today)
                    ? "期限超過"
                    : completion
                    ? `完了予定 ${format(parseISO(completion), "M/d", { locale: ja })}`
                    : "未配置"}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {violations.length > 0 && (
        <div className="mx-6 mb-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2">
          <p className="mb-1 text-xs font-semibold text-amber-800">
            ⚠ 先行未完了のまま配置されたタスク（{violations.length}件）
          </p>
          <div className="flex flex-wrap gap-1.5">
            {violations.map((v) => {
              const title = (id: string) => tasks.find((t) => t.id === id)?.title ?? "不明";
              return (
                <button
                  key={`${v.predecessorId}-${v.successorId}`}
                  onClick={() => {
                    if (tasks.find((t) => t.id === v.successorId)?.kind !== "partner") {
                      setPlacementTaskId(v.successorId);
                    }
                  }}
                  className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] text-amber-800 hover:bg-amber-100"
                >
                  {title(v.successorId)}（先行: {title(v.predecessorId)}）—{" "}
                  {format(parseISO(v.earliest), "M/d(E)", { locale: ja })} 以降に開始できます
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ConsumptionPanel projectFilterId={projectFilterId} onTaskClick={setPlacementTaskId} />

      {/* Timeline */}
      <main className="px-6 pb-8">
        <TimelineGrid
          startDate={startDate}
          rangeDays={rangeDays}
          businessDaysOnly={businessDaysOnly}
          projectFilterId={projectFilterId}
          onCellClick={handleCellClick}
          onTaskClick={(taskId) => setPlacementTaskId(taskId)}
        />
      </main>

      <TaskDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />

      {selectedMemberId && selectedDate && (
        <CellAssignDialog
          memberId={selectedMemberId}
          date={selectedDate}
          onClose={() => {
            setSelectedMemberId(undefined);
            setSelectedDate(undefined);
          }}
        />
      )}

      {(() => {
        const task = placementTaskId ? tasks.find((t) => t.id === placementTaskId) : undefined;
        return task ? (
          <TaskPlacementDialog
            task={task}
            onClose={() => setPlacementTaskId(undefined)}
            onEdit={() => {
              setEditingTaskId(task.id);
              setPlacementTaskId(undefined);
            }}
          />
        ) : null;
      })()}

      {(() => {
        const task = editingTaskId ? tasks.find((t) => t.id === editingTaskId) : undefined;
        return task ? (
          <TaskDialog
            open
            task={task}
            onClose={() => setEditingTaskId(undefined)}
          />
        ) : null;
      })()}

      {memberDialogOpen && <MemberDialog onClose={() => setMemberDialogOpen(false)} />}
      {projectDialogOpen && <ProjectDialog onClose={() => setProjectDialogOpen(false)} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
