// Turns data from a browser or a file into what import_account_data expects.
import { v4 as uuidv4 } from "uuid";
import { PlannerData } from "@/lib/dataPortability";
import { normalizePlannerData } from "@/lib/normalize";
import { Result } from "@/lib/result";
import { roundHours } from "@/lib/dates";
import { Row, toAccount, toMoney, toRows } from "@/lib/repository/mapping";

const ID_KEYS = new Set([
  "id", "projectId", "memberId", "memberIds", "taskId", "teamId", "parentId", "phaseId", "predecessorId",
  "successorId", "partnerId", "purchaseOrderId", "testTaskId", "deliverableId", "submissionId", "testCaseId",
  "ownerId", "clientChangeId",
]);

// Every record gets a new id, so the same data can go into another account.
export function remapIds(data: PlannerData): PlannerData {
  const ids = new Map<string, string>();
  const collect = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(collect);
    if (!value || typeof value !== "object") return;
    const { id } = value as { id?: unknown };
    if (typeof id === "string" && !ids.has(id)) ids.set(id, uuidv4());
    Object.values(value).forEach(collect);
  };
  collect(data);

  const swap = (value: unknown, key: string): unknown => {
    if (Array.isArray(value)) return value.map((v) => swap(v, key));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, k)]));
    }
    return typeof value === "string" && ID_KEYS.has(key) ? (ids.get(value) ?? value) : value;
  };
  return swap(data, "") as PlannerData;
}

export function summarize(data: PlannerData) {
  const placements = data.tasks.flatMap((t) => t.placements);
  return {
    members: data.members.length,
    projects: data.projects.length,
    tasks: data.tasks.length,
    planned: roundHours(placements.reduce((n, p) => n + p.hours, 0)),
    actual: roundHours(placements.reduce((n, p) => n + (p.actualHours ?? 0), 0)),
  };
}

// The browser's own saved data, which signing in leaves untouched.
export function readBrowserData(saved: string | null): Result<PlannerData> {
  if (!saved) return { ok: false, message: "このブラウザに保存されたデータはありません" };
  try {
    const result = normalizePlannerData(JSON.parse(saved).state);
    return result.ok ? result : { ok: false, message: "このブラウザのデータを読み込めません" };
  } catch {
    return { ok: false, message: "このブラウザのデータを読み込めません" };
  }
}

// What the app can hold but an account can't. Named, so it can be corrected.
export function importProblems(data: PlannerData): string[] {
  return data.projects
    .filter((p) => p.startDate && p.endDate && p.startDate > p.endDate)
    .map((p) => `プロジェクト「${p.name}」の終了日が、開始日より前です`);
}

export function buildImport(source: PlannerData) {
  const data = remapIds(source);
  const rows = toRows(data);
  const money = toMoney(data);
  const taskIds = new Set(data.tasks.map((t) => t.id));
  const history: Row[] = data.taskHistory
    .filter((h) => taskIds.has(h.taskId))
    .map((h) => ({
      task_id: h.taskId, date: h.date, progress_pct: h.progressPct ?? null, done: h.done ?? false,
      estimated_hours: h.estimatedHours, deadline: h.deadline,
    }));
  const list = <T>(map: Map<string, T>) => [...map].map(([id, value]) => ({ id, value }));
  return {
    data,
    payload: {
      settings: toAccount(data),
      tables: { ...rows, task_history: history },
      rates: list(money.rates),
      budgets: list(money.budgets),
      amounts: [...money.amounts].map(([key, value]) => {
        const [kind, id] = key.split(":");
        return { kind, id, value };
      }),
    },
  };
}

const ERRORS: [RegExp, string][] = [
  [/not_empty/, "アカウントが空ではありません。先にデータをすべて削除してください"],
  [/forbidden/, "所有者だけが実行できます"],
  [/name_mismatch/, "アカウント名が一致しません"],
  [/replace_account_data/, "サーバーの準備ができていません（0005_order_and_replace.sql が未実行です）"],
  [/import_account_data|clear_account_data|schema cache/, "サーバーの準備ができていません（0003_import.sql が未実行です）"],
];
export const importError = (error: unknown) =>
  ERRORS.find(([pattern]) => pattern.test((error as Error)?.message ?? ""))?.[1] ??
  "失敗しました。何も変更していません";
