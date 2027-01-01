// Three-way merge: `base` is what both sides started from, `mine` is this
// screen, `theirs` is the server now. Only a value both sides changed, and
// changed differently, is a conflict for the person to decide.
import { PlannerData } from "@/lib/dataPortability";
import {
  Money, Row, Rows, TABLE_NAMES, TableName, TABLES, fromServer, toAccount, toMoney, toRows,
} from "@/lib/repository/mapping";

export type Side = "mine" | "theirs";
export type Conflict = {
  id: string; // stable, so a choice can be applied later
  table: TableName | "accounts" | "money";
  key: string;
  column?: string; // absent: one side deleted what the other changed
  mine: unknown; // undefined = deleted
  theirs: unknown;
  row: Row; // for naming it on screen
};
export type MergeResult = { data: PlannerData; conflicts: Conflict[]; dropped: number };

const stable = (v: unknown) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x
  );
export const equal = (a: unknown, b: unknown) => stable(a) === stable(b);

export const keyOf = (table: TableName, row: Row) => TABLES[table].map((c) => row[c]).join("|");

// Keyed by what they are rather than by an id of their own: two people can
// create the same one independently.
const NATURAL_KEY: TableName[] = [
  "member_time_off", "task_assignees", "placements", "task_dependencies", "sales_contracts", "test_results",
];
// The order of lists. Not worth a question.
const SILENT = new Set(["sort_order"]);

// A row whose parent was deleted can't be saved.
const PARENTS: Partial<Record<TableName, [string, TableName][]>> = {
  member_time_off: [["member_id", "members"]],
  phases: [["project_id", "projects"]],
  milestones: [["project_id", "projects"]],
  tasks: [["project_id", "projects"]],
  task_assignees: [["task_id", "tasks"], ["member_id", "members"]],
  placements: [["task_id", "tasks"], ["member_id", "members"]],
  task_dependencies: [["predecessor_id", "tasks"], ["successor_id", "tasks"]],
  sales_contracts: [["project_id", "projects"]],
  purchase_orders: [["project_id", "projects"], ["partner_id", "partners"]],
  monthly_reports: [["purchase_order_id", "purchase_orders"]],
  deliverables: [["purchase_order_id", "purchase_orders"], ["task_id", "tasks"]],
  submissions: [["deliverable_id", "deliverables"]],
  test_cases: [["deliverable_id", "deliverables"]],
  test_results: [["submission_id", "submissions"], ["test_case_id", "test_cases"]],
  defects: [["submission_id", "submissions"]],
  change_orders: [["project_id", "projects"]],
  expenses: [["project_id", "projects"]],
  baselines: [["project_id", "projects"]],
};

export function merge(
  base: PlannerData,
  mine: PlannerData,
  theirs: PlannerData,
  choices: ReadonlyMap<string, Side> = new Map()
): MergeResult {
  const conflicts: Conflict[] = [];
  // The chosen value; without a choice the conflict is reported.
  const ask = <T>(conflict: Conflict, m: T, t: T): T => {
    const side = choices.get(conflict.id);
    if (!side) conflicts.push(conflict);
    return side === "mine" ? m : t;
  };

  const columns = (table: Conflict["table"], key: string, b: Row, m: Row, t: Row, own: boolean): Row => {
    const out: Row = {};
    for (const column of Object.keys({ ...t, ...m })) {
      if (equal(m[column], b[column])) out[column] = t[column];
      else if (equal(t[column], b[column]) || equal(m[column], t[column])) out[column] = m[column];
      else if (SILENT.has(column)) out[column] = t[column];
      // A new row only this screen can have made was sent partway; finish it.
      else if (own) out[column] = m[column];
      else {
        const conflict = { id: `${table}/${key}/${column}`, table, key, column, mine: m[column], theirs: t[column], row: m };
        out[column] = ask(conflict, m[column], t[column]);
      }
    }
    return out;
  };

  const [baseRows, myRows, theirRows] = [toRows(base), toRows(mine), toRows(theirs)];
  const rows = {} as Rows;
  let dropped = 0;
  for (const table of TABLE_NAMES) {
    const index = (list: Row[]) => new Map(list.map((r) => [keyOf(table, r), r]));
    const [b, m, t] = [index(baseRows[table]), index(myRows[table]), index(theirRows[table])];
    const merged: Row[] = [];
    for (const key of new Set([...t.keys(), ...m.keys()])) {
      const [was, my, their] = [b.get(key), m.get(key), t.get(key)];
      let row: Row | undefined;
      if (my && their) {
        row = columns(table, key, was ?? {}, my, their, !was && !NATURAL_KEY.includes(table));
      } else {
        const present = (my ?? their)!;
        if (!was) row = present; // added on one side
        else if (!equal(present, was)) {
          // Deleted on one side, changed on the other.
          const conflict = { id: `${table}/${key}`, table, key, mine: my, theirs: their, row: present };
          row = ask(conflict, my, their);
        }
      }
      // Recorded work keeps its member, even if this screen removed them meanwhile.
      if (!row && their && table === "members" && theirRows.placements.some((x) => x.member_id === their.id)) {
        row = their;
      }
      if (!row) continue;
      const orphan = (PARENTS[table] ?? []).some(
        ([column, parent]) => !rows[parent].some((p) => keyOf(parent, p) === row![column])
      );
      if (!orphan) merged.push(row);
      else if (!their) dropped++;
    }
    rows[table] = merged;
  }

  const account = columns("accounts", "settings", toAccount(base), toAccount(mine), toAccount(theirs), false);

  const [baseMoney, myMoney, theirMoney] = [toMoney(base), toMoney(mine), toMoney(theirs)];
  const values = <T>(b: Map<string, T>, m: Map<string, T>, t: Map<string, T>, name: string) => {
    const out = new Map<string, T>();
    for (const key of new Set([...m.keys(), ...t.keys()])) {
      let value: T | undefined;
      if (equal(m.get(key), b.get(key))) value = t.get(key);
      else if (equal(t.get(key), b.get(key)) || equal(m.get(key), t.get(key))) value = m.get(key);
      else {
        const conflict: Conflict = {
          id: `money/${name}${key}`, table: "money", key: `${name}${key}`,
          column: "value", mine: m.get(key), theirs: t.get(key), row: {},
        };
        value = ask(conflict, m.get(key), t.get(key));
      }
      if (value !== undefined) out.set(key, value);
    }
    return out;
  };
  const money: Money = {
    rates: values(baseMoney.rates, myMoney.rates, theirMoney.rates, "rate:"),
    budgets: values(baseMoney.budgets, myMoney.budgets, theirMoney.budgets, "budget:"),
    amounts: values(baseMoney.amounts, myMoney.amounts, theirMoney.amounts, ""),
  };

  // The history is written by the database alone.
  const history = theirs.taskHistory.map((h) => ({
    task_id: h.taskId, date: h.date, progress_pct: h.progressPct ?? null, done: h.done ?? false,
    estimated_hours: h.estimatedHours, deadline: h.deadline,
  }));
  return { data: fromServer({ account, rows: { ...rows, task_history: history }, money }), conflicts, dropped };
}
