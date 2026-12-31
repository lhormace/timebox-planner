"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { toIsoDate } from "@/lib/dates";
import { getMemberFullName } from "@/lib/member";
import { getTaskStatus, isAtRisk, TASK_STATUS_LABEL } from "@/lib/planner";
import { emptyFilter, PRIORITY_LABEL, searchTasks, SortKey, sortTasks, TaskFilter } from "@/lib/taskSearch";
import { validateProgress } from "@/lib/validation";
import { getTaskVariance } from "@/lib/variance";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Priority, Task, WorkStatus } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReminderBell } from "@/components/notification/ReminderBell";
import { TaskDialog } from "@/components/task/TaskDialog";
import { TaskPlacementDialog } from "@/components/task/TaskPlacementDialog";
import { WorkStatusSelect } from "@/components/task/WorkStatusSelect";
import { diffColor, signed } from "@/components/task/VarianceSummary";

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-xs";

const COLUMNS: { key?: SortKey; label: string }[] = [
  { key: "title", label: "タスク名" },
  { key: "project", label: "プロジェクト" },
  { label: "担当者" },
  { key: "status", label: "作業状態" },
  { label: "計画状況" },
  { key: "priority", label: "優先度" },
  { key: "deadline", label: "期限" },
  { key: "estimated", label: "見積" },
  { key: "actual", label: "実績" },
  { key: "consumed", label: "消化率" },
  { key: "progress", label: "進捗率" },
  { key: "diff", label: "差" },
  { label: "" },
];

// Saved when the field is left, so half-typed numbers aren't.
function ProgressCell({ task }: { task: Task }) {
  const setProgress = usePlannerStore((s) => s.setProgress);
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState("");
  const done = task.workStatus === "done";

  const commit = () => {
    if (typed === undefined) return;
    const result = validateProgress(typed);
    if (!result.ok) return setError(result.message);
    setProgress(task.id, result.value);
    setTyped(undefined);
    setError("");
  };

  return (
    <>
      <input
        aria-label={`${task.title}の進捗率`}
        inputMode="numeric"
        disabled={done}
        value={done ? "100" : (typed ?? task.progressPct ?? "")}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="h-7 w-14 rounded-md border border-gray-300 px-1.5 text-right disabled:bg-gray-100"
      />
      {error && <span role="alert" className="block text-[10px] text-red-600">{error}</span>}
    </>
  );
}

