import { create } from "zustand";
import { persist } from "zustand/middleware";
import { toIsoDate } from "@/lib/dates";
import { normalizePlannerData } from "@/lib/normalize";
import { plannerStorage, keepBackup } from "@/lib/storage";
import { Result } from "@/lib/result";
import { HandoverInput, HandoverPlan, planHandover, planMovePlacement } from "@/lib/handover";
import { getLeftoverPlacements } from "@/lib/planner";
import { recordHistory } from "@/lib/history";
import { ActualEdit, applyEdits, ProgressEdit, validateWeek, WeekError } from "@/lib/timesheet";
import { planReschedule, RescheduleInput, ReschedulePlan } from "@/lib/reschedule";
import { createBaseline } from "@/lib/baseline";
import { canAddDependency, isValidLag } from "@/lib/dependency";
import { canSetParent, removePhase } from "@/lib/phase";
import { validateActual, validateProgress } from "@/lib/validation";
import { Member, Project, Task, Placement, PlannerSettings, Team, WorkStatus, Baseline, TaskHistory, Dependency, Phase, Milestone } from "@/types";
import { getJapanHolidaysForYears } from "@/lib/japanHolidays";
import { emptyContracts, hasContractRecords } from "@/lib/contracts";
import { contractActions, ContractActions } from "@/store/contractActions";
import { ContractData } from "@/types/contracts";

type PlannerStore = ContractData & ContractActions & {
  members: Member[];
  projects: Project[];
  teams: Team[];
  tasks: Task[];
  settings: PlannerSettings;
  baselines: Baseline[];
  taskHistory: TaskHistory[];
  dependencies: Dependency[];
  phases: Phase[];
  milestones: Milestone[];
  addDependency: (predecessorId: string, successorId: string, lagDays: number) => Result<void>;
  updateDependencyLag: (predecessorId: string, successorId: string, lagDays: number) => void;
  removeDependency: (predecessorId: string, successorId: string) => void;
  addPhase: (phase: Phase) => Result<void>;
  updatePhase: (id: string, patch: Partial<Pick<Phase, "name" | "sortOrder">>) => void;
  removePhase: (id: string) => void;
  addMilestone: (milestone: Milestone) => void;
  updateMilestone: (id: string, patch: Partial<Omit<Milestone, "id">>) => void;
  removeMilestone: (id: string) => void;
  handOver: (input: HandoverInput) => Result<HandoverPlan>;
  movePlacement: (input: {
    taskId: string;
    date: string;
    fromId: string;
    toId: string;
  }) => Result<Task>;
  saveBaseline: (input: {
    projectId: string;
    name?: string;
    reason?: string;
    today: string;
  }) => Result<Baseline>;
  removeBaseline: (id: string) => void;
  updateSettings: (patch: Partial<PlannerSettings>) => void;
  addHoliday: (date: string) => void;
  removeHoliday: (date: string) => void;
  addMember: (member: Member) => void;
  updateMember: (id: string, patch: Partial<Omit<Member, "id">>) => void;
  removeMember: (id: string) => void;
  moveMember: (id: string, direction: "up" | "down") => void;
  addTeam: (team: Team) => void;
  updateTeam: (id: string, patch: Partial<Omit<Team, "id">>) => void;
  removeTeam: (id: string) => void;
  addProject: (project: Project) => void;
  updateProject: (id: string, patch: Partial<Omit<Project, "id">>) => void;
  removeProject: (id: string) => Result<void>;
  // Closing also drops the days still planned after today.
  closeProject: (id: string, today: string) => void;
  reopenProject: (id: string) => void;
  reschedule: (input: RescheduleInput) => Result<ReschedulePlan>;
  // A week of actuals and progress, saved all at once or not at all.
  saveWeek: (input: {
    memberId: string;
    edits: ActualEdit[];
    progress: ProgressEdit[];
    today: string;
  }) => WeekError[];
  addTask: (task: Task) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  removeTask: (id: string) => void;
  addPlacement: (taskId: string, placement: Placement) => void;
  removePlacement: (taskId: string, memberId: string, date: string) => void;
  // Records hours worked; adds an unplanned (0h) placement if the day has none.
  recordActual: (
    taskId: string,
    memberId: string,
    date: string,
    hours: number,
    today: string
  ) => Result<number>;
  clearActual: (taskId: string, memberId: string, date: string) => void;
  setProgress: (taskId: string, progressPct: number | undefined) => void;
  setWorkStatus: (
    taskId: string,
    status: WorkStatus,
    today: string,
    options?: { removeLeftover: boolean }
  ) => void;
  setPlacementHours: (taskId: string, memberId: string, date: string, hours: number) => void;
  resetAll: () => void;
  loadData: (
    data: Pick<PlannerStore, "members" | "projects" | "tasks" | "settings"> &
      Partial<
        Pick<
          PlannerStore,
          "teams" | "baselines" | "taskHistory" | "dependencies" | "phases" | "milestones"
        >
      > &
      Partial<ContractData>
  ) => void;
};

