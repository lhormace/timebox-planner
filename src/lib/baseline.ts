import { v4 as uuidv4 } from "uuid";
import { roundHours } from "@/lib/dates";
import { getForecastCost, getProjectCost, hasUnratedAssignee } from "@/lib/projectFinance";
import { Result } from "@/lib/result";
import { getForecastHours } from "@/lib/variance";
import { countWorkingDays } from "@/lib/workingDays";
import { Baseline, Member, PlannerSettings, Task } from "@/types";

export function createBaseline(input: {
  tasks: Task[];
  members: Member[];
  projectId: string;
  existing: Baseline[];
  name?: string;
  reason?: string;
  today: string;
}): Result<Baseline> {
  const { tasks, members, projectId, existing, today } = input;
  const own = tasks.filter((t) => t.projectId === projectId && t.kind !== "partner");
  if (own.length === 0) return { ok: false, message: "タスクがないため、計画を確定できません" };
  const count = existing.filter((b) => b.projectId === projectId).length;
  const reason = input.reason?.trim();
  if (count > 0 && !reason) return { ok: false, message: "変更の理由を入力してください" };

  const baseline: Baseline = {
    id: uuidv4(),
    projectId,
    name: input.name?.trim() || (count === 0 ? "当初計画" : `変更計画 ${count}`),
    savedOn: today,
    plannedCost: getProjectCost(tasks, members, projectId),
    costIncomplete: hasUnratedAssignee(tasks, members, projectId),
    tasks: own.map((t) => {
      const plannedByDate: Record<string, number> = {};
      for (const p of t.placements) {
        if (p.hours > 0) {
          plannedByDate[p.date] = roundHours((plannedByDate[p.date] ?? 0) + p.hours);
        }
      }
      return {
        taskId: t.id,
        title: t.title,
        estimatedHours: t.estimatedHours,
        deadline: t.deadline,
        plannedByDate,
      };
    }),
  };
  if (reason) baseline.reason = reason;
  return { ok: true, value: baseline };
}

export type BaselineDiff = {
  estimatedDiff: number;
  forecastDiff: number;
  finishShiftDays?: number; // working days, later is positive
  costDiff?: number; // forecast cost - cost of the frozen plan
  added: string[];
  removed: { taskId: string; title: string }[];
  tasks: { taskId: string; estimatedDiff: number; finishShiftDays?: number }[];
};

const lastDate = (dates: string[]) =>
  dates.length === 0 ? undefined : dates.reduce((a, b) => (b > a ? b : a));
const plannedDates = (task: Task) =>
  task.placements.filter((p) => p.hours > 0).map((p) => p.date);
const total = (values: number[]) => roundHours(values.reduce((a, b) => a + b, 0));

export function compareBaseline(
  baseline: Baseline,
  tasks: Task[],
  members: Member[],
  settings: PlannerSettings,
  today: string
): BaselineDiff {
  const current = tasks.filter(
    (t) => t.projectId === baseline.projectId && t.kind !== "partner"
  );
  const before = new Map(baseline.tasks.map((t) => [t.taskId, t]));
  const now = new Set(current.map((t) => t.id));
  const shift = (from: string | undefined, to: string | undefined) =>
    from && to ? countWorkingDays(from, to, settings) : undefined;
  const baselineTotal = total(baseline.tasks.map((t) => t.estimatedHours));

  return {
    estimatedDiff: roundHours(total(current.map((t) => t.estimatedHours)) - baselineTotal),
    forecastDiff: roundHours(total(current.map(getForecastHours)) - baselineTotal),
    finishShiftDays: shift(
      lastDate(baseline.tasks.flatMap((t) => Object.keys(t.plannedByDate))),
      lastDate(current.flatMap(plannedDates))
    ),
    costDiff:
      baseline.plannedCost === undefined
        ? undefined
        : getForecastCost(tasks, members, baseline.projectId, today) - baseline.plannedCost,
    added: current.filter((t) => !before.has(t.id)).map((t) => t.id),
    removed: baseline.tasks
      .filter((t) => !now.has(t.taskId))
      .map(({ taskId, title }) => ({ taskId, title })),
    tasks: current.flatMap((t) => {
      const old = before.get(t.id);
      if (!old) return [];
      return [
        {
          taskId: t.id,
          estimatedDiff: roundHours(t.estimatedHours - old.estimatedHours),
          finishShiftDays: shift(
            lastDate(Object.keys(old.plannedByDate)),
            lastDate(plannedDates(t))
          ),
        },
      ];
    }),
  };
}
