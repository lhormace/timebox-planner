// Turns a conflict into words for the person who has to choose.
import { PlannerData } from "@/lib/dataPortability";
import { getMemberFullName } from "@/lib/member";
import { Conflict } from "@/lib/repository/merge";

const TABLE_LABEL: Record<string, string> = {
  teams: "チーム", members: "メンバー", member_time_off: "休み", projects: "プロジェクト", phases: "工程",
  milestones: "マイルストーン", tasks: "タスク", task_assignees: "担当", placements: "配置",
  task_dependencies: "前後関係", partners: "協力会社", sales_contracts: "受注", purchase_orders: "発注",
  monthly_reports: "月の報告", deliverables: "成果物", submissions: "納品", test_cases: "試験項目",
  test_results: "試験結果", defects: "不具合", change_orders: "変更", expenses: "その他の費用",
  baselines: "確定した計画", accounts: "設定", money: "金額",
};
const COLUMN_LABEL: Record<string, string> = {
  name: "名前", title: "名前", color: "色", description: "説明", deadline: "期限", estimated_hours: "見積（h）",
  progress_pct: "進捗率", work_status: "ステータス", priority: "優先度", tags: "タグ", project_id: "プロジェクト",
  phase_id: "工程", hours: "予定（h）", actual_hours: "実績（h）", date: "日付", start_date: "開始日",
  end_date: "終了日", due_date: "納期", status: "状態", last_name: "姓", first_name: "名", team_id: "チーム",
  charter: "憲章", closed_on: "終了日", lag_days: "間隔（日）", result: "結果", note: "メモ", weekend_days: "週の休み",
  holidays: "祝日・休業日", value: "金額",
};
const WORDS: Record<string, string> = {
  todo: "未着手", doing: "処理中", done: "完了", review: "確認中", on_hold: "保留",
  high: "高", medium: "中", low: "低", draft: "下書き", ordered: "発注済み", closed: "完了", cancelled: "中止",
};

// Names of whatever an id can point at.
function names(data: PlannerData) {
  const all = new Map<string, string>();
  data.members.forEach((m) => all.set(m.id, getMemberFullName(m)));
  [...data.teams, ...data.projects, ...data.phases, ...data.milestones, ...data.partners].forEach((x) => all.set(x.id, x.name));
  [...data.tasks, ...data.purchaseOrders, ...data.testCases, ...data.defects, ...data.changeOrders, ...data.expenses]
    .forEach((x) => all.set(x.id, x.title));
  return all;
}

function text(value: unknown, known: Map<string, string>): string {
  if (value === undefined) return "（削除）";
  if (value === null || value === "") return "（なし）";
  if (Array.isArray(value)) return value.length ? value.map((v) => text(v, known)).join("、") : "（なし）";
  if (typeof value === "object") {
    // A deleted-or-changed row, or a budget.
    const v = value as Record<string, unknown>;
    if ("budgetJpy" in v || "targetMarginRate" in v) {
      return `予算 ${text(v.budgetJpy, known)} / 目標利益率 ${text(v.targetMarginRate, known)}`;
    }
    return "（変更あり）";
  }
  return known.get(String(value)) ?? WORDS[String(value)] ?? String(value);
}

export function describeConflict(conflict: Conflict, data: PlannerData) {
  const known = names(data);
  const { row, key } = conflict;
  // Name the thing by whatever its row points at.
  const parts = [
    known.get(String(row.id)) ?? known.get(String(row.task_id)) ?? known.get(String(row.project_id)),
    row.member_id ? known.get(String(row.member_id)) : undefined,
    typeof row.date === "string" && conflict.table === "placements" ? row.date : undefined,
    conflict.table === "money" ? known.get(key.split(":")[1]) : undefined,
  ].filter(Boolean);
  const what = [TABLE_LABEL[conflict.table], parts.length ? `「${parts.join("・")}」` : ""].join("");
  const item = conflict.column ? (COLUMN_LABEL[conflict.column] ?? conflict.column) : "削除と変更";
  return { what, item, mine: text(conflict.mine, known), theirs: text(conflict.theirs, known) };
}