export function TaskBoard() {
  const { tasks, projects, members, updateTask, removeTask } = usePlannerStore();
  const [filter, setFilter] = useState<TaskFilter>(emptyFilter);
  const [text, setText] = useState("");
  const [projectId, setProjectId] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "deadline", direction: "asc" });
  const [editingId, setEditingId] = useState<string>();
  const [placingId, setPlacingId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const today = toIsoDate(new Date());

  // Search once typing has stopped.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => ({ ...f, text })), 200);
    return () => clearTimeout(timer);
  }, [text]);

  const closed = new Set(projects.filter((p) => p.closedOn).map((p) => p.id));
  // A closed project is shown only when chosen. Partner work lives on /contracts.
  const scope = tasks.filter(
    (t) => t.kind !== "partner" && (projectId ? t.projectId === projectId : !closed.has(t.projectId))
  );
  const found = sortTasks(
    searchTasks({ tasks: scope, projects, members }, filter, today),
    sort.key,
    sort.direction,
    projects,
    today
  );

  const patch = (p: Partial<TaskFilter>) => setFilter((f) => ({ ...f, ...p }));
  const due = typeof filter.due === "object" ? "range" : (filter.due ?? "");
  const range = typeof filter.due === "object" ? filter.due : {};
  const toggleSort = (key: SortKey) =>
    setSort((s) => ({ key, direction: s.key === key && s.direction === "asc" ? "desc" : "asc" }));
  const projectChoices = [{ id: "", name: "すべて", color: undefined as string | undefined, closedOn: undefined as string | undefined }, ...projects];
  const find = (id?: string) => tasks.find((t) => t.id === id);
  const editing = find(editingId);
  const placing = find(placingId);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-6 py-3">
        <h1 className="text-lg font-bold text-gray-900">タスク管理</h1>
        <div className="flex items-center gap-3">
          <ReminderBell />
          <Link href="/timesheet" className="text-sm text-indigo-600 hover:underline">週の実績入力</Link>
          <Link href="/" className="text-sm text-indigo-600 hover:underline">← タイムラインに戻る</Link>
          <Button size="sm" onClick={() => setAdding(true)}>+ タスク追加</Button>
        </div>
      </header>

      <div className="gap-4 px-6 py-4 md:flex">
        <nav aria-label="プロジェクト" className="hidden w-48 flex-shrink-0 space-y-1 md:block">
          {projectChoices.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={projectId === p.id}
              onClick={() => setProjectId(p.id)}
              className={"flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm " + (projectId === p.id ? "bg-indigo-100 font-semibold" : "hover:bg-gray-100")}
            >
              {p.color && <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: p.color }} />}
              <span className="truncate">{p.name}{p.closedOn && "（終了）"}</span>
            </button>
          ))}
        </nav>

        <main className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="プロジェクト" className={selectClass + " md:hidden"} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projectChoices.map((p) => <option key={p.id} value={p.id}>{p.name}{p.closedOn && "（終了）"}</option>)}
            </select>
            <Input aria-label="検索" placeholder="検索（名前、説明、タグ、担当者）" value={text} onChange={(e) => setText(e.target.value)} className="h-8 w-64 text-xs" />
            <select aria-label="担当者" className={selectClass} value={filter.includeUnassigned ? "none" : (filter.memberIds[0] ?? "")}
              onChange={(e) => patch({ includeUnassigned: e.target.value === "none", memberIds: e.target.value && e.target.value !== "none" ? [e.target.value] : [] })}>
              <option value="">担当者：すべて</option>
              <option value="none">担当未定</option>
              {members.map((m) => <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>)}
            </select>
            <select aria-label="作業状態" className={selectClass} value={filter.workStatuses[0] ?? ""}
              onChange={(e) => patch({ workStatuses: e.target.value ? [e.target.value as WorkStatus] : [] })}>
              <option value="">状態：すべて</option>
              <option value="todo">未着手</option>
              <option value="doing">処理中</option>
              <option value="done">完了</option>
            </select>
            <select aria-label="優先度" className={selectClass} value={filter.priorities[0] ?? ""}
              onChange={(e) => patch({ priorities: e.target.value ? [e.target.value as Priority] : [] })}>
              <option value="">優先度：すべて</option>
              {Object.entries(PRIORITY_LABEL).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
            <select aria-label="期限" className={selectClass} value={due}
              onChange={(e) => {
                const v = e.target.value;
                patch({ due: v === "range" ? {} : ((v || undefined) as TaskFilter["due"]) });
              }}>
              <option value="">期限：すべて</option>
              <option value="overdue">超過</option>
              <option value="today">今日</option>
              <option value="week">7日以内</option>
              <option value="range">期間を指定</option>
            </select>
            {due === "range" && (
              <>
                <Input type="date" aria-label="期限の開始" value={range.from ?? ""} onChange={(e) => patch({ due: { ...range, from: e.target.value || undefined } })} className="h-8 w-36 text-xs" />
                <Input type="date" aria-label="期限の終了" value={range.to ?? ""} onChange={(e) => patch({ due: { ...range, to: e.target.value || undefined } })} className="h-8 w-36 text-xs" />
              </>
            )}
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={filter.showDone} onChange={(e) => patch({ showDone: e.target.checked })} />
              完了も表示
            </label>
            <span className="text-xs text-gray-500">{found.length}件</span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {COLUMNS.map((c, i) => (
                    <th key={i} className="px-2 py-1.5 font-semibold" aria-sort={c.key === sort.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}>
                      {c.key ? (
                        <button type="button" onClick={() => toggleSort(c.key!)} className="hover:underline">
                          {c.label}{c.key === sort.key && (sort.direction === "asc" ? " ▲" : " ▼")}
                        </button>
                      ) : c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {found.map((t) => {
                  const v = getTaskVariance(t, today);
                  const project = projects.find((p) => p.id === t.projectId);
                  const names = members.filter((m) => t.memberIds?.includes(m.id)).map(getMemberFullName).join("・");
                  return (
                    <tr key={t.id} className="border-t border-gray-100">
                      <td className="max-w-56 px-2 py-1">
                        <button type="button" onClick={() => setPlacingId(t.id)} className="block max-w-full truncate text-left font-medium hover:underline" title={t.description ?? t.title}>
                          {t.title}
                        </button>
                        {t.tags.map((tag) => <span key={tag} className="mr-1 rounded bg-gray-100 px-1 text-[10px] text-gray-500">{tag}</span>)}
                      </td>
                      <td className="max-w-40 truncate px-2 py-1">{project?.name}</td>
                      <td className="max-w-40 truncate px-2 py-1">{names || "担当未定"}</td>
                      <td className="px-2 py-1"><WorkStatusSelect task={t} today={today} /></td>
                      <td className={"px-2 py-1 " + (isAtRisk(t, today) ? "font-semibold text-red-600" : "text-gray-500")}>
                        {t.workStatus === "done" ? "完了" : TASK_STATUS_LABEL[getTaskStatus(t, today)]}
                      </td>
                      <td className="px-2 py-1">
                        <select aria-label={`${t.title}の優先度`} className="h-7 rounded-md border border-gray-300 bg-white px-1" value={t.priority}
                          onChange={(e) => updateTask(t.id, { priority: e.target.value as Priority })}>
                          {Object.entries(PRIORITY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-1">{format(parseISO(t.deadline), "M/d(E)", { locale: ja })}</td>
                      <td className="px-2 py-1 text-right">{v.estimated}h</td>
                      <td className="px-2 py-1 text-right">{v.actual}h</td>
                      <td className="px-2 py-1 text-right">{v.consumedPct === undefined ? "−" : `${Math.round(v.consumedPct)}%`}</td>
                      <td className="px-2 py-1"><ProgressCell task={t} /></td>
                      <td className={"px-2 py-1 text-right " + diffColor(v.forecastDiff)}>{signed(v.forecastDiff)}h</td>
                      <td className="px-2 py-1">
                        <button type="button" onClick={() => setEditingId(t.id)} className="px-1 text-gray-500 hover:text-indigo-600">編集</button>
                        <button type="button" onClick={() => { if (confirm(`「${t.title}」を削除しますか？ 入力した実績も削除されます。`)) removeTask(t.id); }} className="px-1 text-gray-500 hover:text-red-600">削除</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {found.length === 0 && <p className="py-8 text-center text-sm text-gray-400">条件に合うタスクがありません</p>}
          </div>
        </main>
      </div>

      <TaskDialog open={adding} onClose={() => setAdding(false)} />
      {editing && <TaskDialog open task={editing} onClose={() => setEditingId(undefined)} />}
      {placing && (
        <TaskPlacementDialog
          task={placing}
          onClose={() => setPlacingId(undefined)}
          onEdit={() => {
            setEditingId(placing.id);
            setPlacingId(undefined);
          }}
        />
      )}
    </div>
  );
}
