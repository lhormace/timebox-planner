import { isAfter, isBefore, parseISO } from "date-fns";
import { Member, Placement, Project, Task } from "@/types";
import { getEffectiveHours, getCompletionDate } from "@/lib/planner";
import {
  getFuturePlacements,
  getRemainingHours,
  getTaskVariance,
  sumVariance,
  Variance,
} from "@/lib/variance";

// Day rates are for 8 hours, whatever hours a member usually works.
const HOURS_PER_PERSON_DAY = 8;

export function getProjectTasks(tasks: Task[], projectId: string): Task[] {
  return tasks.filter((t) => t.projectId === projectId);
}

// A task fits its project's window when its deadline (and, once scheduled,
// its completion date) falls within [startDate, endDate]. Either bound may
// be unset, in which case that side is unconstrained.
export function isTaskWithinProjectWindow(task: Task, project: Project): boolean {
  const { startDate, endDate } = project;
  if (!startDate && !endDate) return true;
  const completion = getCompletionDate(task);
  const datesToCheck = [task.deadline, completion].filter((d): d is string => !!d);
  return datesToCheck.every((d) => {
    const date = parseISO(d);
    if (startDate && isBefore(date, parseISO(startDate))) return false;
    if (endDate && isAfter(date, parseISO(endDate))) return false;
    return true;
  });
}

// Cost roll-up: every placed hour costs (member's daily rate / 8h), summed
// across all tasks in the project. Placements without a rated member (rate
// unset) contribute 0 — the caller can flag that separately if desired.
export function getProjectCost(tasks: Task[], members: Member[], projectId: string): number {
  const projectTasks = getProjectTasks(tasks, projectId);
  const rateByMember = new Map(members.map((m) => [m.id, m.dailyRateJpy]));
  return projectTasks.reduce((sum, t) => {
    return (
      sum +
      t.placements.reduce((s, p) => {
        const rate = rateByMember.get(p.memberId);
        return rate ? s + (p.hours / HOURS_PER_PERSON_DAY) * rate : s;
      }, 0)
    );
  }, 0);
}

export function hasUnratedAssignee(tasks: Task[], members: Member[], projectId: string): boolean {
  const projectTasks = getProjectTasks(tasks, projectId);
  const rateByMember = new Map(members.map((m) => [m.id, m.dailyRateJpy]));
  return projectTasks.some((t) => t.placements.some((p) => !rateByMember.get(p.memberId)));
}

// Placement rate = effective hours / estimated hours across the project's
// tasks: how much of the estimate is scheduled or already worked. "Effective"
// hours use the recorded actual where one exists and the scheduled hours
// otherwise. Not capped at 100%. This is not progress (see lib/variance).
export function getPlacementRate(tasks: Task[], projectId: string): number {
  const projectTasks = getProjectTasks(tasks, projectId);
  const estimated = projectTasks.reduce((s, t) => s + t.estimatedHours, 0);
  if (estimated === 0) return 0;
  const effective = projectTasks.reduce((s, t) => s + getEffectiveHours(t), 0);
  return (effective / estimated) * 100;
}

const hourlyRates = (members: Member[]) =>
  new Map(members.map((m) => [m.id, (m.dailyRateJpy ?? 0) / HOURS_PER_PERSON_DAY]));

// Cost of the hours actually worked.
export function getActualCost(tasks: Task[], members: Member[], projectId: string): number {
  const rates = hourlyRates(members);
  return getProjectTasks(tasks, projectId)
    .flatMap((t) => t.placements)
    .reduce((sum, p) => sum + (p.actualHours ?? 0) * (rates.get(p.memberId) ?? 0), 0);
}

// Actual cost plus the remaining hours of each task, priced at the average
// rate of the work still scheduled (or of the assignees if nothing is).
// Members without a rate count as 0.
export function getForecastCost(
  tasks: Task[],
  members: Member[],
  projectId: string,
  today: string
): number {
  const rates = hourlyRates(members);
  const rateOf = (id: string) => rates.get(id) ?? 0;
  const remaining = getProjectTasks(tasks, projectId).reduce((sum, task) => {
    const future = getFuturePlacements(task, today);
    const futureHours = future.reduce((s, p) => s + p.hours, 0);
    const assignees = task.memberIds ?? [];
    const rate =
      futureHours > 0
        ? future.reduce((s, p) => s + p.hours * rateOf(p.memberId), 0) / futureHours
        : assignees.length > 0
          ? assignees.reduce((s, id) => s + rateOf(id), 0) / assignees.length
          : 0;
    return sum + getRemainingHours(task) * rate;
  }, 0);
  return getActualCost(tasks, members, projectId) + remaining;
}

