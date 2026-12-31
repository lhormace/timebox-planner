import { isIsoDate, roundHours, toIsoDate } from "@/lib/dates";
import { snapshot } from "@/lib/history";
import { isValidLag } from "@/lib/dependency";
import { Result } from "@/lib/result";
import { InvalidContract, normalizeContracts } from "@/lib/normalizeContracts";
import { ContractData } from "@/types/contracts";
import {
  Baseline,
  Dependency,
  Milestone,
  Phase,
  Member,
  TaskHistory,
  Placement,
  PlannerSettings,
  Priority,
  Project,
  Task,
  TaskTexture,
  Team,
  WorkStatus,
} from "@/types";

export type PlannerData = ContractData & {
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
};

const DEFAULT_COLOR = "#6366f1";
const UNCLASSIFIED_PROJECT_ID = "unclassified";
const WORK_STATUSES: WorkStatus[] = ["todo", "doing", "review", "done", "on_hold"];
const PRIORITIES: Priority[] = ["high", "medium", "low"];
const TEXTURES: TaskTexture[] = ["none", "stripes", "dots", "grid"];

class InvalidData extends Error {}

type Raw = Record<string, unknown>;

function record(value: unknown, where: string): Raw {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InvalidData(`${where}の形式が正しくありません`);
  }
  return value as Raw;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const optionalText = (value: unknown) => (typeof value === "string" ? value : undefined);
const optionalDate = (value: unknown) => (isIsoDate(value) ? value : undefined);
const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
const color = (value: unknown) => (isColor(value) ? value : DEFAULT_COLOR);
const optionalNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const nonNegative = (value: unknown) => {
  const n = optionalNumber(value);
  return n !== undefined && n >= 0 ? n : undefined;
};

const inRange = (value: unknown, min: number, max: number) => {
  const n = optionalNumber(value);
  return n !== undefined && n >= min && n <= max ? n : undefined;
};

// Entries that can't be read are dropped; the later of two on a day wins.
function normalizeTimeOff(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const byDate = new Map<string, number>();
  for (const item of value) {
    const { date, hours } = (item ?? {}) as Raw;
    const n = inRange(hours, 0.25, 24);
    if (isIsoDate(date) && n !== undefined) byDate.set(date, n);
  }
  return byDate.size > 0 ? [...byDate].map(([date, hours]) => ({ date, hours })) : undefined;
}

// Drops keys whose value is undefined, so optional fields stay absent.
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

function requiredId(value: unknown, seen: Set<string>, where: string): string {
  const id = text(value);
  if (!id) throw new InvalidData(`${where}：IDがありません`);
  if (seen.has(id)) throw new InvalidData(`${where}：IDが重複しています`);
  seen.add(id);
  return id;
}

function normalizeMember(input: unknown, seen: Set<string>, where: string): Member {
  const raw = record(input, where);
  // Early versions stored a single `name` field.
  const lastName = text(raw.lastName) || text(raw.name);
  const firstName = text(raw.firstName);
  if (!lastName && !firstName) throw new InvalidData(`${where}：名前がありません`);
  return compact<Member>({
    id: requiredId(raw.id, seen, where),
    lastName,
    firstName,
    company: optionalText(raw.company),
    department: optionalText(raw.department),
    title: optionalText(raw.title),
    teamId: optionalText(raw.teamId),
    color: color(raw.color),
    dailyRateJpy: nonNegative(raw.dailyRateJpy),
    archivedAt: optionalDate(raw.archivedAt),
    dailyHours: inRange(raw.dailyHours, 0.25, 24),
    allocationPct: inRange(raw.allocationPct, 0, 100),
    timeOff: normalizeTimeOff(raw.timeOff),
  });
}

function normalizeProject(input: unknown, seen: Set<string>, where: string): Project {
  const raw = record(input, where);
  const name = text(raw.name);
  if (!name) throw new InvalidData(`${where}：名前がありません`);
  return compact<Project>({
    id: requiredId(raw.id, seen, where),
    name,
    color: color(raw.color),
    charter: optionalText(raw.charter),
    startDate: optionalDate(raw.startDate),
    endDate: optionalDate(raw.endDate),
    budgetJpy: nonNegative(raw.budgetJpy),
    targetMarginRate: optionalNumber(raw.targetMarginRate),
    closedOn: optionalDate(raw.closedOn),
  });
}

function normalizeTeam(input: unknown, seen: Set<string>, where: string): Team {
  const raw = record(input, where);
  const name = text(raw.name);
  if (!name) throw new InvalidData(`${where}：名前がありません`);
  return { id: requiredId(raw.id, seen, where), name, color: color(raw.color) };
}

