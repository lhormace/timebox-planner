import { CriticalPathResult } from "@/lib/criticalPath";
import { Result } from "@/lib/result";
import { getTaskVariance, sumVariance, Variance } from "@/lib/variance";
import { Milestone, Phase, Task } from "@/types";

export type PhaseNode = {
  phase?: Phase; // unset for the root
  children: PhaseNode[];
  tasks: Task[]; // directly in this phase
  variance: Variance; // including the child phases
};

// The project as phases (two levels). Tasks without a phase stay on the root.
export function buildPhaseTree(
  phases: Phase[],
  tasks: Task[],
  projectId: string,
  today: string
): PhaseNode {
  const own = phases
    .filter((p) => p.projectId === projectId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const ids = new Set(own.map((p) => p.id));
  const projectTasks = tasks.filter((t) => t.projectId === projectId);
  const sum = (list: Task[]) => sumVariance(
      list.filter((t) => t.kind !== "partner").map((t) => getTaskVariance(t, today))
    );

  const node = (phase: Phase): PhaseNode & { all: Task[] } => {
    const children = own.filter((p) => p.parentId === phase.id).map(node);
    const direct = projectTasks.filter((t) => t.phaseId === phase.id);
    const all = [...direct, ...children.flatMap((c) => c.all)];
    return { phase, children, tasks: direct, variance: sum(all), all };
  };
  // A phase whose parent is gone counts as top level.
  const top = own.filter((p) => !p.parentId || !ids.has(p.parentId));
  return {
    children: top.map(node),
    tasks: projectTasks.filter((t) => !t.phaseId || !ids.has(t.phaseId)),
    variance: sum(projectTasks),
  };
}

export function canSetParent(phases: Phase[], phaseId: string, parentId?: string): Result<void> {
  const fail = (message: string) => ({ ok: false as const, message });
  if (!parentId) return { ok: true, value: undefined };
  const phase = phases.find((p) => p.id === phaseId);
  const parent = phases.find((p) => p.id === parentId);
  if (!parent || parentId === phaseId) return fail("上の工程を選び直してください");
  if (phase && phase.projectId !== parent.projectId) return fail("同じプロジェクトの工程を選んでください");
  if (parent.parentId || phases.some((p) => p.parentId === phaseId)) {
    return fail("工程は2階層までです");
  }
  return { ok: true, value: undefined };
}

// Tasks, child phases and milestones move one level up. Nothing else is lost.
export function removePhase(
  phases: Phase[],
  tasks: Task[],
  milestones: Milestone[],
  phaseId: string
): { phases: Phase[]; tasks: Task[]; milestones: Milestone[] } {
  const up = phases.find((p) => p.id === phaseId)?.parentId;
  const moved = <T extends { phaseId?: string }>(item: T): T => {
    if (item.phaseId !== phaseId) return item;
    const rest = { ...item };
    delete rest.phaseId;
    return up ? { ...rest, phaseId: up } : rest;
  };
  return {
    phases: phases
      .filter((p) => p.id !== phaseId)
      .map((p) => (p.parentId === phaseId ? { ...p, parentId: up } : p)),
    tasks: tasks.map(moved),
    milestones: milestones.map(moved),
  };
}

export type MilestoneState = {
  milestoneId: string;
  state: "done" | "ok" | "at_risk" | "overdue";
  expected?: string; // when the last open task it waits for should end
};

export function checkMilestones(
  milestones: Milestone[],
  phases: Phase[],
  tasks: Task[],
  schedule: CriticalPathResult,
  today: string
): MilestoneState[] {
  const finish = new Map(schedule.tasks.map((t) => [t.taskId, schedule.axis.dateAt(t.ef)]));
  return milestones.map((m) => {
    const inPhase = new Set(
      phases.filter((p) => p.id === m.phaseId || p.parentId === m.phaseId).map((p) => p.id)
    );
    const expected = tasks
      .filter((t) => t.projectId === m.projectId && t.workStatus !== "done")
      .filter((t) => !m.phaseId || (t.phaseId !== undefined && inPhase.has(t.phaseId)))
      // For a milestone part way through, what is due later isn't needed.
      .filter((t) => !m.dueOnly || t.deadline <= m.date)
      .map((t) => finish.get(t.id))
      .filter((d): d is string => !!d)
      .sort()
      .at(-1);
    const state = m.completedOn
      ? "done"
      : m.date < today
        ? "overdue"
        : expected && expected > m.date
          ? "at_risk"
          : "ok";
    return { milestoneId: m.id, state, expected };
  });
}