export function getProjectVariance(tasks: Task[], projectId: string, today: string): Variance {
  return sumVariance(getProjectTasks(tasks, projectId).map((t) => getTaskVariance(t, today)));
}

export type ProjectFinance = {
  cost: number;
  budget: number | undefined;
  margin: number | undefined; // budget - cost
  marginRate: number | undefined; // margin / budget * 100
  breakEven: boolean | undefined; // cost <= budget (marginRate >= 0%)
  targetMarginRate: number | undefined;
  meetsTarget: boolean | undefined; // marginRate >= targetMarginRate
  actualCost: number;
  forecastCost: number;
};

export function getProjectFinance(
  tasks: Task[],
  members: Member[],
  project: Project,
  today: string
): ProjectFinance {
  // Margins use the forecast, not the placed hours: days that didn't go to
  // plan stay placed and are placed again, which would count them twice.
  const cost = getProjectCost(tasks, members, project.id);
  const actualCost = getActualCost(tasks, members, project.id);
  const forecastCost = getForecastCost(tasks, members, project.id, today);
  const budget = project.budgetJpy;
  const margin = budget !== undefined ? budget - forecastCost : undefined;
  const marginRate = budget !== undefined && budget !== 0 ? (margin! / budget) * 100 : undefined;
  const breakEven = budget !== undefined ? forecastCost <= budget : undefined;
  const targetMarginRate = project.targetMarginRate;
  const meetsTarget =
    marginRate !== undefined && targetMarginRate !== undefined ? marginRate >= targetMarginRate : undefined;
  return {
    cost,
    budget,
    margin,
    marginRate,
    breakEven,
    targetMarginRate,
    meetsTarget,
    actualCost,
    forecastCost,
  };
}

export type ProjectMemberBreakdown = {
  member: Member;
  plannedHours: number;
  actualHours: number | undefined; // undefined when nothing recorded yet
  plannedRecorded: number; // planned hours of the placements that have actuals
  cost: number; // based on the hours actually worked
};

// Per-member workload within a single project — who's doing how much, and
// at what cost, ranked by planned hours.
export function getProjectMemberBreakdown(
  tasks: Task[],
  members: Member[],
  projectId: string
): ProjectMemberBreakdown[] {
  const projectTasks = getProjectTasks(tasks, projectId);
  const placementsByMember = new Map<string, Placement[]>();
  for (const t of projectTasks) {
    for (const p of t.placements) {
      const list = placementsByMember.get(p.memberId) ?? [];
      list.push(p);
      placementsByMember.set(p.memberId, list);
    }
  }
  const rows: ProjectMemberBreakdown[] = [];
  for (const [memberId, placements] of placementsByMember) {
    const member = members.find((m) => m.id === memberId);
    if (!member) continue;
    const plannedHours = placements.reduce((s, p) => s + p.hours, 0);
    const recorded = placements.filter((p) => p.actualHours !== undefined);
    const actualHours =
      recorded.length > 0 ? recorded.reduce((s, p) => s + (p.actualHours ?? 0), 0) : undefined;
    const plannedRecorded = recorded.reduce((s, p) => s + p.hours, 0);
    const cost = ((actualHours ?? 0) / HOURS_PER_PERSON_DAY) * (member.dailyRateJpy ?? 0);
    rows.push({ member, plannedHours, actualHours, plannedRecorded, cost });
  }
  return rows.sort((a, b) => b.plannedHours - a.plannedHours);
}

// Planned-vs-actual variance for a member, using only placements where
// actualHours has been recorded (unrecorded placements are excluded rather
// than treated as 0, since "not yet reported" isn't the same as "did none").
export function getMemberVariance(
  tasks: Task[],
  memberId: string
): { plannedHours: number; actualHours: number; variancePct: number | undefined } {
  const placements: Placement[] = tasks.flatMap((t) =>
    t.placements.filter((p) => p.memberId === memberId && p.actualHours !== undefined)
  );
  const plannedHours = placements.reduce((s, p) => s + p.hours, 0);
  const actualHours = placements.reduce((s, p) => s + (p.actualHours ?? 0), 0);
  const variancePct = plannedHours > 0 ? ((actualHours - plannedHours) / plannedHours) * 100 : undefined;
  return { plannedHours, actualHours, variancePct };
}