const initialState: ContractData & Pick<
  PlannerStore,
  | "members"
  | "projects"
  | "teams"
  | "tasks"
  | "settings"
  | "baselines"
  | "taskHistory"
  | "dependencies"
  | "phases"
  | "milestones"
> = {
  ...emptyContracts(),
  dependencies: [],
  phases: [],
  milestones: [],
  baselines: [],
  taskHistory: [],
  members: [
    { id: "m1", lastName: "山田", firstName: "太郎", company: "", department: "", color: "#6366f1" },
    { id: "m2", lastName: "佐藤", firstName: "花子", company: "", department: "", color: "#f59e0b" },
  ],
  projects: [
    { id: "p1", name: "プロジェクトA", color: "#10b981" },
  ],
  teams: [],
  tasks: [],
  settings: {
    weekendDays: [0, 6],
    // Default to Japan's national holidays (computed, not hardcoded) for the
    // surrounding few years so the calendar is useful out of the box.
    holidays: getJapanHolidaysForYears([
      new Date().getFullYear() - 1,
      new Date().getFullYear(),
      new Date().getFullYear() + 1,
    ]),
    fiscalYearStartMonth: 4,
  },
};

// Applies a change to one task and records it in the history if it matters.
function changeTask(
  s: Pick<PlannerStore, "tasks" | "taskHistory">,
  id: string,
  change: (task: Task) => Task
) {
  const before = s.tasks.find((t) => t.id === id);
  if (!before) return s;
  const after = change(before);
  return {
    tasks: s.tasks.map((t) => (t.id === id ? after : t)),
    taskHistory: recordHistory(s.taskHistory, before, after, toIsoDate(new Date())),
  };
}

