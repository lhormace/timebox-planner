import { useMemo, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { withPartnerSchedule } from "@/lib/acceptance";
import { calculateCriticalPath } from "@/lib/criticalPath";
import { toIsoDate } from "@/lib/dates";
import { getPredecessors, getSuccessors, groupByProject } from "@/lib/dependency";
import { buildPhaseTree, checkMilestones, MilestoneState, PhaseNode } from "@/lib/phase";
import { Milestone } from "@/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GanttChart, GanttRow } from "@/components/gantt/GanttChart";
import { ScheduleTable } from "@/components/gantt/ScheduleTable";
import { RescheduleDialog } from "@/components/gantt/RescheduleDialog";
import { MilestoneEditor } from "@/components/project/MilestoneEditor";
import { PhaseEditor } from "@/components/project/PhaseEditor";
import { TaskDialog } from "@/components/task/TaskDialog";

const day = (iso: string) => format(parseISO(iso), "M/d(E)", { locale: ja });

function milestoneNote(m: Milestone, state: MilestoneState | undefined) {
  if (!state) return day(m.date);
  if (state.state === "done") return `${day(m.date)} 達成`;
  if (state.state === "overdue") return `${day(m.date)} ⚠ 超過`;
  if (state.state === "at_risk") return `${day(m.date)} ⚠ 見込み ${day(state.expected!)}`;
  return day(m.date);
}

export function GanttView() {
  const store = usePlannerStore();
  const { projects, members, settings, dependencies, phases, milestones } = store;
  const [projectId, setProjectId] = useState(
    (projects.find((p) => !p.closedOn) ?? projects[0])?.id ?? ""
  );
  const [rescheduling, setRescheduling] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const [byProject, setByProject] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [phaseDialog, setPhaseDialog] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const today = toIsoDate(new Date());
  const all = projectId === "";
  const { tasks: saved, deliverables, submissions, purchaseOrders } = store;
  // Partner tasks get their days from the delivery records.
  const tasks = useMemo(
    () =>
      withPartnerSchedule(saved, { deliverables, submissions, purchaseOrders }, settings, today),
    [saved, deliverables, submissions, purchaseOrders, settings, today]
  );

  const result = useMemo(
    () =>
      calculateCriticalPath({
        tasks,
        members,
        dependencies,
        settings,
        projectId: projectId || undefined,
        today,
      }),
    [tasks, members, dependencies, settings, projectId, today]
  );
  const schedule = result.ok ? result.value : undefined;

  const rows: GanttRow[] = [];
  if (schedule) {
    const order = new Map(
      [...schedule.finished, ...schedule.tasks].map((s, i) => [s.taskId, s.es * 10000 + i])
    );
    const states = checkMilestones(milestones, phases, tasks, schedule, today);
    const sorted = <T extends { id: string }>(list: T[]) =>
      [...list].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    const color = (projectOf: string) => projects.find((p) => p.id === projectOf)?.color ?? "#6366f1";
    const addTasks = (list: typeof tasks, depth: number) =>
      sorted(list).forEach((task) =>
        rows.push({ kind: "task", task, depth, color: task.color ?? color(task.projectId) })
      );
    const addMilestones = (phaseId: string | undefined, depth: number) =>
      milestones
        .filter((m) => m.projectId === projectId && m.phaseId === phaseId)
        .sort((a, b) => a.date.localeCompare(b.date))
        .forEach((m) =>
          rows.push({
            kind: "milestone",
            milestone: m,
            depth,
            note: milestoneNote(m, states.find((s) => s.milestoneId === m.id)),
          })
        );

    if (all) {
      addTasks(tasks.filter((t) => order.has(t.id) || t.workStatus === "done"), 0);
    } else {
      const addPhase = (node: PhaseNode, depth: number) => {
        const { id, name } = node.phase!;
        const open = !closed.includes(id);
        const pct = node.variance.consumedPct;
        rows.push({
          kind: "phase",
          id,
          name,
          depth,
          open,
          summary: `見積${node.variance.estimated}h 実績${node.variance.actual}h${
            pct === undefined ? "" : ` 消化${Math.round(pct)}%`
          }${node.variance.progressPct === undefined ? "" : ` 進捗${Math.round(node.variance.progressPct)}%`}`,
        });
        if (!open) return;
        node.children.forEach((child) => addPhase(child, depth + 1));
        addTasks(node.tasks, depth + 1);
        addMilestones(id, depth + 1);
      };
      const tree = buildPhaseTree(phases, tasks, projectId, today);
      tree.children.forEach((node) => addPhase(node, 0));
      addTasks(tree.tasks, 0);
      addMilestones(undefined, 0);
      // Predecessors in other projects, which the chart's arrows start from.
      addTasks(
        tasks.filter((t) => t.projectId !== projectId && order.has(t.id)),
        0
      );
    }
  }

  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "不明";
  const links = groupByProject(tasks, dependencies);
  const openSelected = schedule?.tasks.find((s) => s.taskId === selectedId);
  const selected = openSelected ?? schedule?.finished.find((s) => s.taskId === selectedId);
  const taskTitle = (id: string) => tasks.find((t) => t.id === id)?.title ?? "不明";
  const list = (ids: string[]) => (ids.length === 0 ? "なし" : ids.map(taskTitle).join("、"));
  const editing = saved.find((t) => t.id === editingId);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
        <h1 className="text-lg font-bold text-gray-900">ガントチャート</h1>
        <Link href="/" className="text-sm text-indigo-600 hover:underline">← タイムラインに戻る</Link>
      </header>
      <main className="space-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="プロジェクト"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.closedOn && "（終了）"}</option>
            ))}
            <option value="">全プロジェクト</option>
          </select>
          <Button size="sm" variant={highlight ? "default" : "outline"} aria-pressed={highlight} onClick={() => setHighlight((v) => !v)}>
            クリティカルパス
          </Button>
          <Button size="sm" variant={byProject ? "default" : "outline"} aria-pressed={byProject} onClick={() => setByProject((v) => !v)}>
            プロジェクト単位
          </Button>
          {!all && (
            <Button size="sm" variant="outline" onClick={() => setPhaseDialog(true)}>
              工程・マイルストーン
            </Button>
          )}
          {!all && !projects.find((p) => p.id === projectId)?.closedOn && (
            <Button size="sm" variant="outline" onClick={() => setRescheduling(true)}>
              予定を組み直す
            </Button>
          )}
          {schedule?.finishDate && (
            <span className="text-sm text-gray-600">最終日 <strong>{day(schedule.finishDate)}</strong></span>
          )}
        </div>
        {!result.ok && <p role="alert" className="text-sm text-red-600">{result.message}</p>}
        {new Set(settings.weekendDays).size >= 7 && (
          <p className="text-xs text-amber-600">すべての曜日が休業日のため、全日を営業日として計算しています</p>
        )}

        {byProject ? (
          <div className="space-y-1 rounded-lg border border-gray-200 bg-white p-3 text-sm">
            <p className="text-xs font-semibold text-gray-600">プロジェクト間の関係</p>
            {links.length === 0 && <p className="text-xs text-gray-400">プロジェクトをまたぐ関係はありません</p>}
            {links.map((l) => (
              <p key={`${l.fromProjectId}-${l.toProjectId}`}>
                {projectName(l.fromProjectId)} → {projectName(l.toProjectId)}
                <span className="ml-2 text-xs text-gray-500">{l.count}件</span>
              </p>
            ))}
          </div>
        ) : schedule && rows.length > 0 ? (
          <>
            <GanttChart
              rows={rows}
              schedule={schedule}
              dependencies={dependencies}
              highlight={highlight}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onToggle={(id) => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
            />
            {selected && (
              <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs">
                <div className="flex items-center gap-2">
                  <strong className="text-sm">{taskTitle(selected.taskId)}</strong>
                  {saved.find((t) => t.id === selected.taskId)?.kind === "partner" ? (
                    <Link href="/contracts" className="text-indigo-600 hover:underline">協力会社の成果物（発注と受入で編集）</Link>
                  ) : (
                    <Button size="xs" variant="outline" onClick={() => setEditingId(selected.taskId)}>編集・前後関係</Button>
                  )}
                </div>
                {openSelected ? (
                  <p>余裕日数: {openSelected.float}日{openSelected.critical && "（クリティカル）"}</p>
                ) : (
                  <p>完了しています</p>
                )}
                <p>先行: {list(getPredecessors(dependencies, selected.taskId).map((d) => d.predecessorId))}</p>
                <p>後続: {list(getSuccessors(dependencies, selected.taskId).map((d) => d.successorId))}</p>
              </div>
            )}
            <ScheduleTable schedule={schedule} tasks={tasks} dependencies={dependencies} />
          </>
        ) : (
          schedule && <p className="text-sm text-gray-400">タスクがありません</p>
        )}
      </main>

      {phaseDialog && !all && (
        <Dialog open onOpenChange={() => setPhaseDialog(false)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{projectName(projectId)} の工程とマイルストーン</DialogTitle>
            </DialogHeader>
            <PhaseEditor projectId={projectId} />
            <MilestoneEditor projectId={projectId} today={today} />
          </DialogContent>
        </Dialog>
      )}
      {rescheduling && (
        <RescheduleDialog projectId={projectId} onClose={() => setRescheduling(false)} />
      )}
      {editing && <TaskDialog open task={editing} onClose={() => setEditingId(undefined)} />}
    </div>
  );
}
