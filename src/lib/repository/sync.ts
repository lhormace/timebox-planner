// Reads an account, and writes the difference between what the server has and
// what the app has now. The network is behind `Backend`.
import { PlannerData } from "@/lib/dataPortability";
import {
  Money, Row, Rows, ServerData, TABLE_NAMES, TableName, TABLES, fromServer, toAccount, toMoney, toRows,
} from "@/lib/repository/mapping";

export type Backend = {
  // All rows whose `column` is `value`, in a stable order.
  select(table: string, column: string, value: string, order: readonly string[]): Promise<Row[]>;
  insert(table: string, rows: Row[]): Promise<void>;
  update(table: string, key: Row, patch: Row): Promise<Row[]>; // the rows as saved
  // How many rows were removed.
  remove(table: string, key: Row): Promise<number>;
  rpc(name: string, args: Row): Promise<unknown>;
  // Calls `changed` whenever someone changes something in the account.
  subscribe?(accountId: string, changed: () => void): () => void;
};

// Someone else changed it first; nothing was overwritten.
export class Stale extends Error {}

// `versions` holds what was seen of each row ("table/key") and each encrypted value.
export type Loaded = { data: PlannerData; versions: Map<string, number>; version: number; canViewCost: boolean };

export async function loadAccount(backend: Backend, accountId: string, userId: string): Promise<Loaded> {
  // Read by key so that paging is stable, then put in the order they were added.
  const select = async (table: string, order: readonly string[]) =>
    (await backend.select(table, "account_id", accountId, order)).sort(
      (a, b) => Number(a.seq ?? 0) - Number(b.seq ?? 0)
    );
  const [account] = await backend.select("accounts", "id", accountId, ["id"]);
  if (!account) throw new Error("account_not_found");

  const rows = Object.fromEntries(
    await Promise.all(TABLE_NAMES.map(async (t) => [t, await select(t, TABLES[t])]))
  ) as Rows;
  const history = await select("task_history", ["task_id", "date"]);
  const me = (await select("account_users", ["user_id"])).find((u) => u.user_id === userId);

  type Secret = { kind: string; ref_id: string; value: unknown; version: number };
  const money: Money = { rates: new Map(), budgets: new Map(), amounts: new Map() };
  const versions = new Map<string, number>([[`accounts/${accountId}`, account.version as number]]);
  for (const table of TABLE_NAMES) {
    for (const row of rows[table]) {
      if (typeof row.version === "number") versions.set(`${table}/${keyOf(table, row)}`, row.version);
    }
  }
  for (const c of (await backend.rpc("get_costs", { p_account: accountId })) as Secret[]) {
    versions.set(`${c.kind}:${c.ref_id}`, c.version);
    if (c.kind === "rate") money.rates.set(c.ref_id, Number(c.value));
    else money.budgets.set(c.ref_id, c.value as { budgetJpy?: number; targetMarginRate?: number });
  }
  for (const a of (await backend.rpc("get_amounts", { p_account: accountId })) as Secret[]) {
    versions.set(`${a.kind}:${a.ref_id}`, a.version);
    money.amounts.set(`${a.kind}:${a.ref_id}`, Number(a.value));
  }

  const server: ServerData = { account, rows: { ...rows, task_history: history }, money };
  return {
    data: fromServer(server),
    versions,
    version: account.version as number,
    canViewCost: me?.role === "owner" || me?.can_view_cost === true,
  };
}