export const usePlannerStore = create<PlannerStore>()(
  persist(
    (set, get) => ({
      ...initialState,
      ...contractActions(set, get),

      updateSettings: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),
      addHoliday: (date) =>
        set((s) =>
          s.settings.holidays.includes(date)
            ? s
            : { settings: { ...s.settings, holidays: [...s.settings.holidays, date].sort() } }
        ),
      removeHoliday: (date) =>
        set((s) => ({
          settings: { ...s.settings, holidays: s.settings.holidays.filter((h) => h !== date) },
        })),

      addMember: (member) =>
        set((s) => ({ members: [...s.members, member] })),
      updateMember: (id, patch) =>
        set((s) => ({
          members: s.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),
      // A member with placements is archived instead, to keep recorded work.
      removeMember: (id) =>
        set((s) => {
          if (s.tasks.some((t) => t.placements.some((p) => p.memberId === id))) {
            const archivedAt = toIsoDate(new Date());
            return { members: s.members.map((m) => (m.id === id ? { ...m, archivedAt } : m)) };
          }
          return {
            members: s.members.filter((m) => m.id !== id),
            defects: s.defects.map((d) => (d.ownerId === id ? { ...d, ownerId: undefined } : d)),
            testResults: s.testResults.map((r) =>
              r.memberId === id ? { ...r, memberId: undefined } : r
            ),
            tasks: s.tasks.map((t) =>
              t.memberIds?.includes(id)
                ? { ...t, memberIds: t.memberIds.filter((m) => m !== id) }
                : t
            ),
          };
        }),
      moveMember: (id, direction) =>
        set((s) => {
          const index = s.members.findIndex((m) => m.id === id);
          if (index === -1) return s;
          // Skip over archived members, which aren't shown.
          const step = direction === "up" ? -1 : 1;
          let swapWith = index + step;
          while (s.members[swapWith]?.archivedAt) swapWith += step;
          if (swapWith < 0 || swapWith >= s.members.length) return s;
          const members = [...s.members];
          [members[index], members[swapWith]] = [members[swapWith], members[index]];
          return { members };
        }),

      addTeam: (team) =>
        set((s) => ({ teams: [...s.teams, team] })),
      updateTeam: (id, patch) =>
        set((s) => ({
          teams: s.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      removeTeam: (id) =>
        set((s) => ({ teams: s.teams.filter((t) => t.id !== id) })),

      addProject: (project) =>
        set((s) => ({ projects: [...s.projects, project] })),
      updateProject: (id, patch) =>
        set((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      closeProject: (id, today) =>
        set((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, closedOn: today } : p)),
          tasks: s.tasks.map((t) => {
            if (t.projectId !== id) return t;
            const leftover = new Set(getLeftoverPlacements(t, today));
            return leftover.size === 0
              ? t
              : { ...t, placements: t.placements.filter((p) => !leftover.has(p)) };
          }),
        })),
      reopenProject: (id) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== id) return p;
            const open = { ...p };
            delete open.closedOn;
            return open;
          }),
        })),

      saveWeek: ({ memberId, edits, progress, today }) => {
        const errors = validateWeek(get().tasks, memberId, edits, progress, today);
        if (errors.length > 0) return errors;
        set((s) => {
          let next = { tasks: applyEdits(s.tasks, memberId, edits), taskHistory: s.taskHistory };
          for (const { taskId, value } of progress) {
            const result = validateProgress(value);
            if (!result.ok) continue;
            next = { ...next, ...changeTask(next, taskId, (t) => ({ ...t, progressPct: result.value })) };
          }
          return next;
        });
        return [];
      },

      // The preview calls planReschedule too, so the two can't disagree.
      reschedule: (input) => {
        const result = planReschedule({ ...get(), ...input });
        if (result.ok) {
          const changed = new Map(result.value.tasks.map((t) => [t.id, t]));
          set((s) => ({ tasks: s.tasks.map((t) => changed.get(t.id) ?? t) }));
        }
        return result;
      },

      // Sales, placed orders and changes are records that must stay.
      removeProject: (id) => {
        if (hasContractRecords(get(), id)) {
          return {
            ok: false,
            message: "受注、発注済みの発注、契約の変更があるプロジェクトは削除できません",
          };
        }
        set((s) => {
          const removed = new Set(s.tasks.filter((t) => t.projectId === id).map((t) => t.id));
          // Only draft orders can be left at this point.
          const orders = new Set(
            s.purchaseOrders.filter((o) => o.projectId === id).map((o) => o.id)
          );
          const deliverables = new Set(
            s.deliverables.filter((d) => orders.has(d.purchaseOrderId)).map((d) => d.id)
          );
          const submissions = new Set(
            s.submissions.filter((x) => deliverables.has(x.deliverableId)).map((x) => x.id)
          );
          return {
            projects: s.projects.filter((p) => p.id !== id),
            tasks: s.tasks.filter((t) => !removed.has(t.id)),
            taskHistory: s.taskHistory.filter((h) => !removed.has(h.taskId)),
            baselines: s.baselines.filter((b) => b.projectId !== id),
            dependencies: s.dependencies.filter(
              (d) => !removed.has(d.predecessorId) && !removed.has(d.successorId)
            ),
            phases: s.phases.filter((p) => p.projectId !== id),
            milestones: s.milestones.filter((m) => m.projectId !== id),
            purchaseOrders: s.purchaseOrders.filter((o) => !orders.has(o.id)),
            monthlyReports: s.monthlyReports.filter((r) => !orders.has(r.purchaseOrderId)),
            deliverables: s.deliverables.filter((d) => !deliverables.has(d.id)),
            submissions: s.submissions.filter((x) => !submissions.has(x.id)),
            testCases: s.testCases.filter((x) => !deliverables.has(x.deliverableId)),
            testResults: s.testResults.filter((x) => !submissions.has(x.submissionId)),
            defects: s.defects.filter((x) => !deliverables.has(x.deliverableId)),
            expenses: s.expenses.filter((e) => e.projectId !== id),
          };
        });
        return { ok: true, value: undefined };
      },

      addTask: (task) =>
        set((s) => ({
          tasks: [...s.tasks, task],
          taskHistory: recordHistory(s.taskHistory, undefined, task, toIsoDate(new Date())),
        })),
      updateTask: (id, patch) =>
        set((s) =>
          changeTask(s, id, (t) => {
            const next = { ...t, ...patch };
            // A phase belongs to one project.
            if (next.projectId !== t.projectId && patch.phaseId === undefined) delete next.phaseId;
            return next;
          })
        ),
      // A partner task goes only with its deliverable.
      removeTask: (id) =>
        set((s) => s.deliverables.some((d) => d.taskId === id) ? s : ({
          deliverables: s.deliverables.map((d) =>
            d.testTaskId === id ? { ...d, testTaskId: undefined } : d
          ),
          tasks: s.tasks.filter((t) => t.id !== id),
          taskHistory: s.taskHistory.filter((h) => h.taskId !== id),
          dependencies: s.dependencies.filter(
            (d) => d.predecessorId !== id && d.successorId !== id
          ),
        })),

      addDependency: (predecessorId, successorId, lagDays) => {
        const { dependencies, tasks } = get();
        if (!isValidLag(lagDays)) return { ok: false, message: "間隔は−1〜365の整数で入力してください" };
        const result = canAddDependency(dependencies, tasks, predecessorId, successorId);
        if (result.ok) {
          set((s) => ({
            dependencies: [...s.dependencies, { predecessorId, successorId, lagDays }],
          }));
        }
        return result;
      },
      updateDependencyLag: (predecessorId, successorId, lagDays) =>
        set((s) =>
          isValidLag(lagDays)
            ? {
                dependencies: s.dependencies.map((d) =>
                  d.predecessorId === predecessorId && d.successorId === successorId
                    ? { ...d, lagDays }
                    : d
                ),
              }
            : s
        ),
      removeDependency: (predecessorId, successorId) =>
        set((s) => ({
          dependencies: s.dependencies.filter(
            (d) => d.predecessorId !== predecessorId || d.successorId !== successorId
          ),
        })),

      addPhase: (phase) => {
        const result = canSetParent(get().phases, phase.id, phase.parentId);
        if (result.ok) set((s) => ({ phases: [...s.phases, phase] }));
        return result;
      },
      updatePhase: (id, patch) =>
        set((s) => ({ phases: s.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      removePhase: (id) => set((s) => removePhase(s.phases, s.tasks, s.milestones, id)),

      addMilestone: (milestone) => set((s) => ({ milestones: [...s.milestones, milestone] })),
      updateMilestone: (id, patch) =>
        set((s) => ({
          milestones: s.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),
      removeMilestone: (id) =>
        set((s) => ({ milestones: s.milestones.filter((m) => m.id !== id) })),

      handOver: (input) => {
        const result = planHandover(get().tasks, get().members, input, get().settings);
        if (result.ok) {
          set((s) => ({ tasks: s.tasks.map((t) => (t.id === input.taskId ? result.value.task : t)) }));
        }
        return result;
      },
      movePlacement: (input) => {
        const result = planMovePlacement(get().tasks, get().members, input);
        if (result.ok) {
          set((s) => ({ tasks: s.tasks.map((t) => (t.id === input.taskId ? result.value : t)) }));
        }
        return result;
      },

      saveBaseline: ({ projectId, name, reason, today }) => {
        const { tasks, members, baselines } = get();
        const result = createBaseline({
          tasks,
          members,
          projectId,
          existing: baselines,
          name,
          reason,
          today,
        });
        if (result.ok) set((s) => ({ baselines: [...s.baselines, result.value] }));
        return result;
      },
      removeBaseline: (id) =>
        set((s) => ({ baselines: s.baselines.filter((b) => b.id !== id) })),

      // Replacing a day keeps the actual hours already recorded on it.
      addPlacement: (taskId, placement) =>
        set((s) => ({
          tasks: s.tasks.map((t) => {
            if (t.id !== taskId || t.kind === "partner") return t;
            const same = (p: Placement) =>
              p.memberId === placement.memberId && p.date === placement.date;
            const actualHours = placement.actualHours ?? t.placements.find(same)?.actualHours;
            return {
              ...t,
              placements: [
                ...t.placements.filter((p) => !same(p)),
                actualHours === undefined ? placement : { ...placement, actualHours },
              ],
            };
          }),
        })),
      removePlacement: (taskId, memberId, date) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  placements: t.placements.filter(
                    (p) => !(p.memberId === memberId && p.date === date)
                  ),
                }
              : t
          ),
        })),

      recordActual: (taskId, memberId, date, hours, today) => {
        const result = validateActual(get().tasks, { taskId, memberId, date, hours }, today);
        if (!result.ok) return result;
        set((s) => ({
          tasks: s.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const same = (p: Placement) => p.memberId === memberId && p.date === date;
            const placements = t.placements.some(same)
              ? t.placements.map((p) => (same(p) ? { ...p, actualHours: hours } : p))
              : [...t.placements, { memberId, date, hours: 0, actualHours: hours }];
            return {
              ...t,
              placements,
              memberIds: t.memberIds?.includes(memberId)
                ? t.memberIds
                : [...(t.memberIds ?? []), memberId],
              workStatus: t.workStatus === "todo" ? "doing" : t.workStatus,
            };
          }),
        }));
        return result;
      },

      // An unplanned day has nothing left once its actual is cleared.
      clearActual: (taskId, memberId, date) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  placements: t.placements.flatMap((p) => {
                    if (p.memberId !== memberId || p.date !== date) return [p];
                    if (p.hours === 0) return [];
                    return [{ memberId, date, hours: p.hours }];
                  }),
                }
              : t
          ),
        })),

      setProgress: (taskId, progressPct) =>
        set((s) => changeTask(s, taskId, (t) => ({ ...t, progressPct }))),

      setWorkStatus: (taskId, status, today, options) =>
        set((s) =>
          changeTask(s, taskId, (t) => {
            const leftover = new Set(
              status === "done" && options?.removeLeftover ? getLeftoverPlacements(t, today) : []
            );
            return {
              ...t,
              placements: t.placements.filter((p) => !leftover.has(p)),
              workStatus: status,
              completedOn: status === "done" ? today : undefined,
            };
          })
        ),

      setPlacementHours: (taskId, memberId, date, hours) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  placements: t.placements.map((p) =>
                    p.memberId === memberId && p.date === date ? { ...p, hours } : p
                  ),
                }
              : t
          ),
        })),

      resetAll: () => set(initialState),
      loadData: (data) => set({
          teams: [],
          baselines: [],
          taskHistory: [],
          dependencies: [],
          phases: [],
          milestones: [],
          ...emptyContracts(),
          ...data,
        }),
    }),
    {
      name: "timebox-planner",
      storage: plannerStorage,
      version: 4,
      // Saved data of every earlier version arrives here.
      migrate: (persisted) => {
        const result = normalizePlannerData(persisted);
        if (result.ok) return result.value;
        keepBackup();
        return initialState;
      },
    }
  )
);