function hoursIn(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 24) {
    throw new InvalidData(`${where}：時間が正しくありません（0〜24h）`);
  }
  return value;
}

// One placement per member and day; duplicates are added together.
function normalizePlacements(input: unknown, fallbackMemberId: string, where: string): Placement[] {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw new InvalidData(`${where}：配置の形式が正しくありません`);
  const merged = new Map<string, Placement>();
  for (const item of input) {
    const raw = record(item, `${where}の配置`);
    const memberId = text(raw.memberId) || fallbackMemberId;
    if (!memberId) throw new InvalidData(`${where}：配置に担当者がありません`);
    if (!isIsoDate(raw.date)) throw new InvalidData(`${where}：配置の日付が正しくありません`);
    const hours = hoursIn(raw.hours, where);
    const actual =
      raw.actualHours === undefined || raw.actualHours === null
        ? undefined
        : hoursIn(raw.actualHours, where);
    const key = JSON.stringify([memberId, raw.date]);
    const previous = merged.get(key);
    const total = roundHours((previous?.hours ?? 0) + hours);
    const actualTotal =
      previous?.actualHours === undefined && actual === undefined
        ? undefined
        : roundHours((previous?.actualHours ?? 0) + (actual ?? 0));
    if (total > 24 || (actualTotal ?? 0) > 24) {
      throw new InvalidData(`${where}：同じ日の時間が24hを超えています`);
    }
    merged.set(
      key,
      compact<Placement>({ memberId, date: raw.date, hours: total, actualHours: actualTotal })
    );
  }
  return [...merged.values()];
}

function normalizeTask(input: unknown, seen: Set<string>, where: string): Task {
  const raw = record(input, where);
  const title = text(raw.title);
  if (!title) throw new InvalidData(`${where}：タスク名がありません`);
  if (!isIsoDate(raw.deadline)) throw new InvalidData(`${where}：期限が正しくありません`);
  const estimatedHours = nonNegative(raw.estimatedHours);
  if (estimatedHours === undefined) throw new InvalidData(`${where}：見積時間が正しくありません`);

  // Early versions stored a single `memberId` on the task.
  const legacyMemberId = text(raw.memberId);
  const placements = normalizePlacements(raw.placements, legacyMemberId, where);
  const assigned = Array.isArray(raw.memberIds)
    ? raw.memberIds.filter((v): v is string => typeof v === "string" && v !== "")
    : legacyMemberId
      ? [legacyMemberId]
      : [];
  const memberIds = [...new Set([...assigned, ...placements.map((p) => p.memberId)])];
  const progress = optionalNumber(raw.progressPct);
  const hasActual = placements.some((p) => p.actualHours !== undefined);

  return compact<Task>({
    id: requiredId(raw.id, seen, where),
    title,
    projectId: text(raw.projectId),
    memberIds,
    estimatedHours,
    deadline: raw.deadline,
    placements,
    color: isColor(raw.color) ? raw.color : undefined,
    texture: TEXTURES.find((t) => t === raw.texture),
    progressPct:
      progress !== undefined && Number.isInteger(progress) && progress >= 0 && progress <= 100
        ? progress
        : undefined,
    workStatus: WORK_STATUSES.find((s) => s === raw.workStatus) ?? (hasActual ? "doing" : "todo"),
    completedOn: optionalDate(raw.completedOn),
    priority: PRIORITIES.find((p) => p === raw.priority) ?? "medium",
    description: optionalText(raw.description),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((v): v is string => typeof v === "string") : [],
    reminderDaysBefore: Array.isArray(raw.reminderDaysBefore)
      ? raw.reminderDaysBefore.filter((v): v is number => Number.isInteger(v) && (v as number) >= 0)
      : undefined,
    phaseId: optionalText(raw.phaseId),
    kind: raw.kind === "partner" ? "partner" : undefined,
    startDate: optionalDate(raw.startDate),
  });
}

function normalizeSettings(input: unknown): PlannerSettings {
  const raw = record(input, "設定");
  const month = optionalNumber(raw.fiscalYearStartMonth);
  const reminder = Array.isArray(raw.reminderDaysBefore)
    ? raw.reminderDaysBefore.filter((v): v is number => Number.isInteger(v) && (v as number) >= 0)
    : undefined;
  return {
    ...(reminder && { reminderDaysBefore: reminder }),
    weekendDays: Array.isArray(raw.weekendDays)
      ? raw.weekendDays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6)
      : [0, 6],
    holidays: Array.isArray(raw.holidays) ? raw.holidays.filter(isIsoDate) : [],
    fiscalYearStartMonth:
      month !== undefined && Number.isInteger(month) && month >= 1 && month <= 12 ? month : 4,
  };
}

