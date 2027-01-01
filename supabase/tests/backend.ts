// The API the app uses, answered by the in-process Postgres as one person.
import { Row } from "@/lib/repository/mapping";
import { Backend } from "@/lib/repository/sync";
import { createDatabase, Who } from "./setup";

export type Database = Awaited<ReturnType<typeof createDatabase>>;

const FUNCTIONS: Record<string, string> = {
  get_costs: "table", get_amounts: "table",
};

export function backendFor(t: Database, who: NonNullable<Who>): Backend {
  const where = (key: Row, from: number) =>
    Object.keys(key).map((c, i) => `${c} = $${from + i}`).join(" and ");
  return {
    async select(table, column, value, order) {
      const r = await t.as<{ r: Row }>(who, `select to_jsonb(x) as r from public.${table} x where ${column} = $1 order by ${order.join(", ")}`, [value]);
      return r.rows.map((x) => x.r);
    },
    async insert(table, rows) {
      const columns = Object.keys(rows[0]).join(", ");
      await t.as(who, `insert into public.${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)`, [JSON.stringify(rows)]);
    },
    async update(table, key, patch) {
      const columns = Object.keys(patch).join(", ");
      const r = await t.as(who, `update public.${table} as target set (${columns}) = row(${Object.keys(patch).map((c) => `p.${c}`).join(", ")}) from jsonb_populate_record(null::public.${table}, $1::jsonb) p where ${Object.keys(key).map((c, i) => `target.${c} = $${2 + i}`).join(" and ")} returning to_jsonb(target) as r`, [JSON.stringify(patch), ...Object.values(key)]);
      return (r.rows as { r: Row }[]).map((x) => x.r);
    },
    async remove(table, key) {
      const r = await t.as(who, `delete from public.${table} where ${where(key, 1)}`, Object.values(key));
      return r.affectedRows ?? 0;
    },
    async rpc(name, args) {
      const values = Object.values(args).map((v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v));
      const call = `public.${name}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
      if (FUNCTIONS[name] === "table") {
        const r = await t.as<{ r: Row }>(who, `select to_jsonb(x) as r from ${call} x`, values);
        return r.rows.map((x) => x.r);
      }
      return (await t.as<{ r: unknown }>(who, `select ${call} as r`, values)).rows[0].r;
    },
  };
}