const keyOf = (table: TableName, row: Row) => TABLES[table].map((c) => row[c]).join("|");
const keyRow = (table: TableName, row: Row): Row => Object.fromEntries(TABLES[table].map((c) => [c, row[c]]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const UNVERSIONED: TableName[] = ["member_time_off", "task_assignees", "baselines"];

// Columns the database only accepts once the rows around them are in place:
// an order needs its amount first, a pass needs its test results.
const HELD: Partial<Record<TableName, Row>> = {
  purchase_orders: { status: "draft" },
  change_orders: { status: "proposed", agreed_on: null },
  submissions: { result: null, judged_on: null, resubmit_due: null },
  deliverables: { accepted_on: null },
};

// Rows that refer to rows of the same table go after them.
const SELF_FIRST: Partial<Record<TableName, (row: Row) => number>> = {
  phases: (r) => (r.parent_id ? 1 : 0),
  change_orders: (r) => (r.side === "client" ? 0 : 1),
};

export async function saveChanges(input: {
  backend: Backend;
  accountId: string;
  before: PlannerData;
  after: PlannerData;
  versions: Map<string, number>; // as loaded; kept up to date here
  canViewCost: boolean;
}): Promise<void> {
  const { backend, accountId, before, after, versions, canViewCost } = input;
  const oldRows = toRows(before);
  const newRows = toRows(after);

  // The version seen, so that a newer row is never overwritten.
  const seen = (table: string, id: string, key: Row) => {
    const version = versions.get(`${table}/${id}`);
    return version === undefined ? key : { ...key, version };
  };
  const update = async (table: TableName | "accounts", key: Row, patch: Row) => {
    const id = table === "accounts" ? String(key.id) : keyOf(table, key);
    const [saved] = await backend.update(table, seen(table, id, key), patch);
    if (!saved) throw new Stale();
    if (typeof saved.version === "number") versions.set(`${table}/${id}`, saved.version);
  };

  const settings = toAccount(after);
  if (!same(toAccount(before), settings)) await update("accounts", { id: accountId }, settings);

  const promote: [TableName, Row, Row][] = [];
  const removed: [TableName, Row][] = [];
  for (const table of TABLE_NAMES) {
    const old = new Map(oldRows[table].map((r) => [keyOf(table, r), r]));
    const inserts: Row[] = [];
    const order = SELF_FIRST[table];
    const rows = order ? [...newRows[table]].sort((a, b) => order(a) - order(b)) : newRows[table];
    for (const row of rows) {
      const key = keyOf(table, row);
      const previous = old.get(key);
      old.delete(key);
      // A saved plan is never changed.
      if (previous && (table === "baselines" || same(previous, row))) continue;
      const held = HELD[table] ?? {};
      const first: Row = { ...row };
      const later: Row = {};
      for (const [column, initial] of Object.entries(held)) {
        const now = previous ? previous[column] : initial;
        if (!same(row[column], now)) {
          first[column] = now;
          later[column] = row[column];
        }
      }
      if (Object.keys(later).length > 0) promote.push([table, keyRow(table, row), later]);
      if (!previous) {
        inserts.push({ ...first, account_id: accountId });
        continue;
      }
      const patch = Object.fromEntries(Object.entries(first).filter(([c, v]) => !same(previous[c], v)));
      if (Object.keys(patch).length > 0) await update(table, keyRow(table, row), patch);
    }
    if (inserts.length > 0) {
      await backend.insert(table, inserts).catch((error: Error) => {
        // Someone added the same one, or removed what it belongs to.
        throw /duplicate key|foreign key/.test(error.message) ? new Stale() : error;
      });
      // A new row starts at version 1 where the table counts versions.
      if (!UNVERSIONED.includes(table)) {
        for (const row of inserts) versions.set(`${table}/${keyOf(table, row)}`, 1);
      }
    }
    for (const row of old.values()) removed.push([table, keyRow(table, row)]);
  }

  await saveMoney(backend, before, after, versions, canViewCost);

  // In the order of HELD: a pass has to be saved before the acceptance.
  const rank = (table: TableName) => Object.keys(HELD).indexOf(table);
  promote.sort((a, b) => rank(a[0]) - rank(b[0]));
  for (const [table, key, patch] of promote) await update(table, key, patch);

  // Children first. A row the database already removed along with its parent is fine.
  for (const [table, key] of removed.reverse()) {
    const id = keyOf(table, key);
    const count = await backend.remove(table, seen(table, id, key)).catch((error: Error) => {
      // Someone added something that depends on it.
      throw /foreign key/.test(error.message) ? new Stale() : error;
    });
    if (count === 0) {
      const [column, value] = Object.entries(key)[0];
      const left = await backend.select(table, column, value as string, TABLES[table]);
      if (left.some((r) => keyOf(table, r) === id)) throw new Stale();
    }
    versions.delete(`${table}/${id}`);
  }
}

async function saveMoney(
  backend: Backend,
  before: PlannerData,
  after: PlannerData,
  versions: Map<string, number>,
  canViewCost: boolean
) {
  const old = toMoney(before);
  const now = toMoney(after);
  // Rows that are gone take their values with them.
  const alive = new Set([
    ...after.members.map((m) => `rate:${m.id}`),
    ...after.projects.map((p) => `budget:${p.id}`),
    ...after.salesContracts.map((c) => `sales:${c.projectId}`),
    ...after.purchaseOrders.flatMap((o) => [`purchase:${o.id}`, `settlement:${o.id}`]),
    ...after.monthlyReports.map((r) => `monthly:${r.id}`),
    ...after.changeOrders.map((c) => `change:${c.id}`),
    ...after.expenses.map((e) => `expense:${e.id}`),
    ...after.baselines.map((b) => `baseline:${b.id}`),
  ]);
  const save = async (key: string, previous: unknown, value: unknown, rpc: string, args: Row) => {
    if (same(previous, value)) return;
    if (!alive.has(key)) {
      versions.delete(key);
      return;
    }
    const version = await backend
      .rpc(rpc, { ...args, p_value: value ?? null, p_version: versions.get(key) ?? null })
      .catch((error: Error) => {
        throw error.message.includes("conflict") ? new Stale() : error;
      });
    if (typeof version === "number") versions.set(key, version);
    else versions.delete(key);
  };
  const ids = <T>(a: Map<string, T>, b: Map<string, T>) => new Set([...a.keys(), ...b.keys()]);

  for (const id of ids(old.rates, now.rates)) {
    await save(`rate:${id}`, old.rates.get(id), now.rates.get(id), "set_member_rate", { p_member: id });
  }
  for (const id of ids(old.budgets, now.budgets)) {
    await save(`budget:${id}`, old.budgets.get(id), now.budgets.get(id), "set_project_budget", { p_project: id });
  }
  for (const key of ids(old.amounts, now.amounts)) {
    const [kind, id] = key.split(":");
    if (kind !== "baseline") {
      await save(key, old.amounts.get(key), now.amounts.get(key), "set_amount", { p_kind: kind, p_ref: id });
    } else if (canViewCost && !old.amounts.has(key) && now.amounts.has(key)) {
      await backend.rpc("set_baseline_cost", { p_baseline: id, p_value: now.amounts.get(key) });
    }
  }
}