function normalizeBaseline(input: unknown, seen: Set<string>, where: string): Baseline {
  const raw = record(input, where);
  if (!isIsoDate(raw.savedOn) || !Array.isArray(raw.tasks)) {
    throw new InvalidData(`${where}の形式が正しくありません`);
  }
  return compact<Baseline>({
    id: requiredId(raw.id, seen, where),
    projectId: text(raw.projectId),
    name: text(raw.name) || "当初計画",
    reason: optionalText(raw.reason),
    savedOn: raw.savedOn,
    plannedCost: nonNegative(raw.plannedCost),
    costIncomplete: raw.costIncomplete === true,
    tasks: raw.tasks.map((item) => {
      const t = record(item, where);
      const estimatedHours = nonNegative(t.estimatedHours);
      if (!text(t.taskId) || estimatedHours === undefined || !isIsoDate(t.deadline)) {
        throw new InvalidData(`${where}のタスクが正しくありません`);
      }
      const byDate = record(t.plannedByDate, where);
      return {
        taskId: text(t.taskId),
        title: text(t.title),
        estimatedHours,
        deadline: t.deadline,
        plannedByDate: Object.fromEntries(
          Object.entries(byDate).flatMap(([date, hours]) => {
            const n = nonNegative(hours);
            return isIsoDate(date) && n !== undefined ? [[date, n]] : [];
          })
        ),
      };
    }),
  });
}

// Entries that can't be read are dropped: they only affect the trend.
function normalizeHistory(input: unknown, tasks: Task[], today: string): TaskHistory[] {
  const ids = new Set(tasks.map((t) => t.id));
  const out: TaskHistory[] = (Array.isArray(input) ? input : []).flatMap((item) => {
    const raw = (item ?? {}) as Raw;
    const estimatedHours = nonNegative(raw.estimatedHours);
    if (!ids.has(text(raw.taskId)) || !isIsoDate(raw.date) || !isIsoDate(raw.deadline)) return [];
    if (estimatedHours === undefined) return [];
    const progress = nonNegative(raw.progressPct);
    return [
      compact<TaskHistory>({
        taskId: text(raw.taskId),
        date: raw.date,
        progressPct: progress !== undefined && progress <= 100 ? progress : undefined,
        done: raw.done === true ? true : undefined,
        estimatedHours,
        deadline: raw.deadline,
      }),
    ];
  });
  // Tasks without any history start from the day they are converted.
  const known = new Set(out.map((h) => h.taskId));
  return [...out, ...tasks.filter((t) => !known.has(t.id)).map((t) => snapshot(t, today))];
}

const MILESTONE_KINDS: Milestone["kind"][] = ["internal", "delivery", "acceptance"];

// Links, phases and milestones only arrange the work, so entries that point at
// something missing are dropped instead of failing the whole file.
function normalizeSchedule(raw: Raw, projectIds: Set<string>, tasks: Task[]) {
  const list = (value: unknown) =>
    (Array.isArray(value) ? value : []).map((item) => (item ?? {}) as Raw);

  const taskIds = new Set(tasks.map((t) => t.id));
  const links = new Map<string, Dependency>();
  for (const d of list(raw.dependencies)) {
    const predecessorId = text(d.predecessorId);
    const successorId = text(d.successorId);
    if (!taskIds.has(predecessorId) || !taskIds.has(successorId)) continue;
    if (predecessorId === successorId) continue;
    const lag = optionalNumber(d.lagDays) ?? 0;
    links.set(JSON.stringify([predecessorId, successorId]), {
      predecessorId,
      successorId,
      lagDays: isValidLag(lag) ? lag : 0,
    });
  }

  const phaseMap = new Map<string, Phase>();
  for (const p of list(raw.phases)) {
    const id = text(p.id);
    const name = text(p.name);
    if (!id || !name || phaseMap.has(id) || !projectIds.has(text(p.projectId))) continue;
    phaseMap.set(
      id,
      compact<Phase>({
        id,
        projectId: text(p.projectId),
        parentId: optionalText(p.parentId),
        name,
        sortOrder: optionalNumber(p.sortOrder) ?? phaseMap.size,
      })
    );
  }
  const phases = [...phaseMap.values()];
  const topLevel = new Set(phases.filter((p) => !p.parentId).map((p) => p.id));
  for (const p of phases) {
    const parent = p.parentId ? phaseMap.get(p.parentId) : undefined;
    if (p.parentId && (!topLevel.has(p.parentId) || parent?.projectId !== p.projectId)) {
      delete p.parentId;
    }
  }
  const inProject = (phaseId: string | undefined, projectId: string) =>
    phaseId !== undefined && phaseMap.get(phaseId)?.projectId === projectId;
  for (const task of tasks) {
    if (!inProject(task.phaseId, task.projectId)) delete task.phaseId;
  }

  const milestoneIds = new Set<string>();
  const milestones = list(raw.milestones).flatMap((m) => {
    const id = text(m.id);
    const projectId = text(m.projectId);
    if (!id || milestoneIds.has(id) || !text(m.name) || !isIsoDate(m.date)) return [];
    if (!projectIds.has(projectId)) return [];
    milestoneIds.add(id);
    const phaseId = optionalText(m.phaseId);
    return [
      compact<Milestone>({
        id,
        projectId,
        phaseId: inProject(phaseId, projectId) ? phaseId : undefined,
        name: text(m.name),
        date: m.date,
        kind: MILESTONE_KINDS.find((k) => k === m.kind) ?? "internal",
        dueOnly: m.dueOnly === true ? true : undefined,
        completedOn: optionalDate(m.completedOn),
      }),
    ];
  });

  return { dependencies: [...links.values()], phases, milestones };
}

// Turns saved or imported data of any past version into the current shape.
// Only known fields are copied, and running it twice changes nothing.
export function normalizePlannerData(
  input: unknown,
  today: string = toIsoDate(new Date())
): Result<PlannerData> {
  try {
    const raw = record(input, "データ");
    const { members, projects, tasks } = raw;
    if (!Array.isArray(members) || !Array.isArray(projects) || !Array.isArray(tasks)) {
      throw new InvalidData("ファイルの形式が不正です（members/projects/tasks/settingsが必要）");
    }
    const settings = normalizeSettings(raw.settings);

    const memberIds = new Set<string>();
    const projectIds = new Set<string>();
    const teamIds = new Set<string>();
    const taskIds = new Set<string>();
    const outMembers = members.map((m, i) => normalizeMember(m, memberIds, `メンバー${i + 1}件目`));
    const outProjects = projects.map((p, i) =>
      normalizeProject(p, projectIds, `プロジェクト${i + 1}件目`)
    );
    const outTeams = (Array.isArray(raw.teams) ? raw.teams : []).map((t, i) =>
      normalizeTeam(t, teamIds, `チーム${i + 1}件目`)
    );
    const outTasks = tasks.map((t, i) => normalizeTask(t, taskIds, `タスク${i + 1}件目`));

    for (const member of outMembers) {
      if (member.teamId !== undefined && !teamIds.has(member.teamId)) delete member.teamId;
    }
    for (const task of outTasks) {
      if (!projectIds.has(task.projectId)) {
        if (!projectIds.has(UNCLASSIFIED_PROJECT_ID)) {
          projectIds.add(UNCLASSIFIED_PROJECT_ID);
          outProjects.push({ id: UNCLASSIFIED_PROJECT_ID, name: "未分類", color: "#6b7280" });
        }
        task.projectId = UNCLASSIFIED_PROJECT_ID;
      }
      // Keep the recorded work of members that no longer exist.
      for (const id of task.memberIds ?? []) {
        if (memberIds.has(id)) continue;
        memberIds.add(id);
        outMembers.push({ id, lastName: "不明なメンバー", firstName: "", color: "#9ca3af" });
      }
    }

    const baselineIds = new Set<string>();
    const outBaselines = (Array.isArray(raw.baselines) ? raw.baselines : [])
      .map((b, i) => normalizeBaseline(b, baselineIds, `当初計画${i + 1}件目`))
      .filter((b) => projectIds.has(b.projectId));

    return {
      ok: true,
      value: {
        baselines: outBaselines,
        taskHistory: normalizeHistory(raw.taskHistory, outTasks, today),
        members: outMembers,
        projects: outProjects,
        teams: outTeams,
        tasks: outTasks,
        settings,
        ...normalizeContracts(raw, projectIds, outTasks),
        ...normalizeSchedule(raw, projectIds, outTasks),
      },
    };
  } catch (e) {
    if (e instanceof InvalidData || e instanceof InvalidContract) return { ok: false, message: e.message };
    throw e;
  }
}
